from datetime import timedelta,datetime
from io import BytesIO
from zipfile import ZipFile
from pathlib import Path
import json

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app import llm, schedule
from app.main import app
from app.db import Base,engine

samples=Path(__file__).resolve().parents[2]/"docs"/"samples"


@pytest.fixture
def c(monkeypatch):
    monkeypatch.setattr(llm,"configured",lambda:False)
    Base.metadata.drop_all(engine)
    with TestClient(app) as client:
        yield client
    Base.metadata.drop_all(engine)


def profile(c,role):
    return "/api/learners/"+c.post("/api/learners",json={"name":"Demo","language":"en","role":role}).json()["id"]


def note(c,p):
    r=c.post(p+"/studio/notes",json={"title":"Biology","text":(samples/"biology.txt").read_text()})
    assert r.status_code==200,r.text
    return r.json()


def test_extract(c):
    s=profile(c,"student")
    def read(ext,content):
        return c.post(s+"/studio/extract?ext="+ext,content=content,headers={"Content-Type":"application/octet-stream"})
    assert read("csv",(samples/"planner.csv").read_bytes()).json()["text"].startswith("Subject")
    assert read("pdf",b"corrupt").status_code==422
    assert "photosynthesis" in read("pdf",(samples.parent/"biology-worksheet.pdf").read_bytes()).json()["text"].lower()
    data=BytesIO()
    wb=Workbook()
    wb.active.append(["Maths",datetime(2029,1,16,13,30)])
    wb.save(data)
    assert "2029-01-16" in read("xlsx",data.getvalue()).json()["text"]
    data=BytesIO()
    with ZipFile(data,"w") as z:
        z.writestr("word/document.xml",'<root xmlns:w="a"><w:p><w:t>Biology test</w:t></w:p></root>')
    assert read("docx",data.getvalue()).json()["text"]=="Biology test"


def test_papers(c):
    s,t,other,i=[profile(c,r) for r in ["student","teacher","student","interview"]]
    n=note(c,t)
    path=f'/studio/notes/{n["id"]}/paper'
    assert c.get(s+path).status_code==404
    assert c.get(i+"/studio").status_code==403
    assert c.get(t+path+"?marks=25").status_code==422
    for size in (10,50,100):
        draft=c.get(t+path+f"?marks={size}").json()
        assert sum(q["marks"] for q in draft["questions"])==size
        assert len(set(q["q"] for q in draft["questions"]))==len(draft["questions"])
    room=c.post(t+"/classes",json={"name":"Lab"}).json()
    c.post(s+"/classes/join",json={"code":room["join_code"]})
    body={**draft,"class_id":room["id"],"due":str(schedule.now().date())}
    assert c.post(s+"/studio/assign",json=body).status_code==403
    assert c.post(t+"/studio/assign",json={**body,"marks":10}).status_code==422
    pid=c.post(t+"/studio/assign",json=body).json()["id"]
    url="/studio/papers/"+str(pid)
    assert c.get(other+url).status_code==404
    assert c.get(s+"/studio").json()["papers"][0]["status"]=="Due"
    assert all("key" not in q for q in c.get(s+url).json()["questions"])
    answers={"answers":["My answer"]*21}
    assert c.post(s+url,json=answers).status_code==200
    assert c.post(s+url,json=answers).status_code==409
    assert "key" not in c.get(s+url).json()["questions"][0]
    rid=c.get(t+url).json()["responses"][0]["id"]
    grading=url+"/"+str(rid)
    score={"grades":[1]*21,"feedback":"Review"}
    assert c.put(s+grading,json=score).status_code==404
    assert c.put(t+grading,json={**score,"grades":[11]*21}).status_code==422
    assert c.put(t+grading,json=score).status_code==200
    reply=c.get(s+url).json()
    assert reply["questions"][0]["key"] and reply["responses"][0]["grades"]==score["grades"]
    assert c.delete(t+"/studio/notes/"+str(n["id"])).status_code==200
    assert c.get(t+"/studio").json()["notes"]==[]


