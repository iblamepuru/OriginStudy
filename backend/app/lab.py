"""Pocket Lab. Two separate observations and one scheduled retrieval opportunity."""
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import engine, learner_twin
from app.common import add_minutes, get_learner, mastery_map, pack, require_role
from app.db import get_db
from app.models import LabTrial, PlanItem
from app.study_clock import today_ist

router = APIRouter(prefix="/api/learners/{learner_id}/lab")

# concept, initial correct choice, transfer correct choice, gap description
EXPERIMENTS = {
    "pitch": ("freq_amp", 1, 2, "Distinguish amplitude from frequency"),
    "alias": ("nyquist", 0, 1, "Sampling below the Nyquist rate"),
}


class TrialIn(BaseModel, extra="forbid"):
    experiment: Literal["pitch", "alias"]
    initial: int = Field(ge=0, le=2)
    transfer: int = Field(ge=0, le=2)
    source: Literal["mic", "tone"]


def knowledge(db, learner_id, concept):
    twin = learner_twin.build(db, learner_id, pack())
    est = next(c["estimate"] for c in twin["concepts"] if c["id"] == concept)
    return {"known": round(100 * est["p_known"]), "observations": est["observations"],
            "confidence": est["confidence"]}


@router.get("")
def history(learner_id: str, db: Session = Depends(get_db)):
    require_role(get_learner(db, learner_id), "student")
    rows = db.scalars(select(LabTrial).where(LabTrial.learner_id == learner_id)
                      .order_by(LabTrial.day.desc(), LabTrial.experiment).limit(10))
    return {"items": [row.details for row in rows]}


@router.post("")
def complete(learner_id: str, body: TrialIn, db: Session = Depends(get_db)):
    require_role(get_learner(db, learner_id), "student")
    day = today_ist()
    identity = (learner_id, body.experiment, day)
    prior = db.get(LabTrial, identity)
    if prior:
        return {**prior.details, "repeat": True}
    concept, initial, transfer, gap = EXPERIMENTS[body.experiment]
    row = LabTrial(learner_id=learner_id, experiment=body.experiment, day=day, details={})
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        prior = db.get(LabTrial, identity)
        if prior is None:
            raise
        return {**prior.details, "repeat": True}
    before = knowledge(db, learner_id, concept)
    prediction, final = body.initial == initial, body.transfer == transfer
    for phase, correct in (("prediction", prediction), ("transfer", final)):
        learner_twin.record_event(db, learner_id, concept, "answer", "pocket_lab", correct=correct,
                                  detail={"phase": phase, "tag": gap, "experiment": body.experiment})
        if phase == "prediction":
            midpoint = knowledge(db, learner_id, concept)
    after = knowledge(db, learner_id, concept)
    # A new example after feedback is encouraging but does not establish durable learning.
    trace = engine.origin_trace(pack(), concept, mastery_map(db, learner_id))
    target = concept if final else trace["first_gap"] or concept
    due = day + timedelta(days=1 if final else 0)
    for item in db.scalars(select(PlanItem).where(PlanItem.learner_id == learner_id,
                           PlanItem.kind == "lab_" + body.experiment, PlanItem.done.is_(False))):
        item.done = True
    note = ("Try a fresh quiz without the graph" if final else "Revisit the first gap in Origin Trace")
    db.add(PlanItem(learner_id=learner_id, concept=target, day=due, kind="lab_" + body.experiment,
                    minutes=5, note=note))
    add_minutes(db, learner_id, 2, "pocket_lab", body.experiment, day)
    version = learner_twin.save_snapshot(db, learner_id, pack(), "Pocket Lab · " + gap)
    row.details = {"experiment": body.experiment, "day": day.isoformat(), "source": body.source,
                   "prediction": prediction, "transfer": final, "before": before, "midpoint": midpoint, "after": after,
                   "version": version, "target": target, "topic": pack()["by_id"][target]["title"],
                   "due": due.isoformat(), "note": note}
    db.commit()
    return {**row.details, "repeat": False}
