"""Tables. They mirror the Room tables planned for the Android app."""

from datetime import date, datetime, timezone

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def now():
    return datetime.now(timezone.utc)


class Learner(Base):
    __tablename__ = "learners"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    role: Mapped[str] = mapped_column(String(16))          # student | teacher | interview
    language: Mapped[str] = mapped_column(String(8))
    track: Mapped[str] = mapped_column(String(40))
    exam_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    daily_minutes: Mapped[int] = mapped_column(Integer, default=30)     # study time the learner plans per day
    profile: Mapped[dict] = mapped_column(JSON, default=dict)            # role-specific settings (see main.ProfileIn)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Mastery(Base):
    __tablename__ = "mastery"
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), primary_key=True)
    concept: Mapped[str] = mapped_column(String(40), primary_key=True)
    score: Mapped[int] = mapped_column(Integer, default=0)
    diagnostic_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    explain_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quiz_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    hard_correct: Mapped[bool] = mapped_column(Boolean, default=False)
    weakest_covered: Mapped[bool] = mapped_column(Boolean, default=False)
    mastered: Mapped[bool] = mapped_column(Boolean, default=False)


class ConceptState(Base):
    __tablename__ = "concept_states"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str] = mapped_column(String(40))
    state: Mapped[str] = mapped_column(String(20))
    mastery: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(Text)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Attempt(Base):
    __tablename__ = "attempts"
    __table_args__ = (UniqueConstraint("learner_id", "request_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    concept: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(16))           # explain | quiz | diagnostic
    score: Mapped[int] = mapped_column(Integer)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class QuizSession(Base):
    __tablename__ = "quiz_sessions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str] = mapped_column(String(40))
    level: Mapped[int] = mapped_column(Integer, default=2)
    streak: Mapped[int] = mapped_column(Integer, default=0)
    target_tag: Mapped[str | None] = mapped_column(String(40), nullable=True)
    current: Mapped[str | None] = mapped_column(String(20), nullable=True)
    answers: Mapped[list] = mapped_column(JSON, default=list)
    done: Mapped[bool] = mapped_column(Boolean, default=False)


class AgentAction(Base):
    __tablename__ = "agent_actions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str | None] = mapped_column(String(40), nullable=True)
    tool: Mapped[str] = mapped_column(String(40))
    reason: Mapped[str] = mapped_column(Text)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="done")
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PlanItem(Base):
    __tablename__ = "plan_items"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str] = mapped_column(String(40))
    day: Mapped[date] = mapped_column(Date)
    kind: Mapped[str] = mapped_column(String(16))
    minutes: Mapped[int] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(Text, default="")
    done: Mapped[bool] = mapped_column(Boolean, default=False)


class DeviceState(Base):
    """The simulated phone state that drives the EdgeSense twin."""
    __tablename__ = "device_state"
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), primary_key=True)
    battery: Mapped[int] = mapped_column(Integer, default=82)
    charging: Mapped[bool] = mapped_column(Boolean, default=False)
    thermal: Mapped[str] = mapped_column(String(12), default="none")   # none | light | moderate | severe
    online: Mapped[bool] = mapped_column(Boolean, default=True)
    npu_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    free_mem_mb: Mapped[int] = mapped_column(Integer, default=6000)


class InferenceLog(Base):
    __tablename__ = "inference_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    task: Mapped[str] = mapped_column(String(32))
    backend: Mapped[str] = mapped_column(String(12))
    reason: Mapped[str] = mapped_column(Text)
    simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    latency_ms: Mapped[int] = mapped_column(Integer)
    validator: Mapped[str] = mapped_column(String(16), default="pass")
    output_cap: Mapped[int | None] = mapped_column(Integer, nullable=True)   # max output tokens EdgeSense allowed
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