def test_review_planner(c,monkeypatch):
    start=datetime(2027,3,1,8)
    monkeypatch.setattr(schedule,"now",lambda:start)
    t,s=[profile(c,r)+"/schedule" for r in ("teacher","student")]
    payload={"kind":"IA","text":(samples/"planner.csv").read_text()+"\nHistory 17 March 2027 3:15 pm"}
    items=c.post(s+"/preview",json=payload).json()["items"]
    assert len(items)==8 and next(r["start"] for r in items if r["title"]=="History" and r["kind"]=="IA")=="2027-03-17T15:15"
    assert all(r["start"]<items[i-1]["start"] for i,r in enumerate(items) if r["kind"]=="Practice")
    assert all(r["kind"]!="Practice" for r in c.post(t+"/preview",json=payload).json()["items"])
    assert not c.get(s).json()["items"]
    assert c.post(s,json={"items":items}).json()["added"]==8
    assert c.post(s,json={"items":items}).json()["added"]==0
    eid=str(c.get(s).json()["items"][0]["id"])
    assert c.delete(t+"/"+eid).status_code==404
    assert c.delete(s+"/"+eid).status_code==200
    assert c.post(t,json={"items":[items[1]]}).status_code==422


def test_alerts(c,monkeypatch):
    p=profile(c,"teacher")
    when=schedule.now()+timedelta(hours=6)
    e={"kind":"Teaching task","title":"Prepare a worksheet","start":schedule.stamp(when)}
    assert c.post(p+"/schedule",json={"items":[e]}).status_code==200
    def events():
        return c.post(p+"/schedule/alerts").json()["items"]
    assert len(events())==1 and events()==[]
    monkeypatch.setattr(schedule,"now",lambda:when-timedelta(minutes=10))
    assert len(events())==1 and events()==[]
    assert "worksheet" in c.get(p+"/notifications").json()["items"][0]["text"]


def test_placement(c):
    p=profile(c,"interview")
    when=schedule.stamp(schedule.now()+timedelta(days=2))
    body={"role":"Data Analyst","start":when,"ratings":[{"name":"SQL","rating":1},{"name":"Python","rating":5}],"minutes":60}
    assert c.put(profile(c,"student")+"/placement",json=body).status_code==403
    assert "SQL" in c.post(p+"/placement/suggest",json={"role":body["role"]}).json()["skills"]
    plan=c.put(p+"/placement",json=body).json()
    assert [r["minutes"] for r in plan["ratings"]]==[50,10]
    assert plan["ratings"][0]["free"][1].startswith("https://")
    assert c.post(p+"/placement/lesson",json={"skill":"SQL"}).json()["level"]=="Foundations"
    assert c.post(p+"/placement/lesson",json={"skill":"Python"}).json()["level"]=="Quick review"
    assert c.post(p+"/placement/lesson",json={"skill":"Java"}).status_code==404
    assert len(c.get(p+"/interview").json()["skills"])==2
    assert c.get(p+"/schedule").json()["items"][0]["start"]==when
    for mode in ["HR","Technical"]:
        turns=[]
        for i in range(4):
            r=c.post(p+"/placement/round",json={"mode":mode,"turns":turns}).json()
            assert r["done"]==(i==3)
            assert r["feedback"] or i==0
            assert len(r["question"])>5 or i==3
            turns.append({"question":r["question"],"answer":"Some example"})
    assert c.get(p+"/interview/readiness").json()["history"]==[]


def test_ai_contract(c,monkeypatch):
    s=profile(c,"student")
    monkeypatch.setattr(llm,"configured",lambda:True)
    def generate(task,system,text,*a,**kw):
        assert kw["use_cache"] is False and "Demo" not in text
        if task=="plan_exams":
            return '{"events":[{"index":0,"marks":100,"lead_days":4}]}'
        return '{"summary":"Study guide","points":["one","two"],"tip":"read aloud","questions":[{"q":"What is a leaf?","key":"Test key"}]}'
    monkeypatch.setattr(llm,"chat",generate)
    n=note(c,s)
    assert n["source"]==llm.model_name()
    assert c.get(s+f'/studio/notes/{n["id"]}/paper').json()["questions"][0]["q"]=="What is a leaf?"
    day=schedule.now().date()+timedelta(days=10)
    preview=c.post(s+"/schedule/preview",json={"kind":"Midterm","text":f"Biology {day} 13:00"}).json()
    assert preview["items"][1]["marks"]==100 and preview["items"][0]["start"]==str(day)+"T13:00"
    monkeypatch.setattr(llm,"chat",lambda *a,**kw:"<b>bad reply</b>")
    assert note(c,s)["source"]=="Built-in guidance"
