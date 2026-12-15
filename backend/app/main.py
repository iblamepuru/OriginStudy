"""OriginStudy digital twin API. JSON only: every screen lives in the app frontend."""

import os
import time
import uuid
from contextlib import asynccontextmanager
from app.study_clock import today_ist
from datetime import date, timedelta

from fastapi.middleware.cors import CORSMiddleware
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import agent, edgesense, engine, intervention_evaluator, learner_twin, learning_simulator, llm, tracks
from app import validator as validator_mod
from app.db import Base, engine as db_engine, get_db
from app.models import (AgentAction, Attempt, ConceptState, DeviceState, InferenceLog, Learner, LLMCache, Mastery,
                        PlanItem, QuizSession, TwinEvent)

@asynccontextmanager
async def lifespan(_app):
    Base.metadata.create_all(db_engine)
    engine.study_pack()
    yield


app = FastAPI(title="OriginStudy digital twin", version="0.3.0", lifespan=lifespan)

from app import lab, routes_insights, routes_interview, routes_student, routes_teacher, syncq  # noqa: E402  (routers use the helpers above)

app.include_router(lab.router)
app.include_router(routes_student.router)
app.include_router(routes_teacher.router)
app.include_router(routes_interview.router)
app.include_router(routes_insights.router)
from app import rounds, recall, advisor, assistant
app.include_router(rounds.router)
app.include_router(recall.router)
app.include_router(advisor.router)
app.include_router(assistant.router)
from app import studio, schedule, placement
app.include_router(studio.router)
app.include_router(schedule.router)
app.include_router(placement.router)


# --------------------------------------------------------------------------- #
# Request rate limit (per client) for every write; model calls have their own limit in llm.py
# --------------------------------------------------------------------------- #
from starlette.requests import Request  # noqa: E402
from starlette.responses import JSONResponse  # noqa: E402

WRITE_LIMIT = llm.TokenBucket(int(__import__("os").environ.get("WRITE_RATE_PER_MIN", "240")))


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        client = request.client.host if request.client else "unknown"
        if not WRITE_LIMIT.allow(client):
            return JSONResponse({"detail": "Too many requests; slow down and retry shortly"}, status_code=429,
                                headers={"Retry-After": "5"})
    return await call_next(request)


def cors_origins():
    extras = os.getenv("CORS_ORIGINS", "").split(",")
    return ["https://appassets.androidplatform.net", *(x.strip() for x in extras if x.strip())]


app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Accept", "Content-Type"],
)


from app.common import (action_json, add_minutes, device, get_learner, get_mastery, learner_json, log_call,
                        mastery_map, pack, record_transitions, statuses)


