"""Reviewable planner import and India-time reminders."""
import re
from datetime import datetime, timedelta, time
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common import get_learner, require_role
from app.db import get_db
from app.models import Milestone, Notification
from app.studio import Title, Marks, check, model_json, source
from app.study_clock import INDIA

router = APIRouter(prefix="/api/learners/{learner_id}/schedule")
KIND = Literal["Midterm","IA","Final","Exam","Practice","Teaching task","Interview"]


def now():
    return datetime.now(INDIA).replace(tzinfo=None,second=0,microsecond=0)


def stamp(dt):
    return dt.isoformat(timespec="minutes")


class Entry(BaseModel):
    title: Title
    kind: KIND
    start: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d\d:\d\d$")
    marks: Literal[0,10,50,100] = 0


class Batch(BaseModel):
    items: list[Entry] = Field(min_length=1,max_length=80)


class Import(BaseModel):
    text: str = Field(min_length=4,max_length=30000)
    kind: Literal["Midterm","IA","Final","Exam"]


class Decision(BaseModel):
    index:int
    marks:Marks
    lead_days:int=Field(ge=1,le=14)


class Decisions(BaseModel):
    events:list[Decision]=Field(max_length=24)


MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
DATES = re.compile(rf"\b(?:\d{{4}}[-/.]\d{{1,2}}[-/.]\d{{1,2}}|\d{{1,2}}[-/. ](?:\d{{1,2}}|{MONTH})[-/. ]\d{{2,4}}|{MONTH} \d{{1,2}},? \d{{4}})\b",re.I)
CLOCK = re.compile(r"\b(\d{1,2})(?::(\d\d)\s*(am|pm)?|\s*(am|pm))\b",re.I)


def parse_date(s):
    s = re.sub(r"[-/., ]+", " ",s)
    for fmt in ("%Y %m %d","%d %m %Y","%d %m %y","%d %b %Y","%d %B %Y","%B %d %Y","%b %d %Y"):
        try:
            return datetime.strptime(s,fmt).date()
        except ValueError:
            pass


def parse_rows(text, default):
    rows = []
    for line in text.splitlines():
        match = DATES.search(line)
        if not match:
            continue
        day = parse_date(match.group())
        if not day:
            continue
        line = DATES.sub(" ",line)
        clock = CLOCK.search(line)
        h, m = 9, 0
        if clock:
            h, m = int(clock[1]), int(clock[2] or 0)
            period = (clock[3] or clock[4] or "").lower()
            if period:
                h = (h%12)+(12 if period=="pm" else 0)
            if h>23 or m>59:
                continue
        label = re.sub(r"[,;|\t ]+"," ",CLOCK.sub(" ",line)).strip(" :-").strip()[:110] or default
        k = ("IA" if re.search(r"\bIA\d*\b|internal assessment",line,re.I) else
             "Midterm" if re.search(r"mid[ -]?term",line,re.I) else "Final" if "final" in line.lower() else default)
        rows.append({"index":len(rows),"title":label,"start":stamp(datetime.combine(day,time(h,m))),"kind":k,
                     "defaultTime":not clock})
    return rows