# --------------------------------------------------------------------------- #
# OriginTwin: the learner digital twin
# --------------------------------------------------------------------------- #
class TwinEvent(Base):
    """One learning event. The twin is rebuilt by replaying these, so it is always explainable."""
    __tablename__ = "twin_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(16))        # answer | explain | quiz | lesson | simulation
    source: Mapped[str] = mapped_column(String(16))      # diagnostic | quiz | explain | lesson | simulation | demo
    correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    score_before: Mapped[int | None] = mapped_column(Integer, nullable=True)
    method: Mapped[str | None] = mapped_column(String(24), nullable=True)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class TwinSnapshot(Base):
    """Versioned twin state: a new version is stored only when the state actually changes."""
    __tablename__ = "twin_snapshots"
    __table_args__ = (UniqueConstraint("learner_id", "version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(Text)
    state: Mapped[dict] = mapped_column(JSON)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class TwinPrediction(Base):
    """A prediction made when a strategy was chosen, later compared with the observed result."""
    __tablename__ = "twin_predictions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    learner_id: Mapped[str] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), index=True)
    concept: Mapped[str] = mapped_column(String(40))
    strategy: Mapped[str] = mapped_column(String(20))
    baseline: Mapped[int] = mapped_column(Integer)
    predicted: Mapped[int] = mapped_column(Integer)
    basis: Mapped[str] = mapped_column(String(60))
    observed: Mapped[int | None] = mapped_column(Integer, nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


# --------------------------------------------------------------------------- #
# Shared helpers for the feature tables below
# --------------------------------------------------------------------------- #
def _learner_fk(**kw):
    return mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), **kw)


def _id():
    return mapped_column(Integer, primary_key=True, autoincrement=True)


def _at():
    return mapped_column(DateTime(timezone=True), default=now)


# --------------------------------------------------------------------------- #
# Exam Mentor, notifications, flashcards
# --------------------------------------------------------------------------- #
class StudyLog(Base):
    """Minutes studied per day and source; drives streaks, the heatmap and teacher dashboards."""
    __tablename__ = "study_log"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    minutes: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(24))      # lesson | explain | quiz | flashcards | snap | tutor | lecture | external | demo
    detail: Mapped[str] = mapped_column(String(60), default="")
    at: Mapped[datetime] = _at()


class Notification(Base):
    """In-app notification inbox (the twin's stand-in for Android local notifications)."""
    __tablename__ = "notifications"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    kind: Mapped[str] = mapped_column(String(24))
    text: Mapped[str] = mapped_column(Text)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = _at()


class Flashcard(Base):
    """SM-2 scheduling state per card."""
    __tablename__ = "flashcards"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    card_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    concept: Mapped[str] = mapped_column(String(40))
    ef: Mapped[float] = mapped_column(Float, default=2.5)
    interval: Mapped[int] = mapped_column(Integer, default=0)
    reps: Mapped[int] = mapped_column(Integer, default=0)
    due: Mapped[date] = mapped_column(Date)
    last_grade: Mapped[int | None] = mapped_column(Integer, nullable=True)


# --------------------------------------------------------------------------- #
# Snap & Learn, tutor, lecture companion
# --------------------------------------------------------------------------- #
class SnapAttempt(Base):
    __tablename__ = "snap_attempts"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    problem_id: Mapped[str] = mapped_column(String(40))
    tries: Mapped[int] = mapped_column(Integer, default=0)
    solved: Mapped[bool] = mapped_column(Boolean, default=False)
    revealed: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = _at()


class TutorMessage(Base):
    __tablename__ = "tutor_messages"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    role: Mapped[str] = mapped_column(String(10))        # student | tutor
    text: Mapped[str] = mapped_column(Text)
    concept: Mapped[str | None] = mapped_column(String(40), nullable=True)
    sources: Mapped[list] = mapped_column(JSON, default=list)
    at: Mapped[datetime] = _at()


class LectureNote(Base):
    """Notes from a lecture transcript. Audio is never stored."""
    __tablename__ = "lecture_notes"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    title: Mapped[str] = mapped_column(String(120))
    notes: Mapped[dict] = mapped_column(JSON)
    at: Mapped[datetime] = _at()


