"""Tests for the teacher insights and interview extensions."""

import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import career, engine, reminders
from app.db import Base, engine as db_engine
from app.main import app
from app.routes_insights import analyse

TODAY = datetime.now(reminders.TZ).date()


@pytest.fixture()
def c():
    Base.metadata.drop_all(db_engine)
    with TestClient(app) as client:
        yield client
    Base.metadata.drop_all(db_engine)


def make(c, role="student", **extra):
    r = c.post("/api/learners", json={"name": extra.pop("name", role.title()), "role": role, "language": "en", **extra})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def classroom(c, n_students=3, demo_first=True):
    t = make(c, "teacher", name="Meena")
    cls = c.post(f"/api/learners/{t}/classes", json={"name": "ECE 3A"}).json()
    studs = []
    for i in range(n_students):
        s = make(c, name=f"S{i}")
        if demo_first and i == 0:
            c.post(f"/api/learners/{s}/demo-seed")
        c.post(f"/api/learners/{s}/classes/join", json={"code": cls["join_code"]})
        studs.append(s)
    return t, cls, studs


# --------------------------------------------------------------------------- #
# Teacher
# --------------------------------------------------------------------------- #
def test_insights_root_cause_groups(c):
    t, cls, studs = classroom(c)
    r = c.get(f"/api/learners/{t}/classes/{cls['id']}/insights").json()
    assert r["students"] == 3
    chain = {x["id"]: x for x in r["chain"]}
    assert [s["name"] for s in chain["signals"]["students"]] == ["S0"]      # demo student first needs Signals
    assert len(chain["sine_waves"]["students"]) == 2                         # new students start at the base
    assert "2 of 3 students first need Sine waves" in r["headline"]
    assert len(r["matrix"]["rows"]) == 3 and len(r["matrix"]["concepts"]) == 5


def test_misconceptions_aggregate(c):
    t, cls, studs = classroom(c, 2, demo_first=False)
    for s in studs:
        c.post(f"/api/learners/{s}/explain", json={"request_id": uuid.uuid4().hex, "concept": "sine_waves",
                                                   "transcript": "A sine wave is a square wave with sharp corners."})
    r = c.get(f"/api/learners/{t}/classes/{cls['id']}/insights").json()
    assert all(isinstance(m["students"], list) for m in r["misconceptions"])


def test_group_assignment_visible_only_to_group(c):
    t, cls, (a, b, _) = classroom(c)
    post = c.post(f"/api/learners/{t}/classes/{cls['id']}/groups/assign",
                  json={"concept": "signals", "learner_ids": [a], "title": "Rebuild signals"}).json()
    assert post["group"] == ["S0"]
    seen_a = [p["title"] for p in c.get(f"/api/learners/{a}/classes/{cls['id']}").json()["posts"]]
    seen_b = [p["title"] for p in c.get(f"/api/learners/{b}/classes/{cls['id']}").json()["posts"]]
    assert "Rebuild signals" in seen_a and "Rebuild signals" not in seen_b
    teacher_view = c.get(f"/api/learners/{t}/classes/{cls['id']}").json()["posts"]
    assert teacher_view[0]["group"] == ["S0"]
    outsider = make(c)
    bad = c.post(f"/api/learners/{t}/classes/{cls['id']}/groups/assign",
                 json={"concept": "signals", "learner_ids": [outsider], "title": "x"})
    assert bad.status_code == 422


def test_early_warning_and_nudge(c):
    t, cls, (a, b, _) = classroom(c)
    for txt in ["A signal varies with time and carries information. It is continuous or discrete.",
                "A signal varies with time.", "Signal."]:
        c.post(f"/api/learners/{a}/explain", json={"request_id": uuid.uuid4().hex, "concept": "signals", "transcript": txt})
    rows = {r["name"]: r for r in c.get(f"/api/learners/{t}/classes/{cls['id']}/early-warning").json()["students"]}
    assert any(s["kind"] == "falling" for s in rows["S0"]["signals"]) and rows["S0"]["level"] == "act"
    assert rows["S1"]["signals"][0]["kind"] == "inactive"
    r = c.post(f"/api/learners/{t}/classes/{cls['id']}/students/{b}/nudge", json={}).json()
    assert r["sent"]
    assert c.post(f"/api/learners/{t}/classes/{cls['id']}/students/{b}/nudge", json={}).status_code == 409
    assert any("checked in" in n["text"] for n in c.get(f"/api/learners/{b}/notifications").json()["items"])