@router.post("/preview")
def preview(learner_id:str, body:Import, db:Session=Depends(get_db)):
    me = get_learner(db,learner_id)
    require_role(me,"teacher","student")
    current = now()
    parsed = parse_rows(body.text,body.kind)
    rows = [r for r in parsed if r["start"]>stamp(current)]
    check(rows,"No upcoming date found. Use one exam per line with a full date, for example Maths IA, 23/03/2028, 10:00.")
    check(len(rows)<=24,"Import up to 24 exams at once.")
    out = model_json(db, me,"plan_exams",
        'For every upcoming exam select the size of a practice test and how many days before the exam to practise. '
        'Return JSON matching {"events":[{"index":0,"marks":50,"lead_days":3}]}. '
        'Keep each original numeric index. Allowed marks are 10 for a quick review, 50 for a midterm or IA, '
        '100 for a final. lead_days is an integer from 1 to 14, larger for harder exams. No explanations.',
        [{"index":r["index"],"exam":r["title"],"type":r["kind"],"days_left":(datetime.fromisoformat(r["start"])-current).days}
         for r in rows[:10]], Decisions, 520)
    decisions = {e.index:e for e in out.events} if out else {}
    items = []
    occupied = {e.start for e in db.scalars(select(Milestone).where(Milestone.learner_id==me.id))}
    occupied.update(r["start"] for r in rows)
    for r in sorted(rows,key=lambda x:x["start"]):
        d = decisions.get(r["index"])
        exam = datetime.fromisoformat(r["start"])
        kind = r["kind"]
        title = r["title"]
        meta = {"original":r["title"],"defaultTime":r["defaultTime"],"source":source(d)}
        items.append({"title":title,"kind":kind,"marks":0,"start":r["start"],**meta})
        if me.role=="teacher":
            if d:
                prep = datetime.combine(exam.date()-timedelta(days=d.lead_days),time(16))
                if current<prep<exam:
                    items.append({"title":("Prepare paper · "+title)[:120],"kind":"Teaching task","marks":0,
                                  "start":stamp(prep),**meta,"defaultTime":False})
            continue
        span = (exam-current).total_seconds()/3600
        if span<3:
            continue
        requested = re.search(r"\b(10|50|100)\s*(?:marks?|m)\b",r["title"],re.I)
        marks = int(requested[1]) if requested else d.marks if d else {"IA":50,"Midterm":50,"Final":100,"Exam":10}[kind]
        lead = d.lead_days if d else {10:1,50:3,100:5}[marks]
        target = max(exam.date()-timedelta(days=lead),current.date())
        start = datetime.combine(target,time(18))
        if start<=current or start>=exam-timedelta(hours=2):
            start = current + timedelta(hours=1)
        while stamp(start) in occupied:
            start += timedelta(hours=2)
        if start<=exam-timedelta(hours=2):
            occupied.add(stamp(start))
            items.append({"title":title,"kind":"Practice","marks":marks,"start":stamp(start),**meta,"defaultTime":False})
    return {"items":items,"past":len(parsed)-len(rows),"source":source(out and decisions)}


def event_dict(e):
    return {"id":e.id,"title":e.title,"kind":e.kind,"marks":e.marks,"start":e.start}


@router.get("")
def listing(learner_id:str, db:Session=Depends(get_db)):
    get_learner(db,learner_id)
    return {"items":[event_dict(r) for r in db.scalars(select(Milestone).where(
        Milestone.learner_id==learner_id).order_by(Milestone.start))],"now":stamp(now())}


@router.post("")
def save(learner_id:str,body:Batch,db:Session=Depends(get_db)):
    me = get_learner(db,learner_id)
    require_role(me,"teacher","student")
    seen = {(r.title,r.kind,r.start) for r in db.scalars(select(Milestone).where(Milestone.learner_id==learner_id))}
    count = 0
    for r in body.items:
        check(r.kind not in (("Interview","Teaching task") if me.role=="student" else ("Interview","Practice")), "Wrong event type.")
        try:
            valid = datetime.fromisoformat(r.start)>now()
        except ValueError:
            valid = False
        check(valid,"Choose a valid upcoming time in India.")
        check((r.kind=="Practice") == bool(r.marks),"Choose a paper size for practice tests only.")
        key = (r.title,r.kind,r.start)
        if key not in seen:
            db.add(Milestone(learner_id=me.id,**r.model_dump()))
            seen.add(key)
            count += 1
    db.commit()
    return {"added":count}


@router.delete("/{eid}")
def remove(learner_id:str,eid:int,db:Session=Depends(get_db)):
    e = db.get(Milestone,eid)
    check(e and e.learner_id==learner_id and e.kind!="Interview","Event not found.",404)
    db.delete(e)
    db.commit()
    return {"ok":True}


@router.post("/alerts")
def alerts(learner_id:str,db:Session=Depends(get_db)):
    me = get_learner(db,learner_id)
    current = now()
    alerts = []
    for e in db.scalars(select(Milestone).where(Milestone.learner_id==me.id,Milestone.start>=stamp(current-timedelta(minutes=30)),
                                             Milestone.start<=stamp(current+timedelta(days=1))).with_for_update()):
        minutes = (datetime.fromisoformat(e.start)-current).total_seconds()/60
        level = 3 if minutes<=0 else 2 if minutes<=60 else 1
        if e.alerted>=level:
            continue
        e.alerted = level
        text = f"{e.kind} · {e.title} · {e.start.replace('T',' ')} IST"
        db.add(Notification(learner_id=me.id,kind="schedule",text=text))
        alerts.append(text)
    db.commit()
    return {"items":alerts}
