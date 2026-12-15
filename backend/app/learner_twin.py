"""OriginTwin: the learner digital twin.

A continuously updated model of one student's learning state, rebuilt from
their learning events:

    learning events --> Learning Event Processor (record_event)
                    --> per-concept state: validated mastery (observed),
                        P(known) by Bayesian Knowledge Tracing (estimate),
                        retention by forgetting curve (estimate),
                        misconception history (observed)
                    --> learner-level signals: coverage, readiness, consistency
                    --> versioned snapshots, predictions vs observed results

Design rules:
  * Observed values and estimates are labelled separately in every response.
  * Each estimate carries a confidence label based on how much evidence it has.
  * The twin models learning only. It never infers intelligence, personality,
    mood or emotional state from performance (see EXCLUDED_BY_DESIGN).
  * Demo data is tagged source="demo" and reported as illustrative.
"""

from app.study_clock import INDIA
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import engine, intervention_evaluator, knowledge_tracing as kt, retention
from app.learning_simulator import topological_order
from app.models import Learner, Mastery, TwinEvent, TwinPrediction, TwinSnapshot

EXCLUDED_BY_DESIGN = ["intelligence or ability ranking", "personality", "mood or emotional state",
                      "predicted exam rank or marks"]
CONSISTENCY_WINDOW_DAYS = 14


def _utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------- #
# Learning Event Processor
# --------------------------------------------------------------------------- #
def record_event(db: Session, learner_id: str, concept: str, kind: str, source: str, *, correct: bool | None = None,
                 score: int | None = None, score_before: int | None = None, method: str | None = None,
                 detail: dict | None = None, at: datetime | None = None) -> TwinEvent:
    ev = TwinEvent(learner_id=learner_id, concept=concept, kind=kind, source=source, correct=correct, score=score,
                   score_before=score_before, method=method, detail=detail or {}, at=at or utcnow())
    db.add(ev)
    return ev


def event_dict(e: TwinEvent) -> dict:
    return {"id": e.id, "concept": e.concept, "kind": e.kind, "source": e.source, "correct": e.correct,
            "score": e.score, "score_before": e.score_before, "method": e.method, "detail": e.detail or {},
            "at": _utc(e.at)}


def load_events(db: Session, learner_id: str) -> list[dict]:
    db.flush()
    rows = db.scalars(select(TwinEvent).where(TwinEvent.learner_id == learner_id)
                      .order_by(TwinEvent.at, TwinEvent.id)).all()
    return [event_dict(e) for e in rows]


def observations(events: list[dict], concept: str) -> list[bool]:
    """BKT evidence: answered questions, plus explain-backs that are clearly right or clearly wrong."""
    out = []
    for e in events:
        if e["concept"] != concept:
            continue
        if e["kind"] == "answer" and e["correct"] is not None:
            out.append(e["correct"])
        elif e["kind"] == "explain" and e["score"] is not None:
            obs = kt.explain_as_observation(e["score"])
            if obs is not None:
                out.append(obs)
    return out


def recalls(events: list[dict], concept: str) -> list[tuple[datetime, bool]]:
    return [(e["at"], b) for e in events if e["concept"] == concept
            for b in [e["correct"] if e["kind"] == "answer" else
                      kt.explain_as_observation(e["score"]) if e["kind"] == "explain" and e["score"] is not None else None]
            if b is not None]


def misconceptions(events: list[dict], concept: str) -> list[dict]:
    counts: dict[str, int] = {}
    for e in events:
        if e["concept"] != concept:
            continue
        labels = e["detail"].get("misconceptions", []) if e["kind"] == "explain" else (
            [e["detail"]["tag"]] if e["kind"] == "answer" and e["correct"] is False and e["detail"].get("tag") else [])
        for label in labels:
            counts[label] = counts.get(label, 0) + 1
    return [{"label": k, "count": v} for k, v in sorted(counts.items(), key=lambda kv: -kv[1])]


