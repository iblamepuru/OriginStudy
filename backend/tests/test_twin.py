import os
import uuid

os.environ.setdefault("DATABASE_URL", "sqlite:///./test_twin.db")  # point at Postgres to test there

import pytest
from fastapi.testclient import TestClient

from app import edgesense, engine
from app.db import Base, engine as db_engine
from app.main import app


@pytest.fixture()
def client():
    Base.metadata.drop_all(db_engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(db_engine)


def learner(c):
    return c.post("/api/learners", json={"name": "Ravi", "role": "student", "language": "ta"}).json()["id"]


def test_pack_graph_is_valid():
    p = engine.load_pack()
    assert set(p["by_id"]) == {"sine_waves", "freq_amp", "signals", "sampling", "nyquist"}
    for c in p["concepts"]:
        for q in c["questions"]:
            assert len(q["options"]) == 4 and 0 <= q["answer"] <= 3


def test_origin_trace_on_demo_profile(client):
    lid = learner(client)
    client.post(f"/api/learners/{lid}/demo-seed")
    t = client.get(f"/api/learners/{lid}/trace/nyquist").json()
    assert t["teach_order"] == ["signals", "sampling", "nyquist"]
    assert t["first_gap"] == "signals"
    assert t["route"]["backend"] == "cpu"
    nodes = {n["id"]: n["status"] for n in client.get(f"/api/learners/{lid}/roadmap").json()["nodes"]}
    assert nodes == {"sine_waves": "mastered", "freq_amp": "mastered", "signals": "weak",
                     "sampling": "locked", "nyquist": "locked"}


def test_explain_scoring_partial_and_full():
    c = engine.load_pack()["by_id"]["nyquist"]
    weak = engine.score_explanation(c, "You sample the signal. If too slow you get aliasing.")
    assert weak["points"][0]["status"] == "missing" and weak["weakest"].startswith("Sample at least twice")
    full = engine.score_explanation(c, "Sample at least twice the highest frequency. Slower sampling causes aliasing. "
                                       "Then we can reconstruct the original signal.")
    assert full["score"] == 100 and full["weakest_covered"]
    mis = engine.score_explanation(c, "Sampling rate equal to the signal frequency is enough.")
    assert mis["misconceptions"]


def test_explain_is_idempotent_and_agent_escalates(client):
    lid = learner(client)
    client.post(f"/api/learners/{lid}/demo-seed")
    body = {"request_id": str(uuid.uuid4()), "concept": "signals", "transcript": "It is a wave."}
    first = client.post(f"/api/learners/{lid}/explain", json=body).json()
    again = client.post(f"/api/learners/{lid}/explain", json=body).json()
    assert first == again
    body2 = dict(body, transcript="Something else")
    assert client.post(f"/api/learners/{lid}/explain", json=body2).status_code == 409
    tools = []
    for _ in range(2):
        r = client.post(f"/api/learners/{lid}/explain",
                        json={"request_id": str(uuid.uuid4()), "concept": "signals", "transcript": "No idea."}).json()
        tools.append([a["tool"] for a in r["agent_actions"]])
    assert "change_method" in tools[0]
    assert "origin_trace_plan" in tools[1]
    pending = [a for a in client.get(f"/api/learners/{lid}/agent").json()["actions"] if a["status"] == "pending_approval"]
    assert client.post(f"/api/learners/{lid}/agent/{pending[0]['id']}", json={"accept": True}).json()["status"] == "accepted"
    assert client.get(f"/api/learners/{lid}/plan").json()["items"]


def test_mastery_needs_explain_quiz_and_unlocks_next(client):
    lid = learner(client)
    client.post(f"/api/learners/{lid}/demo-seed")
    good = "A signal varies with time and carries information. It can be continuous or discrete. " \
           "Signals are built by adding sine waves of different frequencies."
    r = client.post(f"/api/learners/{lid}/explain",
                    json={"request_id": str(uuid.uuid4()), "concept": "signals", "transcript": good}).json()
    assert r["result"]["score"] == 100 and not r["mastered"]          # still needs a hard question
    p = engine.load_pack()
    q = client.post(f"/api/learners/{lid}/quiz/signals").json()
    sid, question, levels = q["session_id"], q["question"], []
    while True:
        _, full = engine.find_question(p, question["id"])
        res = client.post(f"/api/learners/{lid}/quiz-answer",
                          json={"session_id": sid, "question_id": question["id"], "choice": full["answer"]}).json()
        if res["done"]:
            break
        levels.append(res["level"])
        question = res["question"]
    assert 3 in levels                                              # two right answers raised the level
    assert res["mastered"] and res["hard_correct"]
    assert "sampling" in res["unlocked"]
    assert any(a["tool"] == "suggest_next" for a in res["agent_actions"])


def test_wrong_answer_targets_misconception():
    c = engine.load_pack()["by_id"]["nyquist"]
    level, streak = engine.next_level(2, 0, False)
    assert level == 1
    q = engine.pick_question(c, level, {"ny2"}, "aliasing")
    assert q["tag"] == "aliasing"


def test_edgesense_routing():
    class S:
        battery, charging, thermal, online, npu_verified, free_mem_mb = 80, False, "none", True, False, 6000
    s = S()
    assert edgesense.route("origin_trace", s)[0] == "cpu"
    assert edgesense.route("explain_grading", s)[0] == "gpu"
    assert edgesense.route("lesson", s)[0] == "cloud"
    s.online = False
    assert edgesense.route("lesson", s)[0] == "gpu"
    assert edgesense.route("answer_sheet_grading", s)[0] == "queued"
    s.online, s.thermal = True, "severe"
    assert edgesense.route("explain_grading", s)[0] == "cloud"
    s.thermal, s.npu_verified = "none", True
    assert edgesense.route("tutor_reply", s)[0] == "npu"


def test_device_update_changes_routing(client):
    lid = learner(client)
    d = client.put(f"/api/learners/{lid}/device", json={"battery": 20, "charging": False, "thermal": "none",
                                                       "online": True, "npu_verified": False, "free_mem_mb": 6000}).json()
    row = next(r for r in d["routing"] if r["task"] == "explain_grading")
    assert row["backend"] == "cloud" and "battery" in row["reason"]
    assert client.get(f"/api/learners/{lid}/inference").status_code == 200
