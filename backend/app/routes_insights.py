"""Teacher insights: what a class needs, not just what it scored.

  root-cause map     students grouped under the first prerequisite they are missing (Origin Trace per student)
  misconceptions     which wrong ideas recur across the class, and who holds them
  smart groups       one-click assignments or tests for one group only
  early warning      students who may need a check-in, each with the activity signal behind it
  item analysis      per-question difficulty, discrimination and distractors, plus KR-20 for the test
  guardian report    a plain progress summary a teacher can print or send (simulated WhatsApp, with consent)
  placement cell     readiness of interview candidates in the class

Signals describe activity and results only. Nothing here rates a student's ability, attitude or personality.
"""

import statistics
import time
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import career, edgesense, engine, learner_twin, mentor
from app.common import device, log_call, mastery_map, notify, pack
from app.db import get_db
from app.learning_simulator import topological_order
from app.models import (AgentAction, Attempt, AttendanceRecord, AttendanceSession, ClassMember, ClassPost, Learner,
                        MockAttempt, Notification, OutboxMessage, PostTarget, StudyLog, TestSubmission)
from app.routes_teacher import assignment_done, own_class, post_json, teacher, test_questions, concept_or_404
from app.study_clock import today_ist

router = APIRouter(prefix="/api/learners/{learner_id}/classes/{class_id}")


def members(db, class_id: int, role: str | None = None) -> list[Learner]:
    rows = [db.get(Learner, m.learner_id) for m in db.scalars(select(ClassMember).where(ClassMember.class_id == class_id))]
    return [r for r in rows if r and (role is None or r.role == role)]


def tag_label(tag: str) -> str:
    return "Errors on " + tag.replace("_", " ")


# --------------------------------------------------------------------------- #
# Root-cause map, misconceptions, matrix
# --------------------------------------------------------------------------- #
def root_cause(mm: dict) -> dict:
    """The deepest concept the student hasn't mastered, and the first missing prerequisite under it."""
    order = topological_order(pack())
    unmastered = [cid for cid in order if not (mm.get(cid) or {}).get("mastered")]
    if not unmastered:
        return {"focus": None, "first_gap": None}
    focus = unmastered[-1]
    return {"focus": focus, "first_gap": engine.origin_trace(pack(), focus, mm)["first_gap"] or focus}


