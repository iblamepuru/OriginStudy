"""Tests for OriginTwin: knowledge tracing, retention, what-if simulation, interventions, API."""

import math
import os
import uuid
from datetime import date, datetime, timedelta, timezone

os.environ.setdefault("DATABASE_URL", "sqlite:///./test_twin.db")

import pytest
from fastapi.testclient import TestClient

from app import engine, intervention_evaluator as iv, knowledge_tracing as kt, learning_simulator as sim, retention
from app.db import Base, engine as db_engine
from app.main import app

T0 = datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc)


@pytest.fixture()
def client():
    Base.metadata.drop_all(db_engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(db_engine)


def rid():
    return uuid.uuid4().hex


# --------------------------------------------------------------------------- #
# Bayesian Knowledge Tracing
# --------------------------------------------------------------------------- #
def test_bkt_posterior_matches_formula():
    prm = kt.BKTParams(p_init=0.3, p_learn=0.1, p_guess=0.25, p_slip=0.1)
    p = 0.4
    right = p * 0.9 / (p * 0.9 + 0.6 * 0.25)
    wrong = p * 0.1 / (p * 0.1 + 0.6 * 0.75)
    assert math.isclose(kt.posterior(p, True, prm), right)
    assert math.isclose(kt.posterior(p, False, prm), wrong)
    assert math.isclose(kt.step(p, True, prm), right + (1 - right) * 0.1)


def test_bkt_direction_and_convergence():
    assert kt.step(0.3, True) > 0.3 > kt.posterior(0.3, False)
    assert kt.trace([True] * 8)[-1] > 0.95
    assert kt.trace([False] * 8)[-1] < 0.3
    assert kt.estimate([])["confidence"] == "no evidence"
    assert kt.estimate([True, True])["confidence"] == "insufficient evidence"
    assert kt.estimate([True] * 10)["confidence"] == "high"


def test_bkt_rejects_bad_parameters():
    with pytest.raises(ValueError):
        kt.BKTParams(p_guess=0.6, p_slip=0.5)
    with pytest.raises(ValueError):
        kt.BKTParams(p_learn=0)


def test_explain_mapping_ignores_middle_band():
    assert kt.explain_as_observation(85) is True
    assert kt.explain_as_observation(30) is False
    assert kt.explain_as_observation(65) is None


# --------------------------------------------------------------------------- #
# Retention
# --------------------------------------------------------------------------- #
def test_retention_needs_a_success():
    assert retention.estimate([], T0)["retention"] is None
    assert retention.estimate([(T0, False)], T0)["retention"] is None


def test_retention_decay_and_review_time():
    est = retention.estimate([(T0, True)], T0)
    assert est["retention"] == 1.0 and est["stability_days"] == 1.0
    review = datetime.fromisoformat(est["next_review"])
    assert abs((review - T0).total_seconds() / 86400 - math.log(1 / 0.8)) < 1e-6
    later = retention.estimate([(T0, True)], T0 + timedelta(days=1))
    assert math.isclose(later["retention"], round(math.exp(-1), 3)) and later["due"]


def test_spacing_grows_stability_cramming_does_not_and_lapse_halves():
    spaced = [(T0, True), (T0 + timedelta(days=1), True), (T0 + timedelta(days=3), True)]
    crammed = [(T0, True), (T0 + timedelta(hours=1), True), (T0 + timedelta(hours=2), True)]
    assert retention.stability(spaced)[0] == pytest.approx(1 * 2.5 * 2.5)
    assert retention.stability(crammed)[0] == pytest.approx(1.0)
    lapse = spaced + [(T0 + timedelta(days=4), False)]
    assert retention.stability(lapse)[0] == pytest.approx(6.25 / 2)


# --------------------------------------------------------------------------- #
# What-if simulator
# --------------------------------------------------------------------------- #
PACK = engine.load_pack()
DEMO = {"sine_waves": {"p_known": 0.97, "mastered": True}, "freq_amp": {"p_known": 0.9, "mastered": True},
        "signals": {"p_known": 0.5, "mastered": False}, "sampling": {"p_known": 0.3, "mastered": False},
        "nyquist": {"p_known": 0.2, "mastered": False}}
TODAY = date(2026, 12, 11)


def test_topological_order_and_descendants():
    order = sim.topological_order(PACK)
    for c in PACK["concepts"]:
        for p in c["prerequisites"]:
            assert order.index(p) < order.index(c["id"])
    assert sim.descendants(PACK, "signals") == ["sampling", "nyquist"]
    assert sim.descendants(PACK, "nyquist") == []


def test_topological_order_detects_cycle():
    bad = {"concepts": [{"id": "a", "prerequisites": ["b"]}, {"id": "b", "prerequisites": ["a"]}]}
    with pytest.raises(ValueError):
        sim.topological_order(bad)


def test_more_minutes_finish_no_later():
    r = sim.what_if_daily_minutes(PACK, DEMO, TODAY, TODAY + timedelta(days=60), 20, 60)
    assert r["kind"] == "prediction" and r["assumptions"]
    assert r["outcome"]["finish"] <= r["baseline"]["finish"]
    planned = [i["concept"] for d in r["plan"]["days"] for i in d["items"]]
    assert planned[0] == "signals" and "sine_waves" not in planned


def test_skip_blocks_dependents():
    r = sim.what_if_skip(PACK, DEMO, TODAY, None, 30, "signals")
    assert [a["id"] for a in r["affected"]] == ["sampling", "nyquist"]
    assert r["minutes_saved"] > 0 and r["outcome"]["total_minutes"] == 0


def test_days_left_keeps_prerequisites_first():
    r = sim.what_if_days_left(PACK, DEMO, TODAY, None, 20, days=3)
    assert not r["full_plan_feasible"]
    kept = [c["id"] for c in r["priority_plan"]]
    assert kept == sim.topological_order(PACK)[2:2 + len(kept)]          # an unbroken prefix of the todo list
    assert r["minutes_per_day_needed"] > 20


def test_missed_sessions_delay_finish():
    r = sim.what_if_missed(PACK, DEMO, TODAY, None, 30, missed=2)
    base, late = date.fromisoformat(r["baseline"]["finish"]), date.fromisoformat(r["outcome"]["finish"])
    assert (late - base).days == 2 and r["catch_up_minutes_per_day"] > 30


def test_order_ranks_ready_concept_first():
    r = sim.what_if_order(PACK, DEMO, TODAY, None, 30)
    assert r["ranked"][0]["id"] == "signals" and r["ranked"][0]["ready"]
    assert not r["ranked"][1]["ready"]


# --------------------------------------------------------------------------- #
# Intervention evaluator
# --------------------------------------------------------------------------- #
def test_gap_restricts_recommendation_to_prerequisite_plans():
    r = iv.evaluate(PACK, "nyquist", 20, "signals", [])
    rec = next(s for s in r["strategies"] if s["recommended"])
    assert rec["includes_prerequisites"] and r["first_gap"] == "signals"
    assert all(s["basis"] == "rule-based estimate" for s in r["strategies"])


def test_no_gap_has_no_prerequisite_strategy_and_simulation_only_when_available():
    sig = {s["id"] for s in iv.evaluate(PACK, "signals", 40, None, [])["strategies"]}
    assert "prerequisite" not in sig and "simulation" not in sig       # signals has no simulation
    samp = {s["id"] for s in iv.evaluate(PACK, "sampling", 30, None, [])["strategies"]}
    assert "simulation" in samp


def test_observed_gains_personalize_the_estimate():
    events = []
    for i, gain in enumerate([40, 50]):
        t = T0 + timedelta(days=i)
        events += [{"id": 2 * i, "kind": "simulation", "concept": "sampling", "method": "simulation",
                    "score_before": 20, "at": t, "source": "simulation"},
                   {"id": 2 * i + 1, "kind": "explain", "concept": "sampling", "score": 20 + gain,
                    "at": t + timedelta(minutes=5), "source": "explain"}]
    r = iv.evaluate(PACK, "sampling", 30, None, events)
    row = next(s for s in r["strategies"] if s["id"] == "simulation")
    assert row["observations"] == 2 and row["basis"].startswith("personalized")
    assert row["expected_gain"] == pytest.approx((3 * 22 + 90) / 5, abs=0.1)
    assert iv.best_method(events, ["simulation", "lesson"]) == "simulation"
    assert iv.best_method(events[:2], ["simulation"]) is None             # one observation is not enough


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #
def demo_learner(c):
    lid = c.post("/api/learners", json={"name": "Ravi", "role": "student", "language": "ta",
                                        "exam_date": str(date.today() + timedelta(days=58))}).json()["id"]
    c.post(f"/api/learners/{lid}/demo-seed")
    return lid


def test_twin_from_demo_profile(client):
    lid = demo_learner(client)
    t = client.get(f"/api/learners/{lid}/twin").json()
    by = {x["id"]: x for x in t["concepts"]}
    assert t["version"] == 1 and t["demo_data"]
    assert by["sine_waves"]["estimate"]["p_known"] > by["signals"]["estimate"]["p_known"] > by["nyquist"]["estimate"]["p_known"]
    assert by["signals"]["observed"]["mastery"] == 40 and by["signals"]["estimate"]["confidence"] == "low"
    assert t["summary"]["weakest_prerequisite"]["id"] == "signals"
    assert t["summary"]["coverage"] == {"mastered": 2, "total": 5, "kind": "observed"}
    assert t["summary"]["readiness"]["kind"] == "estimate"
    assert "personality" in t["excluded_by_design"]
    client.post(f"/api/learners/{lid}/demo-seed")                         # re-seeding does not duplicate demo events
    t2 = client.get(f"/api/learners/{lid}/twin").json()
    assert {x["id"]: x["estimate"]["observations"] for x in t2["concepts"]}["signals"] == 4


def test_prediction_is_compared_with_observed_result(client):
    lid = demo_learner(client)
    opts = client.get(f"/api/learners/{lid}/twin/interventions/signals").json()
    assert opts["recommended"] and opts["kind"] == "prediction"
    pred = client.post(f"/api/learners/{lid}/twin/interventions/signals", json={"strategy": "direct"}).json()
    assert pred["observed"] is None and pred["baseline"] == 40
    text = ("A signal is a quantity that varies with time and carries information. A continuous-time signal has a "
            "value at every instant; a discrete-time signal only at separate instants. Signals are built by adding "
            "sine waves of different frequencies.")
    client.post(f"/api/learners/{lid}/explain", json={"request_id": rid(), "concept": "signals", "transcript": text})
    tl = client.get(f"/api/learners/{lid}/twin/timeline").json()
    done = tl["predictions"][0]
    assert done["observed"] is not None and done["error"] == done["observed"] - done["predicted"]
    assert tl["versions"][0]["version"] == 2 and any(ch["field"] == "mastery" for ch in tl["versions"][0]["changes"])
    assert any(e["kind"] == "explain" for e in tl["events"])
    assert client.get(f"/api/learners/{lid}/plan").json()["items"]


def test_idempotent_explain_records_one_event(client):
    lid = demo_learner(client)
    body = {"request_id": rid(), "concept": "signals", "transcript": "A signal changes with time."}
    client.post(f"/api/learners/{lid}/explain", json=body)
    client.post(f"/api/learners/{lid}/explain", json=body)
    events = client.get(f"/api/learners/{lid}/twin/timeline").json()["events"]
    assert sum(e["kind"] == "explain" for e in events) == 1


def test_simulate_endpoints_and_settings(client):
    lid = demo_learner(client)
    url = f"/api/learners/{lid}/twin/simulate"
    for body in [{"scenario": "daily_minutes", "minutes": 60}, {"scenario": "skip", "concept": "signals"},
                 {"scenario": "days_left", "days": 3}, {"scenario": "missed_sessions", "missed": 2},
                 {"scenario": "order"}]:
        r = client.post(url, json=body)
        assert r.status_code == 200, (body, r.text)
        assert r.json()["kind"] == "prediction" and r.json()["headline"]
    assert client.post(url, json={"scenario": "skip"}).status_code == 422
    assert client.post(url, json={"scenario": "skip", "concept": "nope"}).status_code == 404
    assert client.put(f"/api/learners/{lid}/twin/settings", json={"daily_minutes": 45}).json()["daily_minutes"] == 45
    assert client.post(f"/api/learners/{lid}/twin/interventions/signals", json={"strategy": "simulation"}).status_code == 400


def test_lesson_and_simulation_activity_are_recorded(client):
    lid = demo_learner(client)
    client.get(f"/api/learners/{lid}/lesson/sampling?method=analogy")
    client.post(f"/api/learners/{lid}/twin/activity", json={"concept": "sampling", "kind": "simulation"})
    kinds = [e["kind"] for e in client.get(f"/api/learners/{lid}/twin/timeline").json()["events"]]
    assert kinds[:2] == ["simulation", "lesson"]


# --------------------------------------------------------------------------- #
# Tamil / Tanglish explain-back and agent fix
# --------------------------------------------------------------------------- #
def test_tamil_and_tanglish_explanations_are_scored():
    ny = PACK["by_id"]["nyquist"]
    tamil = ("சிக்னலின் அதிகபட்ச அதிர்வெண்ணை விட இரண்டு மடங்கு வேகத்தில் சாம்பிள் செய்யணும். "
             "இல்லனா அலியாசிங் வரும். அப்போ தான் அசல் சிக்னலை திரும்ப பெற முடியும்.")
    tanglish = ("Signal-oda highest frequency-ku rendu madangu speed-la sample pannanum. "
                "Illana aliasing varum, appo dhaan original signal-a thirumba pera mudiyum.")
    for text in (tamil, tanglish):
        r = engine.score_explanation(ny, text)
        assert r["score"] == 100, (text, r["points"])
        assert all(p["quote"] for p in r["points"])
    partial = engine.score_explanation(ny, "இரண்டு மடங்கு வேகத்தில் சாம்பிள் செய்யணும்.")
    assert 0 < partial["score"] < 100


def test_verify_improvement_compares_with_latest_low_score(client):
    lid = demo_learner(client)
    url = f"/api/learners/{lid}/explain"
    client.post(url, json={"request_id": rid(), "concept": "signals", "transcript": "A signal changes."})
    client.post(url, json={"request_id": rid(), "concept": "signals",
                           "transcript": "A signal varies with time and carries information. It can be continuous or discrete."})
    full = ("A signal is a quantity that varies with time and carries information. A continuous-time signal has a "
            "value at every instant; a discrete-time signal only at separate instants. Signals are built by adding "
            "sine waves of different frequencies.")
    r = client.post(url, json={"request_id": rid(), "concept": "signals", "transcript": full}).json()
    scores = [a for a in client.get(f"/api/learners/{lid}/agent").json()["actions"] if a["tool"] == "verify_improvement"]
    assert scores, r["agent_actions"]
    detail = scores[0]["detail"]
    assert detail["after"] == 100 and detail["before"] not in (None, detail["after"])
    first_low = engine.score_explanation(PACK["by_id"]["signals"], "A signal changes.")["score"]
    assert detail["before"] != first_low                     # compares with the latest low score, not the oldest