# --------------------------------------------------------------------------- #
# Learners and pack
# --------------------------------------------------------------------------- #
class StudentProfile(BaseModel, extra="forbid"):
    # Planning targets can be changed independently of the installed learning pack.
    exam_target: str = Field(default="gate-ece", pattern="^(" + "|".join(tracks.BY_ID) + ")$")
    exam_time: str = Field(default="09:00", pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    goal: str = Field(default="", max_length=300)
    exam_source_url: str = Field(default="", max_length=300, pattern=r"^(https?://\S+)?$")


class TeacherProfile(BaseModel, extra="forbid"):
    subjects: list[str] = Field(default_factory=list, max_length=10)
    classes: list[str] = Field(default_factory=list, max_length=20)


class InterviewProfile(BaseModel, extra="forbid"):
    target_job: str = Field(default="", max_length=120)
    interview_date: date | None = None
    hours_per_day: float = Field(default=2, ge=0.5, le=12)


PROFILE_MODELS = {"student": StudentProfile, "teacher": TeacherProfile, "interview": InterviewProfile}


def clean_profile(role: str, raw: dict) -> dict:
    try:
        return PROFILE_MODELS[role](**(raw or {})).model_dump(mode="json")
    except Exception as e:                      # pydantic ValidationError or TypeError
        raise HTTPException(422, f"Invalid {role} profile: {e}")


class LearnerIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    role: str = Field(pattern="^(student|teacher|interview)$")
    language: str = Field(pattern="^(en|hi|ta|te|kn|ml|bn|mr|gu)$")
    track: str = "gate-ece"
    exam_date: date | None = None
    daily_minutes: int = Field(default=30, ge=10, le=300)
    profile: dict = Field(default_factory=dict)


@app.get("/health")
def health():
    return {"status": "ok", "cloud_model": llm.configured()}


@app.get("/api/ai/status")
def model_status():
    return llm.status()


@app.post("/api/learners")
def create_learner(body: LearnerIn, db: Session = Depends(get_db)):
    if body.role == "student" and not tracks.BY_ID.get(body.track, {}).get("installed"):
        raise HTTPException(422, "Use profile.exam_target for the study library. The adaptive assessment track is gate-ece.")
    learner = Learner(id=str(uuid.uuid4()), name=body.name.strip(), role=body.role, language=body.language,
                      track=body.track, exam_date=body.exam_date or today_ist() + timedelta(days=60),
                      daily_minutes=body.daily_minutes, profile=clean_profile(body.role, body.profile))
    db.add(learner)
    db.flush()                      # learner row must exist before its device_state (FK)
    device(db, learner.id)
    db.commit()
    return learner_json(learner)


@app.get("/api/learners/{learner_id}")
def read_learner(learner_id: str, db: Session = Depends(get_db)):
    return learner_json(get_learner(db, learner_id))


class LearnerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    language: str | None = Field(default=None, pattern="^(en|hi|ta|te|kn|ml|bn|mr|gu)$")
    exam_date: date | None = None
    daily_minutes: int | None = Field(default=None, ge=10, le=300)
    profile: dict | None = None


@app.patch("/api/learners/{learner_id}")
def update_learner(learner_id: str, body: LearnerUpdate, db: Session = Depends(get_db)):
    learner = get_learner(db, learner_id)
    for field in ("name", "language", "exam_date", "daily_minutes"):
        value = getattr(body, field)
        if value is not None:
            setattr(learner, field, value)
    if body.profile is not None:
        learner.profile = clean_profile(learner.role, {**(learner.profile or {}), **body.profile})
    db.commit()
    return learner_json(learner)


@app.delete("/api/learners/{learner_id}")
def delete_my_data(learner_id: str, db: Session = Depends(get_db)):
    """Delete-my-data: removes the profile and, through ON DELETE CASCADE, every row that belongs to it."""
    get_learner(db, learner_id)
    db.execute(LLMCache.__table__.delete().where(LLMCache.key.startswith(llm.cache_prefix(learner_id))))
    db.execute(Learner.__table__.delete().where(Learner.id == learner_id))
    db.commit()
    return {"deleted": True}


@app.get("/api/tracks")
def list_tracks():
    return {"tracks": [{k: t[k] for k in ("id", "name", "group", "installed")} for t in tracks.TRACKS]}


class GoalIn(BaseModel):
    # Planning targets can be changed independently of the installed learning pack.
    exam_target: str = Field(default="gate-ece", pattern="^(" + "|".join(tracks.BY_ID) + ")$")
    exam_time: str = Field(default="09:00", pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    goal: str = Field(min_length=2, max_length=300)


@app.post("/api/tracks/suggest")
def suggest_track(body: GoalIn):
    return tracks.suggest(body.goal)


@app.post("/api/learners/{learner_id}/demo-seed")
def demo_seed(learner_id: str, db: Session = Depends(get_db)):
    """Load the illustrative mastery table from the pitch (not real student data)."""
    get_learner(db, learner_id)
    before = statuses(db, learner_id)
    for cid, score in {"sine_waves": 95, "freq_amp": 85, "signals": 40, "sampling": 30, "nyquist": 20}.items():
        m = get_mastery(db, learner_id, cid)
        m.score = m.diagnostic_score = score
        m.explain_score = m.quiz_score = None
        m.mastered = score >= engine.MASTERY_THRESHOLD
    record_transitions(db, learner_id, before, "Demo profile loaded (illustrative values)")
    seed_demo_events(db, learner_id)
    seed_demo_activity(db, learner_id)
    learner_twin.save_snapshot(db, learner_id, pack(), "Demo profile loaded (illustrative values)")
    db.commit()
    return roadmap(learner_id, db)


DEMO_PATTERNS = {4: [True, True, True, True], 3: [True, True, False, True], 2: [False, True, False, True],
                 1: [False, False, True, False], 0: [False, False, False, False]}


def seed_demo_activity(db, learner_id):
    """Illustrative study history for the Exam Mentor heatmap and streak, and one missed session from
    yesterday so the daily check can show rescheduling. Tagged source="demo"."""
    from app.models import PlanItem, StudyLog
    db.query(StudyLog).filter(StudyLog.learner_id == learner_id, StudyLog.source == "demo").delete()
    today = today_ist()
    pattern = [35, 0, 25, 40, 20, 0, 30, 45, 22, 0, 0, 28, 33, 21, 26, 0, 38, 24, 30, 0, 27, 41, 23, 25, 29, 31, 20]
    # Longer illustrative history makes the activity grid useful in a demo.
    for i in range(28, 140):
        if (i * 17 + i // 7) % 13 < 8:
            db.add(StudyLog(learner_id=learner_id, day=today - timedelta(days=i), minutes=6 + i * 29 % 52,
                            source="demo", detail="illustrative"))
    db.add(StudyLog(learner_id=learner_id, day=today, minutes=15, source="demo", detail="illustrative"))
    for i, mins in enumerate(pattern):
        if mins:
            db.add(StudyLog(learner_id=learner_id, day=today - timedelta(days=len(pattern) - i), minutes=mins,
                            source="demo", detail="illustrative"))
    if not db.scalar(select(PlanItem).where(PlanItem.learner_id == learner_id, PlanItem.note == "Demo: missed yesterday")):
        db.add(PlanItem(learner_id=learner_id, concept="signals", day=today - timedelta(days=1), kind="revise",
                        minutes=20, note="Demo: missed yesterday"))


def seed_demo_events(db, learner_id):
    """Illustrative answer history matching the demo scores, spread over the last 9 days.
    Tagged source="demo" so the twin reports it as illustrative, never as real evidence."""
    db.query(TwinEvent).filter(TwinEvent.learner_id == learner_id, TwinEvent.source == "demo").delete()
    now = learner_twin.utcnow()
    for cid, score in {"sine_waves": 95, "freq_amp": 85, "signals": 40, "sampling": 30, "nyquist": 20}.items():
        for days_ago, correct in zip([9, 6, 3, 1], DEMO_PATTERNS[round(score / 100 * 4)]):
            learner_twin.record_event(db, learner_id, cid, "answer", "demo", correct=correct,
                                      at=now - timedelta(days=days_ago))


@app.get("/api/pack")
def read_pack():
    p = pack()
    return {"track": p["track"], "name": p["name"], "version": p["version"],
            "concepts": [engine.public_concept(c) for c in p["concepts"]]}


OPEN_INTERVENTIONS = {"change_method", "origin_trace_plan", "teacher_help", "recovery_plan"}


def concept_stages(db, learner_id: str, mm: dict) -> dict:
    """Per-concept state machine: locked -> diagnosed -> learning -> assessing -> mastered, or -> intervention.
    Derived from stored events, sessions and agent actions, so it is always consistent with them."""
    from app.models import TwinEvent
    events = db.scalars(select(TwinEvent).where(TwinEvent.learner_id == learner_id)).all()
    open_quiz = {q.concept for q in db.scalars(select(QuizSession).where(
        QuizSession.learner_id == learner_id, QuizSession.done.is_(False))).all()}
    interventions = {a.concept for a in db.scalars(select(AgentAction).where(
        AgentAction.learner_id == learner_id, AgentAction.tool.in_(OPEN_INTERVENTIONS),
        AgentAction.status.in_(["done", "pending_approval", "accepted", "teacher_notified"]))).all()}
    out = {}
    for c in pack()["concepts"]:
        cid, status = c["id"], engine.status_of(c, mm)
        kinds = {e.kind for e in events if e.concept == cid}
        if status == "locked":
            out[cid] = "locked"
        elif (mm.get(cid) or {}).get("mastered"):
            out[cid] = "mastered"
        elif cid in open_quiz:
            out[cid] = "assessing"
        elif cid in interventions:
            out[cid] = "intervention"
        elif kinds & {"lesson", "explain", "simulation", "quiz"}:
            out[cid] = "learning"
        elif cid in mm:
            out[cid] = "diagnosed"
        else:
            out[cid] = "new"
    return out


@app.get("/api/learners/{learner_id}/roadmap")
def roadmap(learner_id: str, db: Session = Depends(get_db)):
    learner = get_learner(db, learner_id)
    mm = mastery_map(db, learner_id)
    stages = concept_stages(db, learner_id, mm)
    nodes = [{"id": c["id"], "title": c["title"], "prerequisites": c["prerequisites"],
              "mastery": (mm.get(c["id"]) or {}).get("score"), "status": engine.status_of(c, mm),
              "stage": stages[c["id"]]}
             for c in pack()["concepts"]]
    from app import mentor
    from app.models import StudyLog
    mins = {d: int(v) for d, v in db.execute(select(StudyLog.day, func.sum(StudyLog.minutes)).where(
        StudyLog.learner_id == learner_id).group_by(StudyLog.day)).all()}
    quiz_days = {d for (d,) in db.execute(select(StudyLog.day).where(StudyLog.learner_id == learner_id,
                                                                     StudyLog.source == "quiz")).all()}
    streak_days = mentor.streak(mins, quiz_days, today_ist())["current"]     # same rule as Exam Mentor
    return {"learner": learner_json(learner), "nodes": nodes, "streak_days": streak_days}


# --------------------------------------------------------------------------- #
# Diagnostic
# --------------------------------------------------------------------------- #
def diagnostic_questions():
    out = []
    for c in pack()["concepts"]:
        easy = next(q for q in c["questions"] if q["difficulty"] == 1)
        medium = next(q for q in c["questions"] if q["difficulty"] == 2)
        out += [easy, medium]
    return out


@app.get("/api/learners/{learner_id}/diagnostic")
def diagnostic(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    return {"questions": [dict(engine.public_question(q), concept=engine.find_question(pack(), q["id"])[0]["title"])
                          for q in diagnostic_questions()]}


class DiagnosticIn(BaseModel):
    answers: dict[str, int]


@app.post("/api/learners/{learner_id}/diagnostic")
def submit_diagnostic(learner_id: str, body: DiagnosticIn, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    before = statuses(db, learner_id)
    per = {}
    for q in diagnostic_questions():
        concept, _ = engine.find_question(pack(), q["id"])
        ok = body.answers.get(q["id"]) == q["answer"]
        per.setdefault(concept["id"], []).append(ok)
        learner_twin.record_event(db, learner_id, concept["id"], "answer", "diagnostic", correct=ok,
                                  detail={"question": q["id"], "difficulty": q["difficulty"], "tag": q["tag"]})
    result = {}
    for cid, marks in per.items():
        score = {0: 15, 1: 50, 2: 90}[sum(marks)]
        m = get_mastery(db, learner_id, cid)
        m.score = m.diagnostic_score = score
        m.explain_score = m.quiz_score = None
        m.hard_correct = m.weakest_covered = False
        m.mastered = engine.is_mastered(score, False, False, diagnostic_only=True)
        db.add(Attempt(learner_id=learner_id, concept=cid, kind="diagnostic", score=score, detail={"marks": marks}))
        result[cid] = score
    record_transitions(db, learner_id, before, "Initial diagnostic assessment")
    learner_twin.save_snapshot(db, learner_id, pack(), "Initial diagnostic assessment")
    db.commit()
    return {"mastery": result, "roadmap": roadmap(learner_id, db)}


# --------------------------------------------------------------------------- #
# Origin Trace and lessons
# --------------------------------------------------------------------------- #
@app.get("/api/learners/{learner_id}/trace/{concept_id}")
def trace(learner_id: str, concept_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    started = time.perf_counter()
    try:
        result = engine.origin_trace(pack(), concept_id, mastery_map(db, learner_id))
    except KeyError:
        raise HTTPException(404, "Unknown concept")
    result["route"] = log_call(db, learner_id, "origin_trace", started)
    db.commit()
    return result


@app.get("/api/learners/{learner_id}/lesson/{concept_id}")
def lesson(learner_id: str, concept_id: str, method: str | None = None, db: Session = Depends(get_db)):
    learner = get_learner(db, learner_id)
    concept = pack()["by_id"].get(concept_id)
    if not concept:
        raise HTTPException(404, "Unknown concept")
    started = time.perf_counter()
    base = concept["methods"].get(method) if method else concept["lesson"]
    if base is None:
        raise HTTPException(400, "Unknown method")
    text, source, validator = base, "OriginPack (reviewed)", "pass"
    if not method and learner.language in concept.get("briefs", {}):
        text, source = concept["briefs"][learner.language], "OriginPack · local language summary"
    d = device(db, learner_id)
    backend, _ = edgesense.route("lesson", d)
    if d.online and llm.configured():
        rewritten = llm.rewrite_lesson(base, concept["title"], method or "plain explanation", learner.language,
                                       max_tokens=edgesense.output_cap("lesson", d) or 350, learner_id=learner_id, db=db)
        why = validator_mod.lesson(rewritten, concept, learner.language)
        if why is None:
            text, source = rewritten, "Model rewrite, validated"
            validator_mod.log(db, "lesson", "pass", learner_id=learner_id)
        else:
            validator = "fell_back"
            validator_mod.log(db, "lesson", "fell_back", why, learner_id=learner_id)
    route_info = log_call(db, learner_id, "lesson", started, validator)
    current = db.get(Mastery, (learner_id, concept_id))
    learner_twin.record_event(db, learner_id, concept_id, "lesson", "lesson", method=method or "lesson",
                              score_before=current.score if current else 0)
    add_minutes(db, learner_id, 5, "lesson", concept["title"])
    db.commit()
    return {"concept": engine.public_concept(concept), "method": method, "text": text, "source": source,
            "methods": list(concept["methods"]), "route": route_info}


# --------------------------------------------------------------------------- #
# Explain It Back
# --------------------------------------------------------------------------- #
class ExplainIn(BaseModel):
    request_id: str = Field(min_length=8, max_length=64)
    concept: str
    transcript: str = Field(min_length=1, max_length=2000)


@app.post("/api/learners/{learner_id}/explain")
def explain(learner_id: str, body: ExplainIn, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    concept = pack()["by_id"].get(body.concept)
    if not concept:
        raise HTTPException(404, "Unknown concept")
    previous = db.scalar(select(Attempt).where(Attempt.learner_id == learner_id, Attempt.request_id == body.request_id))
    if previous:
        if previous.detail.get("transcript") != body.transcript:
            raise HTTPException(409, "This request ID was already used for a different answer")
        return previous.detail["response"]

    started = time.perf_counter()
    result = engine.score_explanation(concept, body.transcript)
    routes = [log_call(db, learner_id, "explain_grading", started), log_call(db, learner_id, "rubric_scoring", started)]
    before = statuses(db, learner_id)
    m = get_mastery(db, learner_id, body.concept)
    m.explain_score = result["score"]
    m.weakest_covered = result["weakest_covered"]
    m.score = engine.combine_mastery(m.diagnostic_score, m.explain_score, m.quiz_score)
    was = m.mastered
    m.mastered = engine.is_mastered(m.score, m.hard_correct, m.weakest_covered, diagnostic_only=False) or (
        was and m.score >= engine.MASTERY_THRESHOLD)
    attempt = Attempt(learner_id=learner_id, request_id=body.request_id, concept=body.concept, kind="explain",
                      score=result["score"], detail={"transcript": body.transcript})
    db.add(attempt)
    db.flush()
    learner_twin.record_event(db, learner_id, body.concept, "explain", "explain", score=result["score"],
                              detail={"misconceptions": result["misconceptions"], "weakest": result["weakest"]})
    learner_twin.resolve_predictions(db, learner_id, body.concept, m.score)
    unlocked = record_transitions(db, learner_id, before, f"Explain-back scored {result['score']}")
    actions = agent.on_explain(db, learner_id, pack(), body.concept, result, mastery_map(db, learner_id))
    if m.mastered and not was:
        actions += agent.on_mastered(db, learner_id, pack(), body.concept, unlocked)
    response = {"result": result, "mastery": m.score, "mastered": m.mastered, "unlocked": unlocked,
                "agent_actions": [action_json(a) for a in actions], "routes": routes}
    attempt.detail = {"transcript": body.transcript, "response": response}
    learner_twin.save_snapshot(db, learner_id, pack(), f"Explain-back on {concept['title']} scored {result['score']}")
    add_minutes(db, learner_id, 5, "explain", concept["title"])
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Duplicate request")
    return response


# --------------------------------------------------------------------------- #
# Adaptive assessment
# --------------------------------------------------------------------------- #
@app.post("/api/learners/{learner_id}/quiz/{concept_id}")
def start_quiz(learner_id: str, concept_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    concept = pack()["by_id"].get(concept_id)
    if not concept:
        raise HTTPException(404, "Unknown concept")
    q = engine.pick_question(concept, 2, set(), None)
    session = QuizSession(learner_id=learner_id, concept=concept_id, level=2, current=q["id"], answers=[])
    db.add(session)
    db.commit()
    return {"session_id": session.id, "question": engine.public_question(q), "level": 2,
            "total": engine.QUIZ_LENGTH, "number": 1}


class AnswerIn(BaseModel):
    session_id: int
    question_id: str
    choice: int = Field(ge=0, le=3)


@app.post("/api/learners/{learner_id}/quiz-answer")
def answer_quiz(learner_id: str, body: AnswerIn, db: Session = Depends(get_db)):
    s = db.get(QuizSession, body.session_id)
    if not s or s.learner_id != learner_id or s.done:
        raise HTTPException(404, "No open quiz")
    if body.question_id != s.current:
        raise HTTPException(409, "That is not the current question")
    concept = pack()["by_id"][s.concept]
    _, q = engine.find_question(pack(), body.question_id)
    correct = body.choice == q["answer"]
    answers = list(s.answers) + [{"id": q["id"], "difficulty": q["difficulty"], "correct": correct, "tag": q["tag"]}]
    s.answers = answers
    learner_twin.record_event(db, learner_id, s.concept, "answer", "quiz", correct=correct,
                              detail={"question": q["id"], "difficulty": q["difficulty"], "tag": q["tag"]})
    s.level, s.streak = engine.next_level(s.level, s.streak, correct)
    s.target_tag = None if correct else q["tag"]
    feedback = {"correct": correct, "answer": q["answer"], "why": q["why"],
                "misconception_tag": None if correct else q["tag"]}
    asked = {a["id"] for a in answers}
    nxt = engine.pick_question(concept, s.level, asked, s.target_tag) if len(answers) < engine.QUIZ_LENGTH else None
    if nxt:
        s.current = nxt["id"]
        db.commit()
        return {"feedback": feedback, "done": False, "level": s.level, "number": len(answers) + 1,
                "total": min(engine.QUIZ_LENGTH, len(concept["questions"])), "question": engine.public_question(nxt)}

    s.done, s.current = True, None
    score = engine.quiz_score(answers)
    hard_correct = any(a["correct"] and a["difficulty"] == 3 for a in answers)
    before = statuses(db, learner_id)
    m = get_mastery(db, learner_id, s.concept)
    m.quiz_score, m.hard_correct = score, m.hard_correct or hard_correct
    m.score = engine.combine_mastery(m.diagnostic_score, m.explain_score, m.quiz_score)
    was = m.mastered
    m.mastered = engine.is_mastered(m.score, m.hard_correct, m.weakest_covered, diagnostic_only=False) or (
        was and m.score >= engine.MASTERY_THRESHOLD)
    db.add(Attempt(learner_id=learner_id, concept=s.concept, kind="quiz", score=score, detail={"answers": answers}))
    learner_twin.record_event(db, learner_id, s.concept, "quiz", "quiz", score=score)
    learner_twin.resolve_predictions(db, learner_id, s.concept, m.score)
    unlocked = record_transitions(db, learner_id, before, f"Adaptive assessment scored {score}")
    actions = agent.on_mastered(db, learner_id, pack(), s.concept, unlocked) if m.mastered and not was else []
    needs = []
    if not m.mastered:
        if m.score < engine.MASTERY_THRESHOLD:
            needs.append(f"mastery {m.score} (needs 80)")
        if not m.hard_correct:
            needs.append("one hard question right")
        if not m.weakest_covered:
            needs.append("an explain-back covering every key point")
    learner_twin.save_snapshot(db, learner_id, pack(), f"Adaptive quiz on {concept['title']} scored {score}")
    add_minutes(db, learner_id, 8, "quiz", concept["title"])
    db.commit()
    return {"feedback": feedback, "done": True, "quiz_score": score, "hard_correct": hard_correct,
            "mastery": m.score, "mastered": m.mastered, "still_needed": needs, "unlocked": unlocked,
            "agent_actions": [action_json(a) for a in actions]}


# --------------------------------------------------------------------------- #
# Agent, plan, device, inference log
# --------------------------------------------------------------------------- #
@app.get("/api/learners/{learner_id}/agent")
def agent_log(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    rows = db.scalars(select(AgentAction).where(AgentAction.learner_id == learner_id)
                      .order_by(AgentAction.id.desc()).limit(60)).all()
    states = db.scalars(select(ConceptState).where(ConceptState.learner_id == learner_id)
                        .order_by(ConceptState.id.desc()).limit(30)).all()
    return {"actions": [action_json(a) for a in rows],
            "transitions": [{"concept": c.concept, "state": c.state, "mastery": c.mastery, "reason": c.reason,
                             "at": c.at.isoformat()} for c in states]}


class DecisionIn(BaseModel):
    accept: bool


@app.post("/api/learners/{learner_id}/agent/{action_id}")
def decide(learner_id: str, action_id: int, body: DecisionIn, db: Session = Depends(get_db)):
    action = db.get(AgentAction, action_id)
    if not action or action.learner_id != learner_id:
        raise HTTPException(404, "Action not found")
    status = agent.apply_decision(db, learner_id, pack(), action, body.accept)
    db.commit()
    return {"status": status}


@app.get("/api/learners/{learner_id}/plan")
def plan(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    items = db.scalars(select(PlanItem).where(PlanItem.learner_id == learner_id).order_by(PlanItem.day, PlanItem.id)).all()
    return {"items": [{"id": i.id, "concept": i.concept, "title": pack()["by_id"][i.concept]["title"],
                       "day": i.day.isoformat(), "kind": i.kind, "minutes": i.minutes, "note": i.note, "done": i.done}
                      for i in items]}


class DeviceIn(BaseModel):
    battery: int = Field(ge=1, le=100)
    charging: bool
    thermal: str = Field(pattern="^(none|light|moderate|severe)$")
    online: bool
    npu_verified: bool
    free_mem_mb: int = Field(ge=256, le=16000)


@app.get("/api/learners/{learner_id}/device")
def read_device(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    d = device(db, learner_id)
    db.commit()
    return device_json(d)


@app.put("/api/learners/{learner_id}/device")
def write_device(learner_id: str, body: DeviceIn, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    d = device(db, learner_id)
    was_online = d.online
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    flushed = syncq.process(db, learner_id) if d.online and not was_online else []
    db.commit()
    return {**device_json(d), "synced": flushed}


def device_json(d: DeviceState) -> dict:
    return {"battery": d.battery, "charging": d.charging, "thermal": d.thermal, "online": d.online,
            "npu_verified": d.npu_verified, "free_mem_mb": d.free_mem_mb, "npu": edgesense.npu_status(d),
            "routing": edgesense.routing_table(d), "simulated": True}


MODEL_FOR = {"npu": "Gemma 4 E2B (NPU build)", "gpu": "Gemma 4 E2B (GPU build)", "cpu": "Kotlin rules / small CPU model",
             "cloud": "Gemma 4 E4B (cloud API)", "queued": "none (queued)", "cached": "saved pack content"}
IDLE_UNLOAD_S = 120


@app.get("/api/learners/{learner_id}/hardware")
def hardware_dashboard(learner_id: str, db: Session = Depends(get_db)):
    """Hardware dashboard data. Reads only the inference log, validation log, sync queue and device state."""
    from app.models import ValidationLog
    get_learner(db, learner_id)
    d = device(db, learner_id)
    logs = db.scalars(select(InferenceLog).where(InferenceLog.learner_id == learner_id).order_by(InferenceLog.id)).all()
    gen = [l for l in logs if l.backend in ("npu", "gpu", "cloud")]
    last = logs[-1] if logs else None
    local = sum(l.backend in ("npu", "gpu", "cpu") for l in logs)
    cloud = sum(l.backend == "cloud" for l in logs)
    by_backend: dict = {}
    for l in logs:
        by_backend.setdefault(l.backend, []).append(l.latency_ms)
    last_local_model = next((l for l in reversed(logs) if l.backend in ("npu", "gpu")), None)
    idle = (learner_twin.utcnow() - learner_twin._utc(last_local_model.at)).total_seconds() if last_local_model else None
    vals = db.scalars(select(ValidationLog).where(ValidationLog.learner_id == learner_id)).all()
    counts: dict = {}
    for v in vals:
        counts[v.result] = counts.get(v.result, 0) + 1
    db.commit()
    return {
        "simulated": True,
        "current_backend": last.backend if last else None,
        "active_model": MODEL_FOR.get(last.backend) if last else None,
        "internet": d.online, "battery": d.battery, "charging": d.charging, "thermal": d.thermal,
        "app_memory_mb": "not available in the twin", "free_memory_mb": d.free_mem_mb,
        "tokens_per_second": "not available in the twin (measured on the phone)",
        "latency_ms": {"last": last.latency_ms if last else None,
                       "average": round(sum(l.latency_ms for l in logs) / len(logs), 1) if logs else None,
                       "note": "Server time of the twin's own code, not phone inference"},
        "counts": {"local": local, "cloud": cloud, "queued": sum(l.backend == "queued" for l in logs), "total": len(logs)},
        "history": [{"backend": b, "latencies": v[-20:]} for b, v in by_backend.items()],
        "npu": edgesense.npu_status(d),
        "model_manager": {"model": MODEL_FOR["npu" if d.npu_verified else "gpu"],
                          "state": "loaded" if idle is not None and idle < IDLE_UNLOAD_S else "unloaded",
                          "idle_seconds": round(idle) if idle is not None else None,
                          "rule": f"Loaded on demand for a study session, unloaded after {IDLE_UNLOAD_S // 60} minutes idle"},
        "validator": {"total": len(vals), **counts,
                      "pass_rate": round(100 * counts.get("pass", 0) / len(vals)) if vals else None},
        "sync_queue": syncq.queue_json(db, learner_id),
        "output_caps": {t: edgesense.output_cap(t, d) for t in edgesense.BASE_CAP},
        "generation_calls": len(gen),
    }


@app.get("/api/learners/{learner_id}/inference")
def inference(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    rows = db.scalars(select(InferenceLog).where(InferenceLog.learner_id == learner_id)
                      .order_by(InferenceLog.id.desc()).limit(50)).all()
    counts = {}
    for r in db.scalars(select(InferenceLog).where(InferenceLog.learner_id == learner_id)).all():
        counts[r.backend] = counts.get(r.backend, 0) + 1
    return {"counts": counts,
            "recent": [{"task": r.task, "backend": r.backend, "reason": r.reason, "latency_ms": r.latency_ms,
                        "validator": r.validator, "simulated": r.simulated, "at": r.at.isoformat()} for r in rows]}


# --------------------------------------------------------------------------- #
# OriginTwin: learner digital twin
# --------------------------------------------------------------------------- #
@app.get("/api/learners/{learner_id}/twin")
def read_twin(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    return learner_twin.build(db, learner_id, pack())


@app.get("/api/learners/{learner_id}/twin/timeline")
def twin_timeline(learner_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    return learner_twin.timeline(db, learner_id, pack())


def _evaluate(db, learner_id, concept_id):
    if concept_id not in pack()["by_id"]:
        raise HTTPException(404, "Unknown concept")
    mm = mastery_map(db, learner_id)
    gap = engine.origin_trace(pack(), concept_id, mm)["first_gap"]
    return intervention_evaluator.evaluate(pack(), concept_id, (mm.get(concept_id) or {}).get("score") or 0, gap,
                                           learner_twin.load_events(db, learner_id))


@app.get("/api/learners/{learner_id}/twin/interventions/{concept_id}")
def twin_interventions(learner_id: str, concept_id: str, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    started = time.perf_counter()
    result = _evaluate(db, learner_id, concept_id)
    result["route"] = log_call(db, learner_id, "agent_rules", started)
    db.commit()
    return result


class ChooseIn(BaseModel):
    strategy: str = Field(pattern="^(direct|prerequisite|simulation|voice|combined)$")


@app.post("/api/learners/{learner_id}/twin/interventions/{concept_id}")
def choose_intervention(learner_id: str, concept_id: str, body: ChooseIn, db: Session = Depends(get_db)):
    """The student picks a strategy: store the prediction now, compare it with the next assessment later."""
    get_learner(db, learner_id)
    result = _evaluate(db, learner_id, concept_id)
    row = next((r for r in result["strategies"] if r["id"] == body.strategy), None)
    if not row:
        raise HTTPException(400, "That strategy does not apply to this concept")
    pred = learner_twin.create_prediction(db, learner_id, concept_id, row, result["current_score"])
    target = result["first_gap"] if row["includes_prerequisites"] and result["first_gap"] else concept_id
    agent._add_plan(db, learner_id, target, "learn", row["minutes"], f"{row['label']} (chosen in OriginTwin)")
    db.commit()
    return learner_twin.prediction_json(pred, pack())


class SimulateIn(BaseModel):
    scenario: str = Field(pattern="^(daily_minutes|skip|days_left|missed_sessions|order)$")
    minutes: int | None = Field(default=None, ge=5, le=600)
    concept: str | None = None
    days: int | None = Field(default=None, ge=1, le=730)
    missed: int | None = Field(default=None, ge=1, le=60)


@app.post("/api/learners/{learner_id}/twin/simulate")
def twin_simulate(learner_id: str, body: SimulateIn, db: Session = Depends(get_db)):
    learner = get_learner(db, learner_id)
    twin = learner_twin.build(db, learner_id, pack())
    args = (pack(), learner_twin.simulator_states(twin), today_ist(), learner.exam_date, learner.daily_minutes)
    try:
        if body.scenario == "daily_minutes":
            return learning_simulator.what_if_daily_minutes(*args, body.minutes or learner.daily_minutes)
        if body.scenario == "skip":
            if not body.concept:
                raise HTTPException(422, "Choose a concept to skip")
            return learning_simulator.what_if_skip(*args, body.concept)
        if body.scenario == "days_left":
            return learning_simulator.what_if_days_left(*args, body.days or twin["learner"]["days_left"] or 30)
        if body.scenario == "missed_sessions":
            return learning_simulator.what_if_missed(*args, body.missed or 2)
        return learning_simulator.what_if_order(*args)
    except KeyError:
        raise HTTPException(404, "Unknown concept")


class TwinSettingsIn(BaseModel):
    daily_minutes: int = Field(ge=10, le=300)


@app.put("/api/learners/{learner_id}/twin/settings")
def twin_settings(learner_id: str, body: TwinSettingsIn, db: Session = Depends(get_db)):
    learner = get_learner(db, learner_id)
    learner.daily_minutes = body.daily_minutes
    db.commit()
    return learner_json(learner)


class ActivityIn(BaseModel):
    concept: str
    kind: str = Field(pattern="^simulation$")


@app.post("/api/learners/{learner_id}/twin/activity")
def twin_activity(learner_id: str, body: ActivityIn, db: Session = Depends(get_db)):
    get_learner(db, learner_id)
    if body.concept not in pack()["by_id"]:
        raise HTTPException(404, "Unknown concept")
    current = db.get(Mastery, (learner_id, body.concept))
    learner_twin.record_event(db, learner_id, body.concept, body.kind, body.kind, method=body.kind,
                              score_before=current.score if current else 0)
    db.commit()
    return {"recorded": True}