@router.get("/insights")
def insights(learner_id: str, class_id: int, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    c = own_class(db, learner_id, class_id)
    started = time.perf_counter()
    studs = members(db, class_id, "student")
    order = topological_order(pack())
    by_id = pack()["by_id"]
    groups: dict[str, list] = {}
    done_all, matrix, mis = [], [], {}
    for st in studs:
        mm = mastery_map(db, st.id)
        rc = root_cause(mm)
        if rc["first_gap"] is None:
            done_all.append({"id": st.id, "name": st.name})
        else:
            groups.setdefault(rc["first_gap"], []).append({"id": st.id, "name": st.name, "focus": by_id[rc["focus"]]["title"]})
        matrix.append({"id": st.id, "name": st.name,
                       "cells": [{"concept": cid, "status": engine.status_of(by_id[cid], mm),
                                  "mastery": (mm.get(cid) or {}).get("score")} for cid in order]})
        events = learner_twin.load_events(db, st.id)
        for cid in order:
            for m in learner_twin.misconceptions(events, cid):
                label = m["label"] if " " in m["label"] else tag_label(m["label"])
                row = mis.setdefault((cid, label), {"concept": cid, "title": by_id[cid]["title"], "label": label,
                                                    "count": 0, "students": []})
                row["count"] += m["count"]
                if st.name not in row["students"]:
                    row["students"].append(st.name)
    chain = [{"id": cid, "title": by_id[cid]["title"], "students": groups.get(cid, []),
              "share": round(100 * len(groups.get(cid, [])) / len(studs)) if studs else 0} for cid in order]
    top = max(chain, key=lambda x: len(x["students"])) if studs else None
    headline = (f"{len(top['students'])} of {len(studs)} students first need {top['title']}. Reteach it before moving on."
                if top and top["students"] else "Every student has mastered this track." if studs else
                "No students yet. Share the join code.")
    route = log_call(db, learner_id, "origin_trace", started)
    db.commit()
    return {"class": {"id": c.id, "name": c.name}, "students": len(studs), "headline": headline, "chain": chain,
            "mastered_all": done_all, "misconceptions": sorted(mis.values(), key=lambda m: (-len(m["students"]), -m["count"]))[:8],
            "matrix": {"concepts": [{"id": cid, "title": by_id[cid]["title"]} for cid in order], "rows": matrix},
            "route": route,
            "note": "Each student's group is the first concept Origin Trace finds missing under the deepest concept they "
                    "haven't mastered. Computed on the phone CPU from their own results."}


# --------------------------------------------------------------------------- #
# Smart groups: assign to one group only
# --------------------------------------------------------------------------- #
class GroupAssignIn(BaseModel):
    concept: str
    learner_ids: list[str] = Field(min_length=1, max_length=200)
    kind: str = Field(default="assignment", pattern="^(assignment|test)$")
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(default="", max_length=3000)
    due: date | None = None


@router.post("/groups/assign")
def assign_group(learner_id: str, class_id: int, body: GroupAssignIn, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    c = concept_or_404(body.concept)
    ids = {m.learner_id for m in db.scalars(select(ClassMember).where(ClassMember.class_id == class_id))}
    outside = [x for x in body.learner_ids if x not in ids]
    if outside:
        raise HTTPException(422, "Some students are not in this class")
    post = ClassPost(class_id=class_id, kind=body.kind, title=body.title, body=body.body, concept=body.concept,
                     due=body.due, question_ids=test_questions(c) if body.kind == "test" else [])
    db.add(post)
    db.flush()
    for x in set(body.learner_ids):
        db.add(PostTarget(post_id=post.id, learner_id=x))
    db.commit()
    out = post_json(db, post, learner_id)
    out["group"] = sorted(db.get(Learner, x).name for x in set(body.learner_ids))
    return out


# --------------------------------------------------------------------------- #
# Early warning
# --------------------------------------------------------------------------- #
def signals_for(db, st: Learner, class_id: int, today: date) -> list[dict]:
    out = []
    mins = {d: int(v) for d, v in db.execute(select(StudyLog.day, func.sum(StudyLog.minutes)).where(
        StudyLog.learner_id == st.id).group_by(StudyLog.day)).all()}
    qd = {d for (d,) in db.execute(select(StudyLog.day).where(StudyLog.learner_id == st.id, StudyLog.source == "quiz"))}
    last = max([d for d, m in mins.items() if m > 0], default=None)
    idle = (today - last).days if last else None
    if idle is None:
        out.append({"kind": "inactive", "level": "act", "text": "No study activity recorded yet"})
    elif idle >= 5:
        out.append({"kind": "inactive", "level": "act", "text": f"No study activity for {idle} days"})
    elif idle >= 3:
        out.append({"kind": "inactive", "level": "watch", "text": f"No study activity for {idle} days"})
    s = mentor.streak(mins, qd, today)
    if s["current"] == 0 and s["longest"] >= 3:
        out.append({"kind": "streak", "level": "watch", "text": f"Lost a {s['longest']}-day streak"})
    scores = [a.score for a in db.scalars(select(Attempt).where(Attempt.learner_id == st.id,
              Attempt.kind.in_(["explain", "quiz"])).order_by(Attempt.id.desc()).limit(3))]
    if len(scores) == 3 and scores[0] < scores[1] < scores[2] and scores[0] < 60:
        out.append({"kind": "falling", "level": "act", "text": f"Scores falling: {scores[2]} → {scores[1]} → {scores[0]}"})
    sessions = [x.id for x in db.scalars(select(AttendanceSession).where(AttendanceSession.class_id == class_id))]
    if len(sessions) >= 3:
        present = db.scalar(select(func.count()).select_from(AttendanceRecord).where(
            AttendanceRecord.learner_id == st.id, AttendanceRecord.session_id.in_(sessions)))
        if present / len(sessions) < 0.6:
            out.append({"kind": "attendance", "level": "watch", "text": f"Present at {present} of {len(sessions)} sessions"})
    overdue = [p.title for p in db.scalars(select(ClassPost).where(ClassPost.class_id == class_id,
               ClassPost.kind == "assignment", ClassPost.due < today)) if not assignment_done(db, st.id, p)]
    if overdue:
        out.append({"kind": "overdue", "level": "act" if len(overdue) > 1 else "watch",
                    "text": f"{len(overdue)} assignment(s) past due: {', '.join(overdue[:2])}"})
    if db.scalar(select(AgentAction).where(AgentAction.learner_id == st.id, AgentAction.tool == "teacher_help",
                                           AgentAction.status.in_(["pending_approval", "teacher_notified"]))):
        out.append({"kind": "help", "level": "act", "text": "Asked for help after repeated low scores"})
    return out


@router.get("/early-warning")
def early_warning(learner_id: str, class_id: int, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    today = today_ist()
    rows = []
    for st in members(db, class_id, "student"):
        sig = signals_for(db, st, class_id, today)
        level = ("act" if any(x["level"] == "act" for x in sig) or len(sig) >= 3 else "watch" if sig else "ok")
        nudged = db.scalar(select(Notification).where(Notification.learner_id == st.id,
                                                      Notification.kind == f"teacher_nudge:{today.isoformat()}"))
        rows.append({"id": st.id, "name": st.name, "level": level, "signals": sig, "nudged_today": bool(nudged)})
    rank = {"act": 0, "watch": 1, "ok": 2}
    rows.sort(key=lambda r: (rank[r["level"]], -len(r["signals"]), r["name"]))
    return {"students": rows,
            "note": "Based on study activity, scores, attendance and assignments only. A signal is a reason to check in, "
                    "not a judgement about the student."}


class NudgeIn(BaseModel):
    message: str = Field(default="", max_length=300)


@router.post("/students/{student_id}/nudge")
def nudge(learner_id: str, class_id: int, student_id: str, body: NudgeIn, db: Session = Depends(get_db)):
    t = teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    if not db.get(ClassMember, (class_id, student_id)):
        raise HTTPException(404, "Student not in this class")
    today = today_ist()
    key = f"teacher_nudge:{today.isoformat()}"
    if db.scalar(select(Notification).where(Notification.learner_id == student_id, Notification.kind == key)):
        raise HTTPException(409, "Already sent a check-in today")
    text = body.message.strip() or f"{t.name} checked in: you haven't studied for a while. A 10-minute lesson today gets you back on track."
    notify(db, student_id, key, text)
    db.commit()
    return {"sent": True, "text": text}


# --------------------------------------------------------------------------- #
# Test item analysis
# --------------------------------------------------------------------------- #
def analyse(questions: list[dict], subs: list[dict]) -> dict:
    """questions: pack questions; subs: [{"answers": {qid: choice}}]. Classical test theory, small-class aware."""
    n, k = len(subs), len(questions)
    correct = [[int(s["answers"].get(q["id"]) == q["answer"]) for q in questions] for s in subs]
    totals = [sum(r) for r in correct]
    order = sorted(range(n), key=lambda i: totals[i])
    g = max(1, round(0.27 * n)) if n >= 4 else 0
    low, high = order[:g], order[-g:] if g else []
    items = []
    for j, q in enumerate(questions):
        p = sum(r[j] for r in correct) / n if n else None
        d = (sum(correct[i][j] for i in high) - sum(correct[i][j] for i in low)) / g if g else None
        counts = [sum(1 for s in subs if s["answers"].get(q["id"]) == o) for o in range(4)]
        wrong = [(c, o) for o, c in enumerate(counts) if o != q["answer"]]
        top_wrong = max(wrong) if wrong else (0, None)
        flags = []
        if p is not None and p > 0.9:
            flags.append("Very easy: almost everyone got it right")
        if p is not None and p < 0.3:
            flags.append("Very hard: reteach, or check the question")
        if d is not None and d < 0:
            flags.append("Students who did worse overall got this right more often: check the key and wording")
        elif d is not None and d < 0.2:
            flags.append("Does not separate stronger and weaker answers well")
        if n >= 5:
            unused = [q["options"][o] for c, o in wrong if c == 0]
            if unused:
                flags.append(f"Option never chosen: {unused[0]}")
        items.append({"id": q["id"], "q": q["q"], "difficulty_tag": q["difficulty"], "p_correct": None if p is None else round(p, 2),
                      "discrimination": None if d is None else round(d, 2), "choices": counts, "answer": q["answer"],
                      "options": q["options"],
                      "common_wrong": None if not top_wrong[0] else {"option": q["options"][top_wrong[1]], "count": top_wrong[0],
                                                                     "idea": tag_label(q["tag"])},
                      "flags": flags})
    kr20 = None
    if n >= 5 and k >= 2:
        var = statistics.pvariance(totals)
        if var > 0:
            pq = sum((sum(r[j] for r in correct) / n) * (1 - sum(r[j] for r in correct) / n) for j in range(k))
            kr20 = round(k / (k - 1) * (1 - pq / var), 2)
    return {"submitted": n, "average": round(100 * sum(totals) / (n * k)) if n and k else None, "items": items,
            "kr20": kr20,
            "note": ("Difficulty is the share who answered correctly. Discrimination compares the top and bottom 27% of the "
                     "class (needs 4 or more students). KR-20 estimates how consistent the test is (needs 5 or more); "
                     "with a small class treat all of these as hints.")}


@router.get("/tests/{post_id}/analysis")
def item_analysis(learner_id: str, class_id: int, post_id: int, db: Session = Depends(get_db)):
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    p = db.get(ClassPost, post_id)
    if not p or p.class_id != class_id or p.kind != "test":
        raise HTTPException(404, "Test not found")
    c = pack()["by_id"][p.concept]
    qmap = {q["id"]: q for q in c["questions"]}
    subs = [{"answers": s.answers} for s in db.scalars(select(TestSubmission).where(TestSubmission.post_id == post_id))]
    return {"test": {"id": p.id, "title": p.title, "concept": c["title"]},
            **analyse([qmap[q] for q in p.question_ids], subs)}


# --------------------------------------------------------------------------- #
# Guardian progress report
# --------------------------------------------------------------------------- #
def report_for(db, st: Learner, class_id: int, teacher_name: str) -> dict:
    today = today_ist()
    since = today - timedelta(days=30)
    mins = {d: int(v) for d, v in db.execute(select(StudyLog.day, func.sum(StudyLog.minutes)).where(
        StudyLog.learner_id == st.id).group_by(StudyLog.day)).all()}
    qd = {d for (d,) in db.execute(select(StudyLog.day).where(StudyLog.learner_id == st.id, StudyLog.source == "quiz"))}
    mm = mastery_map(db, st.id)
    by_id, order = pack()["by_id"], topological_order(pack())
    concepts = [{"title": by_id[cid]["title"], "mastery": (mm.get(cid) or {}).get("score"),
                 "level": mentor.level((mm.get(cid) or {}).get("score")), "status": engine.status_of(by_id[cid], mm)}
                for cid in order]
    sessions = [x.id for x in db.scalars(select(AttendanceSession).where(AttendanceSession.class_id == class_id))]
    present = db.scalar(select(func.count()).select_from(AttendanceRecord).where(
        AttendanceRecord.learner_id == st.id, AttendanceRecord.session_id.in_(sessions))) if sessions else 0
    tests = [{"title": db.get(ClassPost, s.post_id).title, "score": s.score} for s in db.scalars(
        select(TestSubmission).join(ClassPost, ClassPost.id == TestSubmission.post_id).where(
            TestSubmission.learner_id == st.id, ClassPost.class_id == class_id))]
    rc = root_cause(mm)
    strengths = [c["title"] for c in concepts if c["status"] == "mastered"]
    minutes_30 = sum(v for d, v in mins.items() if d > since)
    active = sum(1 for d, v in mins.items() if d > since and v > 0)
    lines = [f"{st.name} studied for {minutes_30} minutes on {active} of the last 30 days."]
    lines.append(f"Mastered: {', '.join(strengths)}." if strengths else "No topic is mastered yet.")
    if rc["first_gap"]:
        lines.append(f"Next focus: {by_id[rc['first_gap']]['title']}, which later topics build on.")
    if sessions:
        lines.append(f"Attendance: present at {present} of {len(sessions)} class sessions.")
    if tests:
        lines.append("Class tests: " + "; ".join(f"{t['title']} {t['score']}%" for t in tests) + ".")
    lines.append("How you can help: ask them to explain today's topic to you in their own words for two minutes.")
    return {"student": st.name, "teacher": teacher_name, "period": f"{since.isoformat()} to {today.isoformat()}",
            "streak": mentor.streak(mins, qd, today)["current"], "minutes_30d": minutes_30, "active_days_30d": active,
            "attendance": {"present": present, "sessions": len(sessions)}, "concepts": concepts, "tests": tests,
            "next_focus": by_id[rc["first_gap"]]["title"] if rc["first_gap"] else None, "summary": lines,
            "demo_data": db.scalar(select(func.count()).select_from(StudyLog).where(
                StudyLog.learner_id == st.id, StudyLog.source == "demo")) > 0}


@router.get("/students/{student_id}/report")
def guardian_report(learner_id: str, class_id: int, student_id: str, db: Session = Depends(get_db)):
    t = teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    st = db.get(Learner, student_id)
    if not st or not db.get(ClassMember, (class_id, student_id)):
        raise HTTPException(404, "Student not in this class")
    return report_for(db, st, class_id, t.name)


class ReportSendIn(BaseModel):
    guardian_phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    consent: bool
    note: str = Field(default="", max_length=400)


@router.post("/students/{student_id}/report/send")
def send_report(learner_id: str, class_id: int, student_id: str, body: ReportSendIn, db: Session = Depends(get_db)):
    """Write the report to the WhatsApp outbox. Simulated: the twin never sends messages."""
    t = teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    st = db.get(Learner, student_id)
    if not st or not db.get(ClassMember, (class_id, student_id)):
        raise HTTPException(404, "Student not in this class")
    if not body.consent:
        raise HTTPException(422, "Confirm the guardian agreed to receive progress messages")
    r = report_for(db, st, class_id, t.name)
    text = f"Progress report for {st.name} from {t.name}:\n" + "\n".join(r["summary"]) + (f"\nNote: {body.note}" if body.note else "")
    backend, _ = edgesense.route("whatsapp", device(db, learner_id))
    status = "queued_offline" if backend == "queued" else "simulated_sent"
    db.add(OutboxMessage(learner_id=learner_id, channel="whatsapp", template="guardian_report", text=text, status=status))
    db.commit()
    return {"status": status, "text": text,
            "note": "Not actually sent: the twin shows what the WhatsApp Business template would carry."}


# --------------------------------------------------------------------------- #
# Placement cell (interview candidates who joined this class)
# --------------------------------------------------------------------------- #
@router.get("/placement")
def placement(learner_id: str, class_id: int, db: Session = Depends(get_db)):
    from app.routes_interview import hr_scores, state, stories_of
    teacher(db, learner_id)
    own_class(db, learner_id, class_id)
    hr_total = len(engine.load_hr()["questions"])
    rows, gaps = [], {}
    for cand in members(db, class_id, "interview"):
        st = state(db, cand)
        stories = stories_of(db, cand.id)
        r = career.readiness(st["skills"], stories, hr_scores(db, cand.id), hr_total)
        mocks = db.scalar(select(func.count()).select_from(MockAttempt).where(MockAttempt.learner_id == cand.id)) or 0
        for s in st["skills"]:
            g = gaps.setdefault(s["name"], {"skill": s["name"], "candidates": 0, "untested": 0, "gaps": []})
            g["candidates"] += 1
            if s["gap"] is None:
                g["untested"] += 1
            else:
                g["gaps"].append(s["gap"])
        rows.append({"id": cand.id, "name": cand.name, "target_job": (cand.profile or {}).get("target_job"),
                     "days_left": st["plan"]["days_left"], "readiness": r["value"], "parts": r["parts"],
                     "skills": [{"name": s["name"], "gap": s["gap"]} for s in st["skills"]],
                     "stories": len(stories), "mock_attempts": mocks})
    cohort = sorted(({"skill": g["skill"], "candidates": g["candidates"], "untested": g["untested"],
                      "average_gap": round(sum(g["gaps"]) / len(g["gaps"])) if g["gaps"] else None}
                     for g in gaps.values()), key=lambda g: -(g["average_gap"] if g["average_gap"] is not None else 101))
    rows.sort(key=lambda r: r["readiness"])
    return {"candidates": rows, "cohort_skills": cohort,
            "note": "Practice readiness from each candidate's own quizzes, mock interviews, STAR stories and HR answers. "
                    "It is not a hiring prediction."}
