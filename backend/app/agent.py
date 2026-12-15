"""EduPath agent: deterministic intervention rules plus a supervisor.

Runs only on clear triggers (an explain-back or quiz finished), makes at most
MAX_ACTIONS tool calls per trigger, logs a reason for every action, and holds
major changes as pending_approval until the student accepts.
"""

from app.study_clock import today_ist
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import engine, intervention_evaluator, learner_twin, validator
from app.models import AgentAction, Attempt, PlanItem

MAX_ACTIONS = 5
METHODS = ["analogy", "step_by_step", "memory_trick"]
NEEDS_APPROVAL = {"origin_trace_plan", "suggest_next", "teacher_help", "recovery_plan"}


class Supervisor:
    def __init__(self, db: Session, learner_id: str):
        self.db, self.learner_id, self.count, self.created = db, learner_id, 0, []

    def act(self, tool: str, concept: str | None, reason: str, detail: dict | None = None):
        if self.count >= MAX_ACTIONS:
            return None
        status = "pending_approval" if tool in NEEDS_APPROVAL else "done"
        why_not = validator.agent_action(tool, status)
        if why_not:                                   # supervisor blocks anything off the allowed list
            validator.log(self.db, "agent_action", "blocked", why_not, learner_id=self.learner_id)
            return None
        action = AgentAction(learner_id=self.learner_id, concept=concept, tool=tool, reason=reason,
                             detail=detail or {}, status=status)
        self.db.add(action)
        self.db.flush()
        self.count += 1
        self.created.append(action)
        return action


def _pending(db, learner_id, tool, concept):
    return db.scalar(select(AgentAction).where(AgentAction.learner_id == learner_id, AgentAction.tool == tool,
                                               AgentAction.concept == concept,
                                               AgentAction.status == "pending_approval")) is not None


def _add_plan(db, learner_id, concept, kind, minutes, note, days_ahead=1):
    exists = db.scalar(select(PlanItem).where(PlanItem.learner_id == learner_id, PlanItem.concept == concept,
                                              PlanItem.kind == kind, PlanItem.done.is_(False)))
    if exists:
        return False
    db.add(PlanItem(learner_id=learner_id, concept=concept, day=today_ist() + timedelta(days=days_ahead),
                    kind=kind, minutes=minutes, note=note))
    return True


def on_explain(db: Session, learner_id: str, pack: dict, concept_id: str, result: dict, mastery: dict) -> list:
    sup = Supervisor(db, learner_id)
    title = pack["by_id"][concept_id]["title"]
    history = [a.score for a in db.scalars(select(Attempt).where(
        Attempt.learner_id == learner_id, Attempt.concept == concept_id, Attempt.kind == "explain"
    ).order_by(Attempt.id.desc())).all()]                       # newest first, includes this attempt
    score = result["score"]
    lows = next((i for i, s in enumerate(history) if s >= 50), len(history))
    sup.act("analyze_assessment", concept_id, f"Explain-back on {title} scored {score}/100.",
            {"history": history[:5], "weakest": result["weakest"]})

    if score < 50:
        if lows == 1 and _add_plan(db, learner_id, concept_id, "revise", 20, result["weakest"] or ""):
            sup.act("schedule_revision", concept_id, f"First low score: 20-minute revision of '{result['weakest']}' tomorrow.")
        if lows == 2 or (result["misconceptions"] and len(history) > 1):
            used = len(db.scalars(select(AgentAction).where(AgentAction.learner_id == learner_id,
                                                           AgentAction.concept == concept_id,
                                                           AgentAction.tool == "change_method")).all())
            best = intervention_evaluator.best_method(learner_twin.load_events(db, learner_id), METHODS)
            method = best or METHODS[used % len(METHODS)]
            why = ("it has worked best for you so far (OriginTwin)" if best else
                   "trying a different way of teaching it")
            sup.act("change_method", concept_id,
                    f"Two low scores in a row: teach {title} as a {method.replace('_', ' ')}, {why}.",
                    {"method": method, "text": pack["by_id"][concept_id]["methods"][method],
                     "chosen_by": "observed effectiveness" if best else "rotation"})
            easy = [q["id"] for q in pack["by_id"][concept_id]["questions"] if q["difficulty"] == 1]
            if easy and _add_plan(db, learner_id, concept_id, "practice", 10, "Easy practice: " + ", ".join(easy)):
                sup.act("easy_practice", concept_id, f"Added easy practice questions on {title} to rebuild confidence.",
                        {"questions": easy})
        if lows >= 3 and not _pending(db, learner_id, "origin_trace_plan", concept_id):
            trace = engine.origin_trace(pack, concept_id, mastery)
            start = trace["first_gap"] or concept_id
            options = intervention_evaluator.evaluate(
                pack, start, (mastery.get(start) or {}).get("score") or 0,
                engine.origin_trace(pack, start, mastery)["first_gap"], learner_twin.load_events(db, learner_id))
            pick = next((s for s in options["strategies"] if s["recommended"]), None)
            sup.act("origin_trace_plan", concept_id,
                    f"Three low scores: a prerequisite may be missing. Trace to origin starts at "
                    f"{pack['by_id'][start]['title']}"
                    + (f"; OriginTwin suggests: {pick['label'].lower()} ({pick['basis']})." if pick else "."),
                    {"teach_order": trace["teach_order"], "strategy": pick["id"] if pick else None})
        if lows >= 4 and not _pending(db, learner_id, "teacher_help", concept_id):
            sup.act("teacher_help", concept_id,
                    f"Four low scores on {title}: recommend help from a teacher. Notify your class teacher?",
                    {"history": history[:5]})
        falling = len(history) >= 3 and history[0] < history[1] < history[2] and history[0] < 60
        if falling and not _pending(db, learner_id, "recovery_plan", None):
            weak = [cid for cid in _topo(pack) if (mastery.get(cid) or {}).get("score", 0) < 50
                    and not (mastery.get(cid) or {}).get("mastered")]
            sup.act("recovery_plan", None,
                    f"Three falling scores in a row on {title}: a recovery plan with weak concepts first and lighter days.",
                    {"concepts": weak[:4], "history": history[:3]})
    elif score < engine.MASTERY_THRESHOLD:
        if _add_plan(db, learner_id, concept_id, "revise", 15, result["weakest"] or ""):
            sup.act("schedule_revision", concept_id, f"Partly understood ({score}/100): short revision of '{result['weakest']}'.")
    else:
        before = next((s for s in history[1:] if s < engine.MASTERY_THRESHOLD), None)
        if before is not None:
            sup.act("verify_improvement", concept_id, f"Compared {title} before and after the interventions.",
                    {"before": before, "after": score, "effective": score - before >= 20 or score >= 80})
            for a in db.scalars(select(AgentAction).where(AgentAction.learner_id == learner_id,
                                                         AgentAction.concept == concept_id,
                                                         AgentAction.tool.in_(["schedule_revision", "change_method"]),
                                                         AgentAction.status == "done")).all():
                a.status = "resolved"
    return sup.created


