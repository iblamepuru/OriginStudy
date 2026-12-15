"""Class exit tickets and independent, repeatable interview practice."""
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictBool, StrictInt
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import career, engine, llm, validator
from app.common import get_learner, require_role
from app.db import get_db
from app.models import ClassMember, ExitTicket, Learner, PanelRound, TicketReply
from app.routes_teacher import teacher, own_class, member_class
from app.routes_interview import candidate, state

router = APIRouter(prefix="/api/learners/{learner_id}")


def timestamp(at):
    # SQLite returns a naive datetime even though the stored value is UTC.
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).isoformat()


def topics():
    lib = engine.load_pack("library")
    labels = {s["id"]: s["title"] for s in lib["subjects"]}
    return {c["id"]: {"id": c["id"], "title": c["title"], "subject": labels.get(c.get("subject"), "GATE ECE"),
                     "lesson": c["lesson"], "example": c.get("example"), "questions": c["questions"][:2]}
            for c in engine.study_pack()["concepts"]}


@router.get("/exit-topics")
def exit_topics(learner_id: str, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    return {"topics": list(topics().values())}


class Launch(BaseModel):
    topic: str = Field(max_length=40)


@router.post("/classes/{class_id}/tickets")
def launch_ticket(learner_id: str, class_id: int, body: Launch, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    if body.topic not in topics():
        raise HTTPException(404, "Topic unavailable")
    ticket = ExitTicket(class_id=class_id, topic=body.topic)
    db.add(ticket)
    db.commit()
    return {"id": ticket.id}


@router.get("/classes/{class_id}/tickets")
def tickets(learner_id: str, class_id: int, db: Session = Depends(get_db)):
    user = get_learner(db, learner_id)
    owner = user.role == "teacher"
    if owner:
        own_class(db, learner_id, class_id)
    else:
        require_role(user, "student")
        member_class(db, learner_id, class_id)
    members = db.scalar(select(func.count()).select_from(ClassMember).join(Learner).where(
        ClassMember.class_id == class_id, Learner.role == "student"))
    catalogue = topics()
    items = []
    for ticket in db.scalars(select(ExitTicket).where(ExitTicket.class_id == class_id).order_by(ExitTicket.id.desc())):
        lesson = catalogue[ticket.topic]
        qs = lesson["questions"]
        data = {"id": ticket.id, "title": lesson["title"], "subject": lesson["subject"],
                "closed": ticket.closed, "at": timestamp(ticket.at), "topic": ticket.topic}
        if owner:
            replies = db.scalars(select(TicketReply).where(TicketReply.ticket_id == ticket.id)).all()
            data["count"] = len(replies)
            data["questions"] = []
            for i, q in enumerate(qs):
                choices = [r.answers[i] for r in replies]
                data["questions"].append({**q, "counts": [choices.count(n) for n in range(len(q["options"]))],
                    "confident_misses": sum(r.confident[i] and r.answers[i] != q["answer"] for r in replies),
                    "unsure_correct": sum(not r.confident[i] and r.answers[i] == q["answer"] for r in replies)})
        else:
            mine = db.get(TicketReply, (ticket.id, learner_id))
            data["questions"] = [engine.public_question(q) for q in qs]
            if mine:
                data["review"] = [{"chosen": mine.answers[i], "answer": q["answer"], "why": q["why"]}
                                  for i, q in enumerate(qs)]
        items.append(data)
    return {"students": members, "items": items}


class Reply(BaseModel):
    answers: tuple[StrictInt, StrictInt]
    confident: tuple[StrictBool, StrictBool]


def fetch_ticket(db, class_id, ticket_id):
    row = db.scalar(select(ExitTicket).where(ExitTicket.id == ticket_id,
                                            ExitTicket.class_id == class_id).with_for_update())
    if not row:
        raise HTTPException(404, "Ticket unavailable")
    return row


@router.post("/classes/{class_id}/tickets/{ticket_id}/reply")
def reply(learner_id: str, class_id: int, ticket_id: int, body: Reply, db: Session = Depends(get_db)):
    require_role(get_learner(db, learner_id), "student")
    member_class(db, learner_id, class_id)
    row = fetch_ticket(db, class_id, ticket_id)
    if row.closed:
        raise HTTPException(409, "This ticket is closed")
    if any(not 0 <= k < len(q["options"]) for k, q in zip(body.answers, topics()[row.topic]["questions"])):
        raise HTTPException(422, "Invalid choice")
    db.add(TicketReply(ticket_id=ticket_id, learner_id=learner_id, **body.model_dump()))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Already answered. Refresh to see your result.") from None
    return {"ok": True}


@router.post("/classes/{class_id}/tickets/{ticket_id}/close")
def close(learner_id: str, class_id: int, ticket_id: int, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    fetch_ticket(db, class_id, ticket_id).closed = True
    db.commit()
    return {"closed": True}


def prompts(skill):
    info = engine.load_skills()["by_id"].get(skill)
    if not info:
        raise HTTPException(404, "Skill unavailable")
    hr = engine.load_hr()["by_id"]
    return [("Introduction", hr["hr_intro"]["q"], hr["hr_intro"]["key_points"]),
            (info["name"], info["mock"]["question"], info["mock"]["key_points"]),
            ("Self-awareness", hr["hr_weakness"]["q"], hr["hr_weakness"]["key_points"])]


def result(row):
    return {"id": row.id, "skill": row.skill, "score": row.score, "review": row.review, "at": timestamp(row.at)}


@router.get("/panel")
def setup(learner_id: str, db: Session = Depends(get_db)):
    me = candidate(db, learner_id)
    selected = state(db, me)["skills"]
    measured = [s for s in selected if s["gap"] is not None]
    if measured:
        weakest = max(measured, key=lambda s: s["gap"])
        chosen = weakest["id"]
        reason = f'Largest measured gap in your job skills · {weakest["gap"]} points'
    elif selected:
        chosen, reason = selected[0]["id"], "Start with the first skill from your job description."
    else:
        chosen, reason = "communication", "Choose a skill or add a job description for a recommendation."
    options = []
    for s in engine.load_skills()["skills"]:
        rows = db.scalars(select(PanelRound).where(PanelRound.learner_id == learner_id, PanelRound.skill == s["id"])
                          .order_by(PanelRound.id.desc()).limit(5)).all()
        options.append({"id": s["id"], "name": s["name"], "history": [result(r) for r in rows],
                        "questions": [{"label": label, "q": q} for label, q, _ in prompts(s["id"])]})
    return {"suggested": chosen, "reason": reason, "options": options}


class PanelAnswer(BaseModel):
    text: str = Field(max_length=4000)
    elapsed: int = Field(ge=0, le=86400)


class Finish(BaseModel):
    skill: str = Field(max_length=40)
    request_id: str = Field(min_length=8, max_length=80)
    answers: tuple[PanelAnswer, PanelAnswer, PanelAnswer]


@router.post("/panel")
def finish(learner_id: str, body: Finish, db: Session = Depends(get_db)):
    candidate(db, learner_id)
    lookup = select(PanelRound).where(PanelRound.learner_id == learner_id, PanelRound.request_id == body.request_id)
    prior = db.scalar(lookup)
    if prior:
        return result(prior)
    review = []
    for (label, question, rubric), answer in zip(prompts(body.skill), body.answers):
        scored = engine.score_explanation({"key_points": rubric}, answer.text)
        delivery = career.delivery(answer.text, None, behavioural=True)
        # No transcript, transcript quotations or speech recordings in panel history.
        review.append({"label": label, "q": question, "score": scored["score"], "elapsed": answer.elapsed,
                       "words": delivery["words"], "fillers": sum(x["count"] for x in delivery["fillers"]),
                       "tip": scored["reteach"], "gap": scored["weakest"],
                       "points": [{"point": p["point"], "status": p["status"]} for p in scored["points"]]})
    if not any(item["words"] for item in review):
        raise HTTPException(422, "Answer at least one question before finishing.")
    row = PanelRound(learner_id=learner_id, request_id=body.request_id, skill=body.skill,
                     score=round(sum(x["score"] for x in review)/3), review=review)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        row = db.scalar(lookup)
        if not row:
            raise
    return result(row)


@router.post("/panel/{round_id}/drill")
def drill(learner_id: str, round_id: int, db: Session = Depends(get_db)):
    me = candidate(db, learner_id)
    row = db.get(PanelRound, round_id)
    if not row or row.learner_id != learner_id:
        raise HTTPException(404, "Round unavailable")
    item = min(row.review, key=lambda r: r["score"])
    fallback = item["tip"] or "Give a second example with a measurable result, then explain what you learned."
    # Only the catalogue question and rubric guidance go to the optional model.
    tip = llm.chat("panel_drill", "Write one concrete 30-second rehearsal exercise in two sentences in "
                   + llm.LANG_NAMES.get(me.language, "English") + ". Use only the supplied question and guidance. "
                   "Avoid invented personal facts. Plain text only.", item["q"] + "\n" + fallback, 220,
                   learner_id=learner_id, db=db)
    db.commit()
    if validator.basic(tip, 900, me.language) is not None:
        return {"text": fallback, "source": "Practice rubric"}
    return {"text": tip, "source": llm.model_name()}