# --------------------------------------------------------------------------- #
# Reminders (local + WhatsApp), offline sync queue, validation, LLM cache
# --------------------------------------------------------------------------- #
class ReminderSettings(Base):
    __tablename__ = "reminder_settings"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    whatsapp_opt_in: Mapped[bool] = mapped_column(Boolean, default=False)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_minor: Mapped[bool] = mapped_column(Boolean, default=False)
    guardian_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    quiet_start: Mapped[int] = mapped_column(Integer, default=22)     # hour, local time
    quiet_end: Mapped[int] = mapped_column(Integer, default=7)
    stopped: Mapped[bool] = mapped_column(Boolean, default=False)
    last_whatsapp: Mapped[date | None] = mapped_column(Date, nullable=True)


class OutboxMessage(Base):
    """WhatsApp messages the cloud backend would send. Never sent from the twin (no Business API credentials)."""
    __tablename__ = "outbox"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    channel: Mapped[str] = mapped_column(String(12))       # whatsapp
    template: Mapped[str] = mapped_column(String(40))
    text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(24))        # simulated_sent | scheduled_quiet_hours | queued_offline | blocked
    send_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    at: Mapped[datetime] = _at()


class SyncTask(Base):
    """Offline queue: cloud-only work waits here until the phone is online."""
    __tablename__ = "sync_queue"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    task: Mapped[str] = mapped_column(String(32))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(12), default="queued")   # queued | done | failed
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = _at()
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ValidationLog(Base):
    __tablename__ = "validation_log"
    id: Mapped[int] = _id()
    learner_id: Mapped[str | None] = mapped_column(ForeignKey("learners.id", ondelete="CASCADE"), nullable=True, index=True)
    task: Mapped[str] = mapped_column(String(32))
    result: Mapped[str] = mapped_column(String(12))        # pass | fixed | fell_back | blocked
    reason: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[datetime] = _at()


class LLMCache(Base):
    __tablename__ = "llm_cache"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    task: Mapped[str] = mapped_column(String(32))
    response: Mapped[str] = mapped_column(Text)
    at: Mapped[datetime] = _at()


# --------------------------------------------------------------------------- #
# Teacher tools
# --------------------------------------------------------------------------- #
class TeachingCard(Base):
    __tablename__ = "teaching_cards"
    id: Mapped[int] = _id()
    teacher_id: Mapped[str] = _learner_fk(index=True)
    concept: Mapped[str] = mapped_column(String(40))
    card: Mapped[dict] = mapped_column(JSON)
    source: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(12), default="draft")   # draft | approved
    at: Mapped[datetime] = _at()


class ClassRoom(Base):
    __tablename__ = "classes"
    id: Mapped[int] = _id()
    teacher_id: Mapped[str] = _learner_fk(index=True)
    name: Mapped[str] = mapped_column(String(80))
    subject: Mapped[str] = mapped_column(String(80), default="")
    join_code: Mapped[str] = mapped_column(String(8), unique=True)
    at: Mapped[datetime] = _at()


class ClassMember(Base):
    __tablename__ = "class_members"
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), primary_key=True)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    at: Mapped[datetime] = _at()


class ClassPost(Base):
    __tablename__ = "class_posts"
    id: Mapped[int] = _id()
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(12))          # note | assignment | test | card
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text, default="")
    concept: Mapped[str | None] = mapped_column(String(40), nullable=True)
    due: Mapped[date | None] = mapped_column(Date, nullable=True)
    question_ids: Mapped[list] = mapped_column(JSON, default=list)
    at: Mapped[datetime] = _at()


