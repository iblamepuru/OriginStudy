"""Intervention evaluator for OriginTwin.

Compares the learning strategies EduPath could use for one concept before it
assigns one. Each strategy gets an expected mastery gain:

    expected = (K * prior + n * observed_mean) / (K + n)

prior         a rule-based estimate (below), depending on whether Origin Trace
              found a missing prerequisite and whether the concept has a simulation
observed_mean the average gain this learner actually showed after that kind of
              activity, n the number of such observations, K = PRIOR_WEIGHT

With no history the estimate is the rule; as evidence accumulates it becomes
personal. Every row says which of the two it is.

Events are plain dicts (see learner_twin.event_dict):
    {"kind": "lesson"|"simulation"|"explain"|"quiz"|"answer", "concept", "method",
     "score", "score_before", "at", ...}
"""

PRIOR_WEIGHT = 3

STRATEGIES = {
    "direct":       {"label": "Direct explanation", "minutes": 10, "methods": ["lesson"],
                     "description": "Teach this concept directly."},
    "prerequisite": {"label": "Prerequisite learning", "minutes": 20, "methods": [],
                     "description": "Rebuild the missing prerequisite first, then return."},
    "simulation":   {"label": "Interactive simulation", "minutes": 15, "methods": ["simulation"],
                     "description": "Learn by changing values and watching the result."},
    "voice":        {"label": "Voice explain-back", "minutes": 15, "methods": ["explain_practice"],
                     "description": "Explain it aloud in your own language, then fix the weakest point."},
    "combined":     {"label": "Combined intervention", "minutes": 30, "methods": [],
                     "description": "Prerequisites, simulation, explain-back and an adaptive quiz."},
}

TEACHING_METHODS = {
    "lesson": "Plain lesson", "analogy": "Analogy", "step_by_step": "Step by step",
    "memory_trick": "Memory trick", "simulation": "Simulation", "explain_practice": "Explain-back practice",
}

ASSESSMENTS = {"explain", "quiz"}
ACTIVITIES = {"lesson", "simulation"}


def _prior(strategy: str, has_gap: bool, has_sim: bool) -> float | None:
    """Rule-based expected gain in mastery points. None = not applicable."""
    if strategy == "direct":
        return 5 if has_gap else 20
    if strategy == "prerequisite":
        return 30 if has_gap else None
    if strategy == "simulation":
        return (10 if has_gap else 22) if has_sim else None
    if strategy == "voice":
        return 8 if has_gap else 18
    if strategy == "combined":
        return 38 if has_gap else 32
    return None


def method_gains(events: list[dict]) -> dict[str, list[float]]:
    """Observed gains per teaching method.

    lesson / simulation: next assessment on the same concept minus the mastery
    score recorded when the activity started.
    explain_practice: change between consecutive explain-backs on a concept.
    """
    gains: dict[str, list[float]] = {}
    ordered = sorted(events, key=lambda e: (e["at"], e.get("id", 0)))
    for i, e in enumerate(ordered):
        if e["kind"] in ACTIVITIES and e.get("score_before") is not None:
            nxt = next((x for x in ordered[i + 1:] if x["concept"] == e["concept"]
                        and (x["kind"] in ASSESSMENTS or x["kind"] in ACTIVITIES)), None)
            if nxt and nxt["kind"] in ASSESSMENTS and nxt.get("score") is not None:
                method = e.get("method") or e["kind"]
                gains.setdefault(method, []).append(nxt["score"] - e["score_before"])
    last_explain: dict[str, int] = {}
    for e in ordered:
        if e["kind"] == "explain" and e.get("score") is not None and e.get("source") != "demo":
            if e["concept"] in last_explain:
                gains.setdefault("explain_practice", []).append(e["score"] - last_explain[e["concept"]])
            last_explain[e["concept"]] = e["score"]
    return gains


def method_effectiveness(events: list[dict]) -> list[dict]:
    """'Which teaching method works best for me?' Observed only; empty rows say so."""
    gains = method_gains(events)
    rows = []
    for m, label in TEACHING_METHODS.items():
        g = gains.get(m, [])
        rows.append({"method": m, "label": label, "observations": len(g),
                     "mean_gain": round(sum(g) / len(g), 1) if g else None})
    rows.sort(key=lambda r: (r["mean_gain"] is None, -(r["mean_gain"] or 0)))
    return rows


def best_method(events: list[dict], candidates: list[str], min_observations: int = 2) -> str | None:
    """The candidate with the highest observed mean gain, if it has enough evidence."""
    gains = method_gains(events)
    scored = [(sum(gains[m]) / len(gains[m]), m) for m in candidates if len(gains.get(m, [])) >= min_observations]
    return max(scored)[1] if scored else None


def evaluate(pack: dict, concept_id: str, current_score: int, first_gap: str | None, events: list[dict]) -> dict:
    concept = pack["by_id"][concept_id]
    has_gap = first_gap is not None and first_gap != concept_id
    has_sim = bool(concept.get("simulation"))
    gains = method_gains(events)
    headroom = max(0, 100 - (current_score or 0))
    rows = []
    for sid, spec in STRATEGIES.items():
        prior = _prior(sid, has_gap, has_sim)
        if prior is None:
            continue
        observed = [g for m in spec["methods"] for g in gains.get(m, [])]
        n = len(observed)
        expected = (PRIOR_WEIGHT * prior + sum(observed)) / (PRIOR_WEIGHT + n) if n else prior
        expected = max(0.0, min(float(headroom), expected))
        minutes = spec["minutes"] + (10 if sid == "combined" and has_gap else 0)
        rows.append({
            "id": sid, "label": spec["label"], "description": spec["description"], "minutes": minutes,
            "prior_gain": prior, "observations": n,
            "observed_mean_gain": round(sum(observed) / n, 1) if n else None,
            "expected_gain": round(expected, 1), "predicted_after": round(min(100, (current_score or 0) + expected)),
            "gain_per_10_min": round(10 * expected / minutes, 2),
            "basis": f"personalized from {n} observation(s)" if n else "rule-based estimate",
            "includes_prerequisites": sid in ("prerequisite", "combined"),
        })
    pool = [r for r in rows if r["includes_prerequisites"]] if has_gap else rows
    best = max(pool, key=lambda r: (r["gain_per_10_min"], r["expected_gain"])) if pool else None
    gap_title = pack["by_id"][first_gap]["title"] if has_gap else None
    reason = (f"Origin Trace found a missing prerequisite ({gap_title}), so only plans that rebuild it are recommended."
              if has_gap else "Highest expected gain per 10 minutes of study.")
    for r in rows:
        r["recommended"] = best is not None and r["id"] == best["id"]
    return {"concept": concept_id, "title": concept["title"], "current_score": current_score,
            "first_gap": first_gap if has_gap else None, "first_gap_title": gap_title,
            "strategies": rows, "recommended": best["id"] if best else None, "reason": reason,
            "kind": "prediction"}