# --------------------------------------------------------------------------- #
# Building the twin
# --------------------------------------------------------------------------- #
def build(db: Session, learner_id: str, pack: dict, now: datetime | None = None) -> dict:
    now = now or utcnow()
    learner = db.get(Learner, learner_id)
    events = load_events(db, learner_id)
    mastery_rows = {m.concept: m for m in db.scalars(select(Mastery).where(Mastery.learner_id == learner_id)).all()}
    mastery = {cid: {"score": m.score, "mastered": m.mastered} for cid, m in mastery_rows.items()}
    order = topological_order(pack)

    concepts = []
    for cid in order:
        c = pack["by_id"][cid]
        bkt = kt.estimate(observations(events, cid))
        ret = retention.estimate(recalls(events, cid), now)
        p_recall = round(bkt["p_known"] * ret["retention"], 3) if ret["retention"] is not None else None
        mine = [e for e in events if e["concept"] == cid]
        concepts.append({
            "id": cid, "title": c["title"], "prerequisites": c["prerequisites"],
            "status": engine.status_of(c, mastery),
            "observed": {"mastery": (mastery.get(cid) or {}).get("score"),
                         "mastered": bool((mastery.get(cid) or {}).get("mastered"))},
            "estimate": {"p_known": bkt["p_known"], "p_recall_now": p_recall, "confidence": bkt["confidence"],
                         "observations": bkt["observations"], "history": bkt["history"]},
            "retention": ret,
            "misconceptions": misconceptions(events, cid),
            "last_activity": mine[-1]["at"].isoformat() if mine else None,
            "demo_data": any(e["source"] == "demo" for e in mine),
        })
    by_id = {c["id"]: c for c in concepts}

    # Learner-level signals
    total = len(concepts)
    mastered_n = sum(c["observed"]["mastered"] for c in concepts)
    readiness = [c["estimate"]["p_recall_now"] if c["estimate"]["p_recall_now"] is not None else c["estimate"]["p_known"]
                 for c in concepts]
    min_obs = min((c["estimate"]["observations"] for c in concepts), default=0)
    real = [e for e in events if e["source"] != "demo"]
    window = now - timedelta(days=CONSISTENCY_WINDOW_DAYS)
    active_days = len({e["at"].astimezone(INDIA).date() for e in real if e["at"] >= window})
    speed = []
    for c in concepts:
        if c["observed"]["mastered"]:
            n = sum(1 for e in real if e["concept"] == c["id"] and e["kind"] in ("explain", "quiz"))
            if n:
                speed.append(n)

    # Focus, weakest prerequisite, suggested intervention, recommended action
    recent = [e for e in reversed(real) if e["concept"] in by_id and not by_id[e["concept"]]["observed"]["mastered"]]
    unmastered = [cid for cid in order if not by_id[cid]["observed"]["mastered"]]
    focus = recent[0]["concept"] if recent else (unmastered[-1] if unmastered else None)
    trace = engine.origin_trace(pack, focus, mastery) if focus else None
    start = (trace["first_gap"] if trace else None) or focus
    suggestion = None
    if start:
        ev = intervention_evaluator.evaluate(pack, start, by_id[start]["observed"]["mastery"] or 0,
                                             engine.origin_trace(pack, start, mastery)["first_gap"], events)
        suggestion = next((s for s in ev["strategies"] if s["recommended"]), None)
    due = [c for c in concepts if c["observed"]["mastered"] and c["retention"]["due"]]
    if start is None:
        action = {"type": "done", "text": "Every concept on this track is mastered. Keep up spaced revision."}
    elif by_id[start]["estimate"]["observations"] < 3:
        action = {"type": "assess", "concept": start,
                  "text": f"Take a short assessment on {by_id[start]['title']} so the twin has enough evidence."}
    elif due:
        c = min(due, key=lambda x: x["retention"]["retention"])
        action = {"type": "revise", "concept": c["id"],
                  "text": f"Revise {c['title']}: estimated retention {round(100 * c['retention']['retention'])}%."}
    else:
        action = {"type": "learn", "concept": start,
                  "text": f"{suggestion['label']} on {by_id[start]['title']}." if suggestion else
                          f"Study {by_id[start]['title']}."}

    days_left = (learner.exam_date - now.astimezone(INDIA).date()).days if learner and learner.exam_date else None
    latest = db.scalar(select(TwinSnapshot.version).where(TwinSnapshot.learner_id == learner_id)
                       .order_by(TwinSnapshot.version.desc()).limit(1))
    return {
        "learner": {"id": learner_id, "name": learner.name if learner else None, "track": pack["name"],
                    "language": learner.language if learner else None,
                    "exam_date": learner.exam_date.isoformat() if learner and learner.exam_date else None,
                    "days_left": days_left, "daily_minutes": learner.daily_minutes if learner else 30},
        "version": latest or 0,
        "generated_at": now.isoformat(),
        "summary": {
            "coverage": {"mastered": mastered_n, "total": total, "kind": "observed"},
            "readiness": {"value": round(sum(readiness) / total, 3) if total else None, "kind": "estimate",
                          "confidence": kt.confidence(min_obs),
                          "note": "Mean estimated recall across concepts. Not a predicted exam mark."},
            "consistency": {"active_days": active_days, "window_days": CONSISTENCY_WINDOW_DAYS, "kind": "observed"},
            "learning_speed": {"assessments_per_mastered_concept": round(sum(speed) / len(speed), 1) if speed else None,
                               "kind": "observed",
                               "note": None if speed else "Not enough evidence yet"},
            "focus": {"id": focus, "title": by_id[focus]["title"]} if focus else None,
            "weakest_prerequisite": {"id": start, "title": by_id[start]["title"],
                                     "mastery": by_id[start]["observed"]["mastery"]} if start else None,
            "suggested_intervention": suggestion,
            "recommended_action": action,
            "reviews_due": [{"id": c["id"], "title": c["title"], "retention": c["retention"]["retention"]} for c in due],
        },
        "concepts": concepts,
        "methods": intervention_evaluator.method_effectiveness(events),
        "demo_data": any(e["source"] == "demo" for e in events),
        "excluded_by_design": EXCLUDED_BY_DESIGN,
    }


