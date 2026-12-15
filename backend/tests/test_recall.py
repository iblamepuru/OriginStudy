from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import recall
from app.db import Base, engine
from app.main import app


@pytest.fixture
def client(monkeypatch):
    Base.metadata.drop_all(engine)
    monkeypatch.setattr(recall, "today_ist", lambda: date(2026, 12, 13))
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


def profile(c, target="neet-ug", role="student"):
    r = c.post("/api/learners", json={"name":"Example", "language":"en", "role":role,
                                     "profile":{"exam_target":target} if role == "student" else {}})
    return "/api/learners/" + r.json()["id"]


def submit(c, path, state, ok=True, confident=True):
    item = state["next"]
    key = recall.questions()[item["topic"]]["answer"]
    body = {"topic": item["topic"], "question": item["question"]["id"], "day": state["day"],
            "choice": key if ok else (key + 1) % 4, "confident": confident}
    response = c.post(path+"/recall",json=body)
    assert response.status_code == 200, response.text
    return body, response.json()


def test_recall_day_and_replay(client):
    c = client
    a = profile(c)
    url = a + "/recall"
    s = c.get(url).json()
    assert s["next"]["subject"]=="Biology" and "answer" not in s["next"]["question"]
    assert len(s["week"]) == 7
    body, res = submit(c,a,s,False)
    assert res["review"]["after"] < res["review"]["before"]
    assert res["review"]["due"]=="2026-12-14"
    assert c.post(url,json={**body,"choice":0}).json()==res
    assert c.post(url,json={**body,"day":"2026-12-12"}).status_code==409
    assert c.post(url,json={**body,"choice":4}).status_code==422
    assert c.post(url,json={**body,"question":"fake"}).status_code==409
    _, res = submit(c,a,res["session"],True,False)
    assert res["review"]["due"]=="2026-12-14"
    _, res = submit(c,a,res["session"])
    assert res["review"]["due"]=="2026-12-16"
    assert res["session"]["next"] is None and res["session"]["week"][-1]["count"]==3
    assert c.post(url,json={**body,"topic":"nyquist"}).status_code==409
    assert len(c.get(profile(c)+"/recall").json()["done"])==0
    lessons=c.get(a+"/library").json()["lessons"]
    topic=next(l for l in lessons if l["id"]==body["topic"])
    assert topic["estimate"]["observations"]==1 and all("result" not in q for q in topic["questions"])


def test_tracks_and_protection(client):
    c=client
    for target in recall.tracks.BY_ID:
        s=c.get(profile(c,target)+"/recall").json()
        lesson=recall.engine.study_pack()["by_id"][s["next"]["topic"]]
        assert target=="gate-ece" or lesson["subject"] in recall.tracks.subjects(target)
    for role in ["teacher","interview"]:
        assert c.get(profile(c,role=role)+"/recall").status_code==403
    assert len(recall.questions())==47
    for topic,q in recall.questions().items():
        assert q["q"] not in [item["q"] for item in recall.engine.study_pack()["by_id"][topic]["questions"]]


def test_review_rotation_and_spacing(client,monkeypatch):
    c=client
    p=profile(c)
    _, result=submit(c,p,c.get(p+"/recall").json(),False,True)
    start=date(2026,12,13)
    for offset, interval in [(1,3),(4,7),(11,14),(25,14)]:
        day=start+timedelta(days=offset)
        monkeypatch.setattr(recall,"today_ist",lambda:day)
        s=c.get(p+"/recall").json()
        cur=s["next"]
        last=result["review"]
        assert cur["topic"]==last["topic"] and cur["question"]["id"]!=last["question"]["id"]
        if offset==1:
            assert "confident" in cur["reason"]
        qs=[recall.questions()[cur["topic"]],*recall.engine.study_pack()["by_id"][cur["topic"]]["questions"]]
        key=next(q["answer"] for q in qs if q["id"]==cur["question"]["id"])
        result=c.post(p+"/recall",json={"topic":cur["topic"],"question":cur["question"]["id"],"day":s["day"],
                                         "choice":key,"confident":True}).json()
        assert result["review"]["due"]==(day+timedelta(days=interval)).isoformat()


def test_class_gap_and_coach(client,monkeypatch):
    c=client
    t=profile(c,role="teacher")
    s=profile(c,"commerce")
    room=c.post(t+"/classes",json={"name":"Science"}).json()
    c.post(s+"/classes/join",json={"code":room["join_code"]})
    stem=f"/classes/{room['id']}/tickets"
    ticket=c.post(t+stem,json={"topic":"photosynthesis"}).json()
    c.post(s+stem+f"/{ticket['id']}/reply",json={"answers":[1,0],"confident":[True,False]})
    state=c.get(s+"/recall").json()
    assert state["next"]["topic"]=="photosynthesis" and "confident" in state["next"]["reason"]
    path="/recall/2026-12-13/photosynthesis/coach"
    assert c.post(s+path).status_code==404
    _, result=submit(c,s,state)
    assert result["review"]["observations"]==1
    assert c.post(profile(c)+path).status_code==404
    from app import llm
    monkeypatch.setattr(llm,"configured",lambda:True)
    monkeypatch.setattr(llm,"chat",lambda *a,**k:"<script>bad</script>")
    assert c.post(s+path).json()["source"]=="Study notes"
    monkeypatch.setattr(llm,"chat",lambda *a,**k:"Try the example.")
    assert c.post(s+path).json()["text"]=="Try the example."
