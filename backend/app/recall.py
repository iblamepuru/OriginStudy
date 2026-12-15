"""Short student recall sessions. Class replies select topics but do not alter scores."""
import json
from datetime import date, timedelta
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictBool, StrictInt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import engine, knowledge_tracing, learner_twin, tracks
from app.common import get_learner, pack, require_role
from app.db import get_db
from app.models import ExitTicket, RecallAttempt, TicketReply
from app.study_clock import today_ist

router = APIRouter(prefix="/api/learners/{learner_id}/recall")
LIMIT = 3
INTERVALS = (1, 3, 7, 14)


@lru_cache
def questions():
    return json.loads(engine.verified_bytes("recall.json"))["items"]


def ticket_gaps(db, uid):
    # Only the latest submitted ticket per topic. A newer successful check clears an old miss.
    rows = db.execute(select(ExitTicket, TicketReply).join(TicketReply).where(
        TicketReply.learner_id == uid).order_by(ExitTicket.id.desc()))
    gaps = {}
    for ticket, reply in rows:
        if ticket.topic in gaps:
            continue
        qs = engine.study_pack()["by_id"][ticket.topic]["questions"]
        missed = [i for i, answer in enumerate(reply.answers) if answer != qs[i]["answer"]]
        if any(reply.confident[i] for i in missed):
            reason = (0, "You felt confident but missed a class question.")
        elif missed:
            reason = (1, "You missed a question in class.")
        elif not all(reply.confident):
            reason = (3, "You got it right in class but felt unsure.")
        else:
            reason = None
        gaps[ticket.topic] = ticket.id, reason
    return gaps


def plan(db, uid, today):
    me = get_learner(db, uid)
    require_role(me, "student")
    target = (me.profile or {}).get("exam_target", "gate-ece")
    subjects = tracks.subjects(target)
    events = learner_twin.load_events(db, uid)
    rows = db.scalars(select(RecallAttempt).where(RecallAttempt.learner_id == uid)
                      .order_by(RecallAttempt.day, RecallAttempt.slot)).all()
    latest = {r.topic: r for r in rows}
    done = [r.result for r in rows if r.day == today]
    history = {}
    for r in rows:
        history[r.day] = history.get(r.day, 0) + 1
    week = [{"day": d, "count": history.get(d, 0)}
            for d in (today - timedelta(days=n) for n in range(6, -1, -1))]
    upcoming = sorted([{"title": r.result["title"], "due": r.due} for r in latest.values()
                       if r.due > today], key=lambda x: x["due"])
    result = {"day": today, "goal": LIMIT, "done": done, "week": week, "next": None,
              "upcoming": upcoming, "target": tracks.BY_ID[target]["name"]}
    if len(done) >= LIMIT:
        return result, None

    gaps = ticket_gaps(db, uid)
    labels = {s["id"]: s["title"] for s in engine.load_pack("library")["subjects"]}
    ranked = []
    for i, c in enumerate(engine.study_pack()["concepts"]):
        cid = c["id"]
        last = latest.get(cid)
        if last and last.day == today:
            continue
        ticket_id, gap = gaps.get(cid, (None, None))
        if last and last.ticket == ticket_id:
            gap = None
        subject = c.get("subject")
        core = cid in pack()["by_id"]
        in_track = (core and target == "gate-ece") or subject in subjects
        mine = [e for e in events if e["concept"] == cid]
        evidence = learner_twin.observations(mine, cid)
        estimate = knowledge_tracing.estimate(evidence)
        # A fresh class gap can bring a planned topic forward.
        if gap:
            priority, reason = gap
        elif last:
            if last.due > today:
                continue
            priority, reason = 2, ("Last time you felt confident but missed this." if
                not last.result["correct"] and last.result["confident"] else
                "Your scheduled review is due.")
        elif evidence and (in_track or any(e["source"] != "demo" for e in mine)):
            priority, reason = ((4, "Your last check on this topic was incorrect.") if not evidence[-1]
                                else (5, "Check what you remember from earlier practice."))
            if all(e["source"] == "demo" for e in mine):
                reason = "Demo history suggests a topic to revisit."
        elif in_track:
            priority, reason = 6, "A new topic for " + result["target"] + "."
        else:
            continue
        # Prefer overdue checks and lower estimates, with curriculum order as the last tie-break.
        rank = (priority, last.due if last else today, estimate["p_known"],
                -1 if core else subjects.index(subject) if subject in subjects else 99, i)
        ranked.append((rank, c, reason, labels.get(subject, "GATE ECE"), estimate, ticket_id, last))
    if not ranked:
        return result, None
    _, topic, reason, label, estimate, ticket_id, last = min(ranked, key=lambda item: item[0])
    cid = topic["id"]
    bank = [questions()[cid], *topic["questions"]]
    turn = last.result["turn"] + 1 if last else 0
    q = bank[turn % len(bank)]
    result["next"] = {"topic": cid, "title": topic["title"], "subject": label, "reason": reason,
                      "question": engine.public_question(q), "turn": turn}
    return result, (q, estimate, ticket_id, last)