def simulator_states(twin: dict) -> dict:
    return {c["id"]: {"p_known": c["estimate"]["p_known"], "mastered": c["observed"]["mastered"]}
            for c in twin["concepts"]}


# --------------------------------------------------------------------------- #
# Versioning, predictions, timeline
# --------------------------------------------------------------------------- #
def _compact(twin: dict) -> dict:
    return {"concepts": {c["id"]: {"mastery": c["observed"]["mastery"], "status": c["status"],
                                   "p_known": c["estimate"]["p_known"]} for c in twin["concepts"]},
            "coverage": twin["summary"]["coverage"]["mastered"]}


def save_snapshot(db: Session, learner_id: str, pack: dict, reason: str) -> int:
    """Store a new twin version if the state changed. Returns the current version."""
    state = _compact(build(db, learner_id, pack))
    last = db.scalar(select(TwinSnapshot).where(TwinSnapshot.learner_id == learner_id)
                     .order_by(TwinSnapshot.version.desc()).limit(1))
    if last and last.state == state:
        return last.version
    version = (last.version if last else 0) + 1
    db.add(TwinSnapshot(learner_id=learner_id, version=version, reason=reason, state=state))
    db.flush()
    return version


def create_prediction(db: Session, learner_id: str, concept: str, strategy: dict, baseline: int) -> TwinPrediction:
    p = TwinPrediction(learner_id=learner_id, concept=concept, strategy=strategy["id"], baseline=baseline,
                       predicted=strategy["predicted_after"], basis=strategy["basis"])
    db.add(p)
    db.flush()
    return p