class TestSubmission(Base):
    __tablename__ = "test_submissions"
    __table_args__ = (UniqueConstraint("post_id", "learner_id"),)
    id: Mapped[int] = _id()
    post_id: Mapped[int] = mapped_column(ForeignKey("class_posts.id", ondelete="CASCADE"), index=True)
    learner_id: Mapped[str] = _learner_fk()
    answers: Mapped[dict] = mapped_column(JSON)
    score: Mapped[int] = mapped_column(Integer)
    at: Mapped[datetime] = _at()


class AttendanceSession(Base):
    __tablename__ = "attendance_sessions"
    id: Mapped[int] = _id()
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    secret: Mapped[str] = mapped_column(String(64))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    at: Mapped[datetime] = _at()


class AttendanceRecord(Base):
    __tablename__ = "attendance"
    session_id: Mapped[int] = mapped_column(ForeignKey("attendance_sessions.id", ondelete="CASCADE"), primary_key=True)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    at: Mapped[datetime] = _at()


class AnswerSheet(Base):
    __tablename__ = "answer_sheets"
    id: Mapped[int] = _id()
    teacher_id: Mapped[str] = _learner_fk(index=True)
    student_name: Mapped[str] = mapped_column(String(80))
    concept: Mapped[str] = mapped_column(String(40))
    max_marks: Mapped[int] = mapped_column(Integer)
    answer_text: Mapped[str] = mapped_column(Text)
    suggested: Mapped[int | None] = mapped_column(Integer, nullable=True)
    final: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(12))        # queued | suggested | approved
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = _at()


class LiveRoom(Base):
    """Pocket Classroom room. On Android this runs over Nearby Connections; the twin relays through its server."""
    __tablename__ = "live_rooms"
    id: Mapped[int] = _id()
    teacher_id: Mapped[str] = _learner_fk(index=True)
    code: Mapped[str] = mapped_column(String(6), unique=True)
    title: Mapped[str] = mapped_column(String(120))
    question_ids: Mapped[list] = mapped_column(JSON)
    note: Mapped[str] = mapped_column(Text, default="")
    open: Mapped[bool] = mapped_column(Boolean, default=True)
    at: Mapped[datetime] = _at()


class LiveAnswer(Base):
    __tablename__ = "live_answers"
    room_id: Mapped[int] = mapped_column(ForeignKey("live_rooms.id", ondelete="CASCADE"), primary_key=True)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    question_id: Mapped[str] = mapped_column(String(20), primary_key=True)
    choice: Mapped[int] = mapped_column(Integer)
    correct: Mapped[bool] = mapped_column(Boolean)
    at: Mapped[datetime] = _at()


# --------------------------------------------------------------------------- #
# Interview coach
# --------------------------------------------------------------------------- #
class InterviewSkill(Base):
    __tablename__ = "interview_skills"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    skill: Mapped[str] = mapped_column(String(40), primary_key=True)
    quiz_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mock_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    at: Mapped[datetime] = _at()


class MockAttempt(Base):
    __tablename__ = "mock_attempts"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    skill: Mapped[str] = mapped_column(String(40))
    score: Mapped[int] = mapped_column(Integer)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = _at()


class FocusSession(Base):
    __tablename__ = "focus_sessions"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    seconds: Mapped[int] = mapped_column(Integer)
    interruptions: Mapped[int] = mapped_column(Integer)
    day: Mapped[date] = mapped_column(Date)


class PracticeResponse(Base):
    """One graded response per tutor/lecture question, scoped to its owner."""
    __tablename__ = "practice_responses"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    source: Mapped[str] = mapped_column(String(12), primary_key=True)
    source_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question: Mapped[str] = mapped_column(String(64), primary_key=True)
    choice: Mapped[int] = mapped_column(Integer)


class LabTrial(Base):
    """One scored attempt per experiment and IST date, no audio or voice features."""
    __tablename__ = "lab_trials"
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    experiment: Mapped[str] = mapped_column(String(24), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    details: Mapped[dict] = mapped_column(JSON)


# --------------------------------------------------------------------------- #
# Teacher: small-group assignments
# --------------------------------------------------------------------------- #
class PostTarget(Base):
    """A class post meant only for some students (a smart group). Posts without targets go to everyone."""
    __tablename__ = "post_targets"
    post_id: Mapped[int] = mapped_column(ForeignKey("class_posts.id", ondelete="CASCADE"), primary_key=True)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)


