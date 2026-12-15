"""Helpers shared by every route module."""

import time
from app.study_clock import today_ist
from datetime import date

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import edgesense, engine
from app.models import (AgentAction, ConceptState, DeviceState, InferenceLog, Learner, Mastery, Notification,
                        StudyLog)


def pack():
    return engine.load_pack()


def get_learner(db: Session, learner_id: str) -> Learner:
    learner = db.get(Learner, learner_id)
    if not learner:
        raise HTTPException(404, "Learner not found")
    return learner


def mastery_map(db: Session, learner_id: str) -> dict:
    rows = db.scalars(select(Mastery).where(Mastery.learner_id == learner_id)).all()
    return {m.concept: {"score": m.score, "mastered": m.mastered} for m in rows}


def get_mastery(db, learner_id, concept) -> Mastery:
    m = db.get(Mastery, (learner_id, concept))
    if not m:
        m = Mastery(learner_id=learner_id, concept=concept, score=0)
        db.add(m)
    return m


def statuses(db, learner_id) -> dict:
    mm = mastery_map(db, learner_id)
    return {c["id"]: engine.status_of(c, mm) for c in pack()["concepts"]}


def record_transitions(db, learner_id, before: dict, reason: str) -> list[str]:
    """Write a concept_states row for every concept whose status changed; return newly unlocked ones."""
    db.flush()
    after = statuses(db, learner_id)
    mm = mastery_map(db, learner_id)
    unlocked = []
    for cid, st in after.items():
        if before.get(cid) != st:
            db.add(ConceptState(learner_id=learner_id, concept=cid, state=st,
                                mastery=(mm.get(cid) or {}).get("score") or 0, reason=reason))
            if before.get(cid) == "locked":
                unlocked.append(cid)
    return unlocked


def device(db, learner_id) -> DeviceState:
    d = db.get(DeviceState, learner_id)
    if not d:
        d = DeviceState(learner_id=learner_id)
        db.add(d)
        db.flush()
    return d


def log_call(db, learner_id, task, started, validator="pass"):
    d = device(db, learner_id)
    backend, why = edgesense.route(task, d)
    cap = edgesense.output_cap(task, d)
    entry = InferenceLog(learner_id=learner_id, task=task, backend=backend, reason=why, simulated=True,
                         latency_ms=int((time.perf_counter() - started) * 1000), validator=validator, output_cap=cap)
    db.add(entry)
    return {"task": task, "backend": backend, "reason": why, "simulated": True, "output_cap": cap}


def action_json(a: AgentAction) -> dict:
    return {"id": a.id, "tool": a.tool, "concept": a.concept, "reason": a.reason, "detail": a.detail,
            "status": a.status, "at": a.at.isoformat() if a.at else None}



def learner_json(l: Learner) -> dict:
    return {"id": l.id, "name": l.name, "role": l.role, "language": l.language, "track": l.track,
            "exam_date": l.exam_date.isoformat() if l.exam_date else None, "daily_minutes": l.daily_minutes,
            "profile": l.profile or {}}




def require_role(learner: Learner, *roles: str) -> None:
    if learner.role not in roles:
        raise HTTPException(403, f"This needs a {' or '.join(roles)} profile")


def add_minutes(db, learner_id: str, minutes: int, source: str, detail: str = "", day: date | None = None) -> None:
    """Record study time for streaks, the heatmap and dashboards (estimated per activity in the twin)."""
    db.add(StudyLog(learner_id=learner_id, day=day or today_ist(), minutes=minutes, source=source, detail=detail[:60]))


def notify(db, learner_id: str, kind: str, text: str) -> Notification:
    n = Notification(learner_id=learner_id, kind=kind, text=text)
    db.add(n)
    return n