def resolve_predictions(db: Session, learner_id: str, concept: str, observed: int) -> list[TwinPrediction]:
    open_ = db.scalars(select(TwinPrediction).where(TwinPrediction.learner_id == learner_id,
                                                    TwinPrediction.concept == concept,
                                                    TwinPrediction.observed.is_(None))).all()
    for p in open_:
        p.observed, p.resolved_at = observed, utcnow()
    return list(open_)


def prediction_json(p: TwinPrediction, pack: dict) -> dict:
    return {"id": p.id, "concept": p.concept, "title": pack["by_id"][p.concept]["title"], "strategy": p.strategy,
            "strategy_label": intervention_evaluator.STRATEGIES[p.strategy]["label"], "baseline": p.baseline,
            "predicted": p.predicted, "basis": p.basis, "observed": p.observed,
            "error": None if p.observed is None else p.observed - p.predicted,
            "at": _utc(p.at).isoformat(), "resolved_at": _utc(p.resolved_at).isoformat() if p.resolved_at else None}


EVENT_TEXT = {
    "answer": lambda e, t: f"{'Right' if e['correct'] else 'Wrong'} answer on {t} ({'Pocket Lab ' + e['detail']['phase'] if e['source'] == 'pocket_lab' else e['source']})",
    "explain": lambda e, t: f"Explain-back on {t} scored {e['score']}",
    "quiz": lambda e, t: f"Adaptive quiz on {t} scored {e['score']}",
    "lesson": lambda e, t: f"Opened the {(e['method'] or 'lesson').replace('_', ' ')} lesson on {t}",
    "simulation": lambda e, t: f"Used the simulation on {t}",
}


def timeline(db: Session, learner_id: str, pack: dict, limit: int = 40) -> dict:
    events = load_events(db, learner_id)
    snaps = db.scalars(select(TwinSnapshot).where(TwinSnapshot.learner_id == learner_id)
                       .order_by(TwinSnapshot.version)).all()
    versions, prev = [], None
    for s in snaps:
        changes = []
        for cid, cur in s.state["concepts"].items():
            old = (prev or {}).get("concepts", {}).get(cid)
            if old is None:
                changes.append({"concept": cid, "title": pack["by_id"][cid]["title"], "field": "created",
                                "to": cur["mastery"]})
                continue
            if old["status"] != cur["status"]:
                changes.append({"concept": cid, "title": pack["by_id"][cid]["title"], "field": "status",
                                "from": old["status"], "to": cur["status"]})
            if (old["mastery"] or 0) != (cur["mastery"] or 0):
                changes.append({"concept": cid, "title": pack["by_id"][cid]["title"], "field": "mastery",
                                "from": old["mastery"], "to": cur["mastery"]})
            if abs((old["p_known"] or 0) - (cur["p_known"] or 0)) >= 0.05:
                changes.append({"concept": cid, "title": pack["by_id"][cid]["title"], "field": "p_known",
                                "from": old["p_known"], "to": cur["p_known"]})
        versions.append({"version": s.version, "reason": s.reason, "at": _utc(s.at).isoformat(),
                         "changes": changes if prev else [{"field": "created", "count": len(changes)}]})
        prev = s.state
    preds = db.scalars(select(TwinPrediction).where(TwinPrediction.learner_id == learner_id)
                       .order_by(TwinPrediction.id.desc())).all()
    return {
        "events": [{"id": e["id"], "concept": e["concept"], "kind": e["kind"], "source": e["source"],
                    "text": EVENT_TEXT[e["kind"]](e, engine.study_pack()["by_id"][e["concept"]]["title"]),
                    "at": e["at"].isoformat()} for e in reversed(events[-limit:])],
        "versions": list(reversed(versions)),
        "predictions": [prediction_json(p, pack) for p in preds],
    }