@router.get("")
def session(learner_id: str, db: Session = Depends(get_db)):
    return plan(db, learner_id, today_ist())[0]


class Response(BaseModel, extra="forbid"):
    day: date
    topic: str = Field(max_length=40)
    question: str = Field(max_length=80)
    choice: StrictInt = Field(ge=0, le=3)
    confident: StrictBool


@router.post("")
def answer(learner_id: str, body: Response, db: Session = Depends(get_db)):
    today = today_ist()
    state, private = plan(db, learner_id, today)
    if body.day != today:
        raise HTTPException(409, "A new day has started. Reload your session.")
    prior = next((r for r in state["done"] if r["topic"] == body.topic), None)
    if prior and prior["question"]["id"] == body.question:
        return {"session": state, "review": prior}
    current = state["next"]
    if not current or current["topic"] != body.topic or current["question"]["id"] != body.question:
        raise HTTPException(409, "Your session has changed. Reload to continue.")
    q, before, ticket_id, last = private
    ok = body.choice == q["answer"]
    streak = (last.result["streak"] if last else 0) + 1 if ok and body.confident else 0
    due = today + timedelta(days=INTERVALS[min(streak, len(INTERVALS)-1)])
    row = RecallAttempt(learner_id=learner_id, day=today, topic=body.topic, slot=len(state["done"]),
                        due=due, ticket=ticket_id, result={})
    db.add(row)
    try:
        db.flush()
        learner_twin.record_event(db, learner_id, body.topic, "answer", "recall", correct=ok,
                                  detail={"question": q["id"], "confident": body.confident})
        events = learner_twin.load_events(db, learner_id)
        after = knowledge_tracing.estimate(learner_twin.observations(events, body.topic))
        row.result = {**current, "correct": ok, "choice": body.choice, "confident": body.confident,
                      "why": q["why"], "answer": q["answer"], "due": due.isoformat(),
                      "before": before["p_known"], "after": after["p_known"], "streak": streak,
                      "observations": after["observations"], "confidence": after["confidence"]}
        learner_twin.save_snapshot(db, learner_id, pack(), "Daily recall · " + current["title"])
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Another answer was saved. Reload to continue.") from None
    return {"session": plan(db, learner_id, today)[0], "review": row.result}


@router.post("/{day}/{topic}/coach")
def coach(learner_id: str, day: date, topic: str, db: Session = Depends(get_db)):
    from app import llm, validator
    from app.common import device
    me = get_learner(db, learner_id)
    require_role(me, "student")
    row = db.get(RecallAttempt, (learner_id, day, topic))
    if row is None:
        raise HTTPException(404, "Complete this recall question first.")
    r = row.result
    q = r["question"]
    lesson = engine.study_pack()["by_id"][topic]
    text = None
    if device(db, learner_id).online and llm.configured():
        instruction = ("Reinforce the correct answer using a short analogy." if r["correct"] else
                       "Contrast the chosen option with the correct answer. Explain the specific mistake gently.")
        text = llm.chat("recall_coach", instruction + " Use only the given facts. Write two short sentences in "
                        + llm.LANG_NAMES.get(me.language, "English") + ". Plain text, no headings.",
                        f"Question: {q['q']}\nChosen: {q['options'][r['choice']]}\n"
                        f"Correct: {q['options'][r['answer']]}\nReason: {r['why']}\nLesson: {lesson['lesson']}",
                        240, learner_id=learner_id, db=db,
                        accept=lambda s: validator.basic(s, 900, me.language) is None)
        issue = validator.basic(text, 900, me.language)
        validator.log(db, "recall_coach", "fell_back" if issue else "pass", issue or "", learner_id)
        db.commit()
        if not issue:
            return {"source": llm.model_name(), "text": text, "lang": me.language}
    brief = lesson.get("briefs", {}).get(me.language)
    return {"source": "Study notes", "text": brief or lesson.get("example") or lesson["lesson"],
            "lang": me.language if brief else "en"}
