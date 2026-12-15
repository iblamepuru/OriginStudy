"""Role-specific placement prep and conversational HR / technical rounds."""
import re
from datetime import datetime
from typing import Literal
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import advisor, engine, routes_interview
from app.db import get_db
from app.models import Milestone
from app.schedule import now
from app.studio import Title, Brief, check, model_json, source

router = APIRouter(prefix="/api/learners/{learner_id}/placement")
FREE = {
    "python":("Harvard CS50P","https://cs50.harvard.edu/python/"),
    "sql":("Harvard CS50 SQL","https://cs50.harvard.edu/sql/"),
    "dsa":("MIT · Algorithms","https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/"),
    "machine_learning":("Google ML Crash Course","https://developers.google.com/machine-learning/crash-course"),
    "communication":("MIT · Communication for managers","https://ocw.mit.edu/courses/15-279-management-communication-for-undergraduates-fall-2012/"),
    "signal_processing":("MIT · Signals and systems","https://ocw.mit.edu/courses/res-6-007-signals-and-systems-spring-2011/"),
    "digital_electronics":("MIT · Computation structures","https://ocw.mit.edu/courses/6-004-computation-structures-spring-2017/"),
    "embedded_c":("C fundamentals · Learn C","https://www.learn-c.org/"),
}


def known(name):
    for term in ("python","sql","machine learning","embedded c","signal processing","communication","digital electronics"):
        if re.search(r"\b"+term+r"\b",name.casefold()):
            return term.replace(" ","_")
    for s in engine.load_skills()["skills"]:
        if name.casefold() in {s["name"].casefold(),s["id"],*s["aliases"]}:
            return s["id"]


def courses(name):
    q = quote_plus(name)
    free = FREE.get(known(name), ("Search free lectures", "https://www.youtube.com/results?search_query="+q+"+full+course"))
    return {"free":free,"paid":"https://www.udemy.com/courses/search/?q="+q}


class RoleIn(BaseModel):
    role:Title


class Skills(BaseModel):
    skills:list[Title] = Field(min_length=2,max_length=8)


@router.post("/suggest")
def suggest(learner_id:str,body:RoleIn,db:Session=Depends(get_db)):
    me = routes_interview.candidate(db,learner_id)
    out = model_json(db,me,"job_skills",'For this job title suggest 5 concrete job skills for a new graduate. '
        'Choose specific teachable names of 1 to 4 words, no descriptions. Format {"skills":["Python","SQL"]}.',
        body.role,Skills,200)
    role = body.role.lower()
    defaults = ["Problem solving","Communication","Teamwork"]
    for pattern, skills in [
        ("embed|electronic|vlsi|ece",["Embedded C","Digital electronics","Signal processing"]),
        ("data|analyst|machine learning|\bai\b",["Python","SQL","Machine learning","Statistics"]),
        ("front.end|frontend|web",["JavaScript","React","CSS","Accessibility"]),
        ("software|developer|engineer|programmer",["Data structures and algorithms","Python","SQL"]),
        ("finance|account",["Financial statements","Accounting","Excel"]),
        ("market|sales",["Customer research","Sales strategy","Analytics"]),
        ("teacher|educat",["Lesson planning","Classroom management","Assessment"])]:
        if re.search(pattern,role):
            defaults = skills+["Communication"]
            break
    return {"source":source(out),"skills":list(dict.fromkeys(out.skills if out else defaults))}


class Rating(BaseModel):
    name:Title
    rating:int=Field(ge=1,le=5)


class Target(RoleIn):
    start:str = Field(pattern=r"^\d{4}-\d\d-\d\dT\d\d:\d\d$")
    minutes:int=Field(ge=15,le=600)
    ratings:list[Rating]=Field(min_length=1,max_length=10)


def summary(me):
    p = me.profile or {}
    ratings = p.get("ratings",[])
    start = p.get("placement_start") or (p.get("interview_date")+"T09:00" if p.get("interview_date") else "")
    minutes = round(p.get("hours_per_day",2)*60)
    weights = [6-r["rating"] for r in ratings]
    rows = []
    if ratings:
        reserve = int(minutes*min(weights) < sum(weights))
        available = minutes-reserve*len(ratings)
        shares = [available*w/sum(weights) for w in weights]
        totals = [int(x)+reserve for x in shares]
        order = sorted(range(len(shares)), key=lambda i:(shares[i]-int(shares[i]),weights[i]), reverse=True)
        for i in order[:minutes-sum(totals)]:
            totals[i] += 1
        for r,amount in zip(ratings,totals):
            rows.append({**r,**courses(r["name"]),"minutes":amount})
    return {"role":p.get("target_job",""),"start":start,"minutes":minutes,
            "ratings":sorted(rows,key=lambda r:(r["rating"],-r["minutes"]))}


@router.get("")
def read(learner_id:str,db:Session=Depends(get_db)):
    return summary(routes_interview.candidate(db,learner_id))


@router.put("")
def save(learner_id:str,body:Target,db:Session=Depends(get_db)):
    me = routes_interview.candidate(db,learner_id)
    try:
        start = datetime.fromisoformat(body.start)
    except ValueError:
        start = None
    check(start and start>now(),"Choose a future interview date and time in India.")
    check(len({r.name.casefold() for r in body.ratings})==len(body.ratings),"Remove duplicate skills.")
    skills = {known(r.name): r for r in body.ratings if known(r.name)}
    me.profile = {**me.profile,"target_job":body.role,"interview_date":body.start[:10],
                  "placement_start":body.start,"hours_per_day":body.minutes/60,
                  "ratings":[r.model_dump() for r in body.ratings],
                  "skills":[{"id":k,"name":engine.load_skills()["by_id"][k]["name"],"matched":["placement plan"]}
                            for k in skills]}
    event = db.scalar(select(Milestone).where(Milestone.learner_id==me.id,Milestone.kind=="Interview"))
    if not event:
        event = Milestone(learner_id=me.id,kind="Interview")
        db.add(event)
    if event.start!=body.start or event.title!=body.role:
        event.alerted=0
    event.start, event.title = body.start, body.role
    db.commit()
    return summary(me)