def test_item_analysis_math():
    qs = [{"id": f"q{i}", "q": "?", "options": ["a", "b", "c", "d"], "answer": 0, "tag": "t", "difficulty": 1} for i in range(3)]
    subs = ([{"answers": {"q0": 0, "q1": 0, "q2": 0}}] * 3 + [{"answers": {"q0": 0, "q1": 1, "q2": 1}}] * 3)
    r = analyse(qs, subs)
    q0, q1, q2 = r["items"]
    assert q0["p_correct"] == 1.0 and any("Very easy" in f for f in q0["flags"])
    assert q1["p_correct"] == 0.5 and q1["discrimination"] == 1.0          # only the top scorers got it right
    assert q1["common_wrong"]["option"] == "b" and q1["common_wrong"]["count"] == 3
    # q0 has no variance; q1 and q2 move together, so KR-20 = 3/2 * (1 - 0.5/1) = 0.75
    assert r["kr20"] == 0.75 and r["submitted"] == 6
    flat = analyse(qs, [{"answers": {"q0": 0, "q1": 0, "q2": 1}}] * 6)
    assert flat["kr20"] is None                                              # every total equal: undefined


def test_item_analysis_endpoint(c):
    t, cls, studs = classroom(c)
    test = c.post(f"/api/learners/{t}/classes/{cls['id']}/posts", json={"kind": "test", "title": "Unit", "concept": "nyquist"}).json()
    for i, s in enumerate(studs):
        qs = c.get(f"/api/learners/{s}/classes/{cls['id']}/tests/{test['id']}").json()["questions"]
        c.post(f"/api/learners/{s}/classes/{cls['id']}/tests/{test['id']}", json={"answers": {q["id"]: i % 4 for q in qs}})
    r = c.get(f"/api/learners/{t}/classes/{cls['id']}/tests/{test['id']}/analysis").json()
    assert r["submitted"] == 3 and len(r["items"]) == 5 and r["kr20"] is None     # too few for KR-20
    assert all(sum(it["choices"]) == 3 for it in r["items"])


def test_guardian_report_requires_consent(c):
    t, cls, (a, _, _) = classroom(c)
    rep = c.get(f"/api/learners/{t}/classes/{cls['id']}/students/{a}/report").json()
    assert rep["student"] == "S0" and rep["next_focus"] == "Signals fundamentals" and rep["demo_data"]
    assert any("Mastered" in line for line in rep["summary"])
    url = f"/api/learners/{t}/classes/{cls['id']}/students/{a}/report/send"
    assert c.post(url, json={"guardian_phone": "+919876543210", "consent": False}).status_code == 422
    sent = c.post(url, json={"guardian_phone": "+919876543210", "consent": True}).json()
    assert sent["status"] == "simulated_sent" and "S0" in sent["text"]


def test_grading_agreement(c):
    t = make(c, "teacher")
    for final in (10, 2):
        sheet = c.post(f"/api/learners/{t}/grading", json={"student_name": "A", "concept": "nyquist", "max_marks": 10,
                                                           "answer_text": "Sample at least twice the highest frequency."}).json()
        c.post(f"/api/learners/{t}/grading/{sheet['id']}/approve", json={"final": final})
    ag = c.get(f"/api/learners/{t}/grading").json()["agreement"]
    assert ag["approved"] == 2 and 0 <= ag["within_10pct"] <= 100


def test_placement_cell(c):
    t = make(c, "teacher")
    cls = c.post(f"/api/learners/{t}/classes", json={"name": "Placement 2027"}).json()
    i = make(c, "interview", name="Arjun", profile={"target_job": "Embedded engineer"})
    assert c.post(f"/api/learners/{i}/classes/join", json={"code": cls["join_code"]}).status_code == 200
    job = c.get(f"/api/learners/{i}/interview").json()["sample_jobs"][0]["text"]
    c.post(f"/api/learners/{i}/interview/job", json={"text": job})
    p = c.get(f"/api/learners/{t}/classes/{cls['id']}/placement").json()
    assert p["candidates"][0]["name"] == "Arjun" and p["candidates"][0]["readiness"] == 0
    assert any(g["skill"] == "Embedded C" and g["untested"] == 1 for g in p["cohort_skills"])


# --------------------------------------------------------------------------- #
# Interview
# --------------------------------------------------------------------------- #
def test_delivery_analysis():
    d = career.delivery("Um, so basically I, um, think we did it. Matlab we kind of fixed the bug, you know.", 6)
    words = {f["word"] for f in d["fillers"]}
    assert {"um", "basically", "matlab", "kind of", "you know"} <= words
    assert d["wpm"] is not None and d["tips"]
    clean = career.delivery("I like Python because it is readable.")
    assert not any(f["word"] == "like" for f in clean["fillers"])
    assert "personality" not in d["note"].lower()