# --------------------------------------------------------------------------- #
# Interview: STAR story bank
# --------------------------------------------------------------------------- #
class StarStory(Base):
    __tablename__ = "star_stories"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    title: Mapped[str] = mapped_column(String(120))
    situation: Mapped[str] = mapped_column(Text, default="")
    task: Mapped[str] = mapped_column(Text, default="")
    action: Mapped[str] = mapped_column(Text, default="")
    result: Mapped[str] = mapped_column(Text, default="")
    competencies: Mapped[list] = mapped_column(JSON, default=list)
    at: Mapped[datetime] = _at()


class ExitTicket(Base):
    __tablename__ = "exit_tickets"
    id: Mapped[int] = _id()
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    topic: Mapped[str] = mapped_column(String(40))
    closed: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = _at()


class TicketReply(Base):
    __tablename__ = "ticket_replies"
    ticket_id: Mapped[int] = mapped_column(ForeignKey("exit_tickets.id", ondelete="CASCADE"), primary_key=True)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    answers: Mapped[list] = mapped_column(JSON)
    confident: Mapped[list] = mapped_column(JSON)


class PanelRound(Base):
    __tablename__ = "panel_rounds"
    __table_args__ = (UniqueConstraint("learner_id", "request_id"),)
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    request_id: Mapped[str] = mapped_column(String(80))
    skill: Mapped[str] = mapped_column(String(40))
    score: Mapped[int] = mapped_column(Integer)
    review: Mapped[list] = mapped_column(JSON)
    at: Mapped[datetime] = _at()


class RecallAttempt(Base):
    """One slot and one topic per learner/day, including concurrent tabs."""
    __tablename__ = "recall_attempts"
    __table_args__ = (UniqueConstraint("learner_id", "day", "slot"),)
    learner_id: Mapped[str] = _learner_fk(primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    topic: Mapped[str] = mapped_column(String(40), primary_key=True)
    slot: Mapped[int] = mapped_column(Integer)
    due: Mapped[date] = mapped_column(Date)
    ticket: Mapped[int | None] = mapped_column(Integer, nullable=True)
    result: Mapped[dict] = mapped_column(JSON)


class Notebook(Base):
    __tablename__ = "notebooks"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    title: Mapped[str] = mapped_column(String(120))
    text: Mapped[str] = mapped_column(Text)
    guide: Mapped[dict] = mapped_column(JSON)


class Paper(Base):
    __tablename__ = "study_papers"
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    class_id: Mapped[int | None] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    due: Mapped[date | None] = mapped_column(Date)
    questions: Mapped[list] = mapped_column(JSON)
    marks: Mapped[int] = mapped_column(Integer)


class PaperResponse(Base):
    __tablename__ = "study_responses"
    __table_args__ = (UniqueConstraint("paper_id", "learner_id"),)
    id: Mapped[int] = _id()
    paper_id: Mapped[int] = mapped_column(ForeignKey("study_papers.id", ondelete="CASCADE"))
    learner_id: Mapped[str] = _learner_fk(index=True)
    answers: Mapped[list] = mapped_column(JSON)
    grades: Mapped[list | None] = mapped_column(JSON)
    feedback: Mapped[str] = mapped_column(Text, default="")


class Milestone(Base):
    __tablename__ = "milestones"
    __table_args__ = (UniqueConstraint("learner_id", "title", "kind", "start"),)
    id: Mapped[int] = _id()
    learner_id: Mapped[str] = _learner_fk(index=True)
    title: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(24))
    start: Mapped[str] = mapped_column(String(16))
    marks: Mapped[int] = mapped_column(Integer, default=0)
    alerted: Mapped[int] = mapped_column(Integer, default=0)