class Exchange(BaseModel):
    question:Brief
    answer:str = Field(min_length=2,max_length=1200)


class Round(BaseModel):
    mode: Literal["HR","Technical"]
    skill: str = Field(default="",max_length=120)
    turns:list[Exchange]=Field(default_factory=list,max_length=3)


class Next(BaseModel):
    question:Brief
    feedback:str=Field(max_length=650)


@router.post("/round")
def interview(learner_id:str,body:Round,db:Session=Depends(get_db)):
    me = routes_interview.candidate(db,learner_id)
    p = summary(me)
    skill = body.skill.strip() or (p["ratings"][0]["name"] if p["ratings"] else "problem solving")
    hr = body.mode=="HR"
    n = len(body.turns)
    finished = n==3
    role = p["role"] or "graduate trainee"
    prompt = ("You are the interviewer for a realistic "+body.mode+" placement round. Use job title and skill. "
              "Ask one specific question at a time. HR focuses on motivation, teamwork and behaviour. "
              "Technical focuses on the named skill. Adapt to the last answer. Avoid repeats. "
              "Give a concrete correction or improvement to the last answer, without inventing facts about the candidate. "
              'Return {"question":"one question","feedback":"one concise tip"}. ')
    if finished:
        prompt+='The round is over. Set question to "Complete" and write a final comparison with one strength and two practice targets in feedback.'
    elif not n:
        prompt+='First question. Use empty feedback.'
    answers = [{"question":t.question,"answer":t.answer[:550]} for t in body.turns]
    out = model_json(db,me,"placement_round",prompt,{"role":role,"skill":skill if not hr else "communication",
                     "answers":answers},Next,310)
    if out and ((n and not out.feedback.strip()) or (not finished and out.question in [t.question for t in body.turns])):
        out = None
    bank = advisor.practice_bank("interview")
    item = bank.get(known(skill))
    questions = ([f"What drew you to this {role} role, and what have you done to prepare?",
                  "Tell me about a disagreement in a team. How did you handle it?",
                  "Which skill would you most like to improve in your first 90 days?"] if hr else
                 [item["prompt"] if item else f"Explain a core idea in {skill} to a new colleague.",
                  f"How would you use {skill} in a real {role} task? Walk through your decisions.",
                  "What could go wrong in your example, and how would you verify your approach?"])
    tip = ""
    if n:
        last = body.turns[-1].answer
        tip = ("Give a specific action you took and explain its outcome." if hr else
               f"Describe one constraint when applying {skill} and say how you would check the result.")
        if n==1 and not hr and item:
            tip = engine.score_explanation({"key_points":item["points"]},last)["reteach"] or tip
        if finished:
            tip = f"You completed three answers in {sum(len(t.answer.split()) for t in body.turns)} words. "+tip+" Rehearse the shortest answer again with a concrete example."
    return {"question":"" if finished else out.question if out else questions[n],
            "feedback":out.feedback if n and out else tip,"done":finished,"source":source(out),"skill":skill}


class StudySkill(BaseModel):
    skill:Title


class MiniLesson(BaseModel):
    idea:Brief
    example:Brief
    exercise:Brief


@router.post("/lesson")
def teach(learner_id:str,body:StudySkill,db:Session=Depends(get_db)):
    me = routes_interview.candidate(db,learner_id)
    data = summary(me)
    item = next((r for r in data["ratings"] if r["name"]==body.skill),None)
    check(item,"Select a skill from the saved plan.",404)
    rating = item["rating"]
    level = "Foundations" if rating<=2 else "Applied practice" if rating==3 else "Quick review"
    instructions = ("Give a beginner a step-by-step explanation, define terms and work through a concrete example in 130 words."
                    if rating<=2 else "Use a realistic worked example and a hands-on task in 90 words."
                    if rating==3 else "Assume expertise. Use at most 55 words. Give a challenging edge case and a quick recall check.")
    ref = advisor.practice_bank("interview").get(known(body.skill))
    reference = [p["reteach"] for p in ref["points"]] if ref else []
    out = model_json(db,me,"skill_lesson",
        'You are a subject tutor. Teach the specified skill itself. Do not give job or interview advice. '
        'Explain how the technique works. Cover the supplied reference if available. '+instructions+
        ' Use invented example data, never attribute accomplishments to the student. '
        'Return {"idea":"explanation","example":"specific worked example with result","exercise":"a problem to solve"}.',
        {"skill":body.skill,"reference":reference,"minutes":item["minutes"]},MiniLesson,440)
    if out and known(body.skill)!="communication" and re.search(r"(?i)\b(STAR method|interviewer|interview tips|your resume)\b",out.idea+" "+out.example):
        out = None
    if out:
        lesson = out.model_dump()
    elif ref:
        pts = ref["points"]
        lesson = {"idea":" ".join(k["reteach"] for k in pts[:2 if rating<=2 else 1]),
                  "example":pts[-1]["reteach"],"exercise":ref["prompt"]}
    else:
        lesson = {"idea":f"Use the free resource below to find a core concept in {body.skill}.",
                  "example":f"Choose a task a {data['role']} would do. Describe the inputs, your approach and the expected output.",
                  "exercise":"Explain one way to check the result and a limitation of your approach."}
    return {**lesson,"level":level,"source":source(out)}