def test_mock_follow_up_and_hr(c):
    i = make(c, "interview")
    r = c.post(f"/api/learners/{i}/interview/mock/embedded_c",
               json={"transcript": "The compiler may optimise the value into a register.", "seconds": 8}).json()
    fu = r["follow_up"]
    assert fu and fu["point_id"] in ("outside", "reread") and r["delivery"]["wpm"]
    ans = c.post(f"/api/learners/{i}/interview/mock/embedded_c/follow-up",
                 json={"point_id": "outside", "transcript": "An interrupt or hardware register can change it outside normal flow."}).json()
    assert ans["result"]["score"] == 100
    hr = c.get(f"/api/learners/{i}/interview/hr").json()["questions"]
    assert {q["id"] for q in hr} >= {"hr_ctc", "hr_notice", "hr_relocate"}
    s = c.post(f"/api/learners/{i}/interview/hr/hr_notice",
               json={"transcript": "My notice period is 60 days. I can negotiate an early release and will complete my handover."}).json()
    assert s["result"]["score"] == 100
    assert c.get(f"/api/learners/{i}/interview/hr").json()["questions"][2]["last_score"] == 100


def test_resume_match(c):
    i = make(c, "interview")
    assert c.post(f"/api/learners/{i}/interview/resume", json={"resume": "x" * 40}).status_code == 422
    job = c.get(f"/api/learners/{i}/interview").json()["sample_jobs"][0]["text"]
    c.post(f"/api/learners/{i}/interview/job", json={"text": job})
    cv = ("Skills: Embedded C, Python\n"
          "- Built a temperature logger on an STM32 microcontroller in embedded C sampling 8 sensors at 100 Hz\n"
          "- Responsible for testing the team website\n")
    r = c.post(f"/api/learners/{i}/interview/resume", json={"resume": cv}).json()
    m = {x["id"]: x for x in r["matched"]}
    assert m["embedded_c"]["evidence"] == "shown"
    assert any(x["id"] == "signal_processing" for x in r["missing"])
    weak = next(b for b in r["bullets"] if "Responsible" in b["line"])
    assert not weak["ok"] and any("responsible for" in s for s in weak["issues"])


def test_star_stories_and_matching(c):
    i = make(c, "interview")
    story = {"title": "Fixing the demo", "situation": "Two days before our final year project demo the robot kept resetting.",
             "task": "I had to find the cause before the review.",
             "action": "I debugged the power supply with a multimeter, found the motor drew too much current, and I added a "
                       "separate regulator while my teammate rewired the board.",
             "result": "The robot ran for 40 minutes without a reset and we passed the review."}
    s = c.post(f"/api/learners/{i}/interview/stories", json=story).json()
    assert "problem_solving" in s["competencies"] and s["check"]["complete"]
    thin = c.post(f"/api/learners/{i}/interview/stories", json={"title": "Thin", "action": "We did it."}).json()
    assert not thin["check"]["complete"]
    lst = c.get(f"/api/learners/{i}/interview/stories").json()
    assert "problem_solving" in lst["coverage"]["covered"]
    m = c.post(f"/api/learners/{i}/interview/stories/match", json={"question": "Tell me about a bug you had to fix under a deadline."}).json()
    assert m["stories"][0]["title"] == "Fixing the demo"
    assert c.delete(f"/api/learners/{i}/interview/stories/{thin['id']}").json()["deleted"]


def test_readiness(c):
    i = make(c, "interview")
    job = c.get(f"/api/learners/{i}/interview").json()["sample_jobs"][0]["text"]
    c.post(f"/api/learners/{i}/interview/job", json={"text": job})
    r0 = c.get(f"/api/learners/{i}/interview/readiness").json()
    assert r0["readiness"]["value"] == 0 and r0["next"]["why"] == "not practised yet"
    qs = c.get(f"/api/learners/{i}/interview/quiz/embedded_c").json()["questions"]
    c.post(f"/api/learners/{i}/interview/quiz/embedded_c", json={"answers": {q["id"]: 1 for q in qs}})
    c.post(f"/api/learners/{i}/interview/mock/embedded_c", json={"transcript": "The compiler may optimise it into a register."})
    r1 = c.get(f"/api/learners/{i}/interview/readiness").json()
    assert r1["readiness"]["value"] > 0 and len(r1["history"]) == 1
    assert "not a prediction" in r1["readiness"]["note"]