def on_mastered(db: Session, learner_id: str, pack: dict, concept_id: str, unlocked: list[str]) -> list:
    sup = Supervisor(db, learner_id)
    title = pack["by_id"][concept_id]["title"]
    sup.act("update_mastery_score", concept_id, f"{title} mastered: score, hard question and weakest point all passed.")
    for nxt in unlocked[:1]:
        if not _pending(db, learner_id, "suggest_next", nxt):
            sup.act("suggest_next", nxt, f"{title} is mastered, which unlocks {pack['by_id'][nxt]['title']}. Add it to the plan?")
    return sup.created


def _topo(pack: dict) -> list[str]:
    from app.learning_simulator import topological_order
    return topological_order(pack)


def notify_teachers(db: Session, learner_id: str, text: str) -> int:
    from app.common import notify
    from app.models import ClassMember, ClassRoom
    teachers = {c.teacher_id for c in db.scalars(select(ClassRoom).join(ClassMember, ClassMember.class_id == ClassRoom.id)
                                                 .where(ClassMember.learner_id == learner_id)).all()}
    for t in teachers:
        notify(db, t, "teacher_help", text)
    return len(teachers)


def reschedule_missed(db: Session, learner_id: str, pack: dict, daily_minutes: int, today: date) -> list:
    """Move missed (past, undone) plan items into free time within the daily limit over the next week."""
    overdue = db.scalars(select(PlanItem).where(PlanItem.learner_id == learner_id, PlanItem.day < today,
                                                PlanItem.done.is_(False)).order_by(PlanItem.day, PlanItem.id)).all()
    if not overdue:
        return []
    upcoming = db.scalars(select(PlanItem).where(PlanItem.learner_id == learner_id, PlanItem.day >= today,
                                                 PlanItem.done.is_(False))).all()
    load = {}
    for it in upcoming:
        load[it.day] = load.get(it.day, 0) + it.minutes
    moved = []
    for it in overdue:
        target = next((today + timedelta(days=i) for i in range(7)
                       if load.get(today + timedelta(days=i), 0) + it.minutes <= daily_minutes), today + timedelta(days=7))
        moved.append({"title": pack["by_id"][it.concept]["title"], "kind": it.kind, "from": it.day.isoformat(),
                      "to": target.isoformat()})
        it.day = target
        load[target] = load.get(target, 0) + it.minutes
    sup = Supervisor(db, learner_id)
    sup.act("reschedule", None, f"Moved {len(moved)} missed session(s) into free time within your "
                                f"{daily_minutes} min/day limit.", {"moved": moved})
    return sup.created


def apply_decision(db: Session, learner_id: str, pack: dict, action: AgentAction, accept: bool) -> str:
    if action.status != "pending_approval":
        return action.status
    if not accept:
        action.status = "rejected"
        return action.status
    if action.tool == "origin_trace_plan":
        for i, cid in enumerate(action.detail.get("teach_order", [])):
            _add_plan(db, learner_id, cid, "learn", 20, "Origin Trace step", days_ahead=i + 1)
    elif action.tool == "suggest_next":
        _add_plan(db, learner_id, action.concept, "learn", 30, "Unlocked by mastery")
    elif action.tool == "recovery_plan":
        for i, cid in enumerate(action.detail.get("concepts", [])):
            _add_plan(db, learner_id, cid, "recover", 15, "Recovery plan: weak concept, lighter day", days_ahead=i + 1)
    elif action.tool == "teacher_help":
        title = pack["by_id"][action.concept]["title"] if action.concept else "a concept"
        from app.models import Learner
        name = db.get(Learner, learner_id).name
        if notify_teachers(db, learner_id, f"{name} has scored low four times on {title} and asked for help."):
            action.status = "teacher_notified"
        else:
            action.status = "accepted"
            action.detail = {**action.detail, "note": "Not in any class yet: join a class so a teacher can be notified."}
        return action.status
    action.status = "accepted"
    return action.status
