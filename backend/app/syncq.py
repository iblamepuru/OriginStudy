"""Offline queue. Cloud-only tasks requested while the phone is offline wait here and run
when the device comes back online. Feature modules register a handler per task name."""

from typing import Callable

from sqlalchemy import select

from app.models import SyncTask

HANDLERS: dict[str, Callable] = {}


def handler(task: str):
    def wrap(fn):
        HANDLERS[task] = fn
        return fn
    return wrap


def enqueue(db, learner_id: str, task: str, payload: dict) -> SyncTask:
    t = SyncTask(learner_id=learner_id, task=task, payload=payload)
    db.add(t)
    db.flush()
    return t


def process(db, learner_id: str) -> list[dict]:
    from app.learner_twin import utcnow
    done = []
    for t in db.scalars(select(SyncTask).where(SyncTask.learner_id == learner_id, SyncTask.status == "queued")
                        .order_by(SyncTask.id)).all():
        fn = HANDLERS.get(t.task)
        try:
            t.result = fn(db, learner_id, t.payload) if fn else {"note": "no handler"}
            t.status = "done"
        except Exception as e:                       # keep the queue moving; record the failure
            t.status, t.result = "failed", {"error": str(e)[:200]}
        t.done_at = utcnow()
        done.append({"id": t.id, "task": t.task, "status": t.status})
    return done


def queue_json(db, learner_id: str) -> list[dict]:
    rows = db.scalars(select(SyncTask).where(SyncTask.learner_id == learner_id).order_by(SyncTask.id.desc()).limit(20)).all()
    return [{"id": t.id, "task": t.task, "status": t.status, "payload": t.payload, "result": t.result,
             "at": t.at.isoformat(), "done_at": t.done_at.isoformat() if t.done_at else None} for t in rows]