def test_new_packs_are_checksummed():
    assert len(engine.load_hr()["questions"]) == 7
    assert all(k.get("follow_up") for s in engine.load_skills()["skills"] for k in s["mock"]["key_points"])


def test_exit_ticket_access_and_confidence(c):
    t, room, (a, b) = classroom(c, 2, False)
    def base(uid):
        return f"/api/learners/{uid}/classes/{room['id']}/tickets"
    content = c.get(f"/api/learners/{t}/exit-topics").json()["topics"]
    assert len(content) == 47 and all(len(s["questions"]) == 2 for s in content)
    assert c.get(f"/api/learners/{a}/exit-topics").status_code == 403
    assert c.get(base(make(c))).status_code == 404
    assert c.get(base(make(c,"teacher"))).status_code == 404
    assert c.post(base(a), json={"topic":"photosynthesis"}).status_code == 403
    assert c.post(base(t), json={"topic":"unknown"}).status_code == 404
    ticket = c.post(base(t), json={"topic":"photosynthesis"}).json()["id"]
    stem = f"/{ticket}"
    student = c.get(base(a)).json()["items"][0]
    assert "answer" not in student["questions"][0] and "review" not in student
    keys = [q["answer"] for q in c.get(base(t)).json()["items"][0]["questions"]]
    body = {"answers":[(keys[0]+1)%4,keys[1]],"confident":[True,False]}
    assert c.post(base(a)+stem+"/reply", json={**body,"answers":[4,0]}).status_code == 422
    assert c.post(base(a)+stem+"/reply", json=body).status_code == 200
    assert c.post(base(a)+stem+"/reply", json=body).status_code == 409
    assert c.get(base(a)).json()["items"][0]["review"][0]["answer"] == keys[0]
    assert "review" not in c.get(base(b)).json()["items"][0]
    report = c.get(base(t)).json()
    item = report["items"][0]
    assert report["students"] == 2 and item["count"] == 1
    assert item["questions"][0]["confident_misses"] == 1
    assert item["questions"][1]["unsure_correct"] == 1
    assert a not in str(item)
    assert c.post(base(a)+stem+"/close").status_code == 403
    assert c.post(base(t)+stem+"/close").json()["closed"]
    assert c.post(base(b)+stem+"/reply", json=body).status_code == 409


def test_panel_history_and_reference_only_drill(c,monkeypatch):
    from app import llm
    path = "/api/learners/"+make(c,"interview")
    other = "/api/learners/"+make(c,"interview")
    assert c.get("/api/learners/"+make(c)+"/panel").status_code == 403
    assert c.get(path+"/panel").json()["suggested"]=="communication"
    c.put(path+"/interview/skills",json={"skills":["python","sql"]})
    c.post(path+"/interview/quiz/sql",json={"answers":{}})
    assert c.get(path+"/panel").json()["suggested"]=="sql"
    ans={"text":"I am studying engineering and my private detail is TEST_SECRET_38.","elapsed":45}
    post={"answers":[ans,ans,ans],"skill":"sql","request_id":"panel-run-1"}
    assert c.post(path+"/panel",json={**post,"skill":"missing"}).status_code==404
    assert c.post(path+"/panel",json={**post,"answers":[ans]}).status_code==422
    body=c.post(path+"/panel",json=post).json()
    assert len(body["review"])==3 and "TEST_SECRET_38" not in str(body)
    assert body["score"]==round(sum(i["score"] for i in body["review"])/3)
    assert c.post(path+"/panel",json=post).json()==body
    assert c.post(path+"/panel",json={**post,"request_id":"panel-run-2"}).json()["id"]!=body["id"]
    history=next(s for s in c.get(path+"/panel").json()["options"] if s["id"]=="sql")["history"]
    assert len(history)==2 and "TEST_SECRET_38" not in str(history)
    url=f"/panel/{body['id']}/drill"
    assert c.post(other+url).status_code==404
    def model(*args,**kwargs):
        assert "TEST_SECRET_38" not in str(args)
        return "<script>invalid</script>"
    monkeypatch.setattr(llm,"chat",model)
    assert c.post(path+url).json()["source"]=="Practice rubric"
    monkeypatch.setattr(llm,"chat",lambda *a,**kw:"Practise one clear example.")
    assert c.post(path+url).json()["source"]==llm.model_name()
    assert not c.get(path+"/interview/readiness").json()["history"]
