"""What-if learning simulator for OriginTwin.

Answers questions like "what if I study 30 minutes a day?" or "what if I skip
Signals fundamentals?" by planning over the prerequisite graph with simple,
stated rules. Every result is labelled a prediction and lists its assumptions,
so the app never shows a simulated outcome as an observed one.

Pure functions over the pack and the twin's per-concept state:
    states = {concept_id: {"p_known": float, "mastered": bool}}
"""

import math
from datetime import date, timedelta

REVISION_SHARE = 0.20          # part of each day kept for spaced revision
BASE_MINUTES = 10              # lesson + explain-back + quiz floor for any unmastered concept
GAP_MINUTES = 40               # extra minutes for a concept the student does not know at all
TARGET_P = 0.95
MAX_DAYS_SHOWN = 21

ASSUMPTIONS = [
    f"Study time per concept = {BASE_MINUTES} + {GAP_MINUTES} x (0.95 - P(known)) minutes, rounded to 5.",
    f"{int(REVISION_SHARE * 100)}% of each day is kept for revision of earlier concepts.",
    "Concepts are learned prerequisites first (topological order of the knowledge graph).",
    "Estimates come from rules and the learner's P(known); they are not observed results.",
]


# --------------------------------------------------------------------------- #
# Graph helpers
# --------------------------------------------------------------------------- #
def topological_order(pack: dict) -> list[str]:
    """Kahn's algorithm. Ties keep the pack's order so plans are stable."""
    order_index = {c["id"]: i for i, c in enumerate(pack["concepts"])}
    indegree = {c["id"]: len(c["prerequisites"]) for c in pack["concepts"]}
    children: dict[str, list[str]] = {cid: [] for cid in indegree}
    for c in pack["concepts"]:
        for p in c["prerequisites"]:
            children[p].append(c["id"])
    ready = sorted([cid for cid, d in indegree.items() if d == 0], key=order_index.get)
    out = []
    while ready:
        cid = ready.pop(0)
        out.append(cid)
        for ch in children[cid]:
            indegree[ch] -= 1
            if indegree[ch] == 0:
                ready.append(ch)
                ready.sort(key=order_index.get)
    if len(out) != len(indegree):
        raise ValueError("Prerequisite graph has a cycle")
    return out


def descendants(pack: dict, concept_id: str) -> list[str]:
    """Every concept that depends on concept_id, directly or indirectly, in topological order."""
    found, frontier = set(), [concept_id]
    while frontier:
        cur = frontier.pop()
        for c in pack["concepts"]:
            if cur in c["prerequisites"] and c["id"] not in found:
                found.add(c["id"])
                frontier.append(c["id"])
    return [cid for cid in topological_order(pack) if cid in found]


# --------------------------------------------------------------------------- #
# Planning
# --------------------------------------------------------------------------- #
def minutes_needed(state: dict) -> int:
    if state.get("mastered"):
        return 0
    gap = max(0.0, TARGET_P - state.get("p_known", 0.0))
    return int(5 * round((BASE_MINUTES + GAP_MINUTES * gap) / 5))


def todo(pack: dict, states: dict, exclude: set[str] = frozenset()) -> list[tuple[str, int]]:
    return [(cid, minutes_needed(states.get(cid, {}))) for cid in topological_order(pack)
            if cid not in exclude and not states.get(cid, {}).get("mastered")]


def schedule(pack: dict, items: list[tuple[str, int]], daily_minutes: int, start: date, skip_days: int = 0) -> dict:
    """Fill days in order; a concept may continue on the next day. skip_days = missed sessions at the start."""
    usable = max(5, int(daily_minutes * (1 - REVISION_SHARE)))
    titles = pack["by_id"]
    days, day, left_today = [], start + timedelta(days=skip_days), usable
    current = {"date": day.isoformat(), "items": []}
    for cid, minutes in items:
        remaining = minutes
        while remaining > 0:
            if left_today == 0:
                days.append(current)
                day += timedelta(days=1)
                left_today = usable
                current = {"date": day.isoformat(), "items": []}
            chunk = min(remaining, left_today)
            current["items"].append({"concept": cid, "title": titles[cid]["title"], "minutes": chunk})
            remaining -= chunk
            left_today -= chunk
    if current["items"]:
        days.append(current)
    total = sum(m for _, m in items)
    finish = date.fromisoformat(days[-1]["date"]) if days else None
    return {"daily_minutes": daily_minutes, "study_minutes_per_day": usable, "total_minutes": total,
            "days_needed": len(days), "finish": finish.isoformat() if finish else None,
            "days": days[:MAX_DAYS_SHOWN], "more_days": max(0, len(days) - MAX_DAYS_SHOWN)}


def _summary(plan: dict, exam: date | None) -> dict:
    out = {k: plan[k] for k in ("daily_minutes", "total_minutes", "days_needed", "finish")}
    if exam and plan["finish"]:
        slack = (exam - date.fromisoformat(plan["finish"])).days
        out.update(feasible=slack >= 0, slack_days=slack)
    else:
        out.update(feasible=True, slack_days=None)
    return out


def _result(scenario: str, **body) -> dict:
    return {"scenario": scenario, "kind": "prediction", "assumptions": ASSUMPTIONS, **body}


# --------------------------------------------------------------------------- #
# Scenarios
# --------------------------------------------------------------------------- #
def what_if_daily_minutes(pack, states, today: date, exam: date | None, current_minutes: int, minutes: int) -> dict:
    items = todo(pack, states)
    base, new = schedule(pack, items, current_minutes, today), schedule(pack, items, minutes, today)
    return _result("daily_minutes", baseline=_summary(base, exam), outcome=_summary(new, exam), plan=new,
                   headline=_headline_minutes(new, exam, minutes))


def _headline_minutes(plan, exam, minutes):
    if not plan["finish"]:
        return "Every concept is already mastered."
    if exam is None:
        return f"At {minutes} min/day you would finish around {plan['finish']}."
    verdict = "before" if date.fromisoformat(plan["finish"]) <= exam else "after"
    return f"At {minutes} min/day you would finish around {plan['finish']}, {verdict} your exam."


def what_if_skip(pack, states, today, exam, current_minutes, concept_id: str) -> dict:
    if concept_id not in pack["by_id"]:
        raise KeyError(concept_id)
    blocked = [cid for cid in descendants(pack, concept_id) if not states.get(cid, {}).get("mastered")]
    excluded = {concept_id, *blocked}
    full = schedule(pack, todo(pack, states), current_minutes, today)
    reduced = schedule(pack, todo(pack, states, excluded), current_minutes, today)
    title = pack["by_id"][concept_id]["title"]
    return _result(
        "skip", concept=concept_id,
        affected=[{"id": cid, "title": pack["by_id"][cid]["title"]} for cid in blocked],
        minutes_saved=full["total_minutes"] - reduced["total_minutes"],
        coverage_after=f"{len(pack['concepts']) - len([c for c in excluded if not states.get(c, {}).get('mastered')])}"
                       f"/{len(pack['concepts'])} concepts reachable",
        baseline=_summary(full, exam), outcome=_summary(reduced, exam),
        headline=(f"Skipping {title} also blocks {len(blocked)} concept(s) that build on it."
                  if blocked else f"Nothing else depends on {title}."))


def what_if_days_left(pack, states, today, exam, current_minutes, days: int) -> dict:
    items = todo(pack, states)
    total = sum(m for _, m in items)
    usable_per_day = current_minutes * (1 - REVISION_SHARE)
    budget = int(days * usable_per_day)
    fits, cut, used = [], [], 0
    for cid, m in items:                       # prerequisites first, so a kept concept never misses its base
        if used + m <= budget and not cut:
            fits.append(cid)
            used += m
        else:
            cut.append(cid)
    needed_per_day = math.ceil(total / days / (1 - REVISION_SHARE)) if days > 0 else None
    by_id = pack["by_id"]
    return _result(
        "days_left", days=days, total_minutes=total, minutes_per_day_needed=needed_per_day,
        full_plan_feasible=not cut,
        priority_plan=[{"id": c, "title": by_id[c]["title"]} for c in fits],
        left_out=[{"id": c, "title": by_id[c]["title"]} for c in cut],
        headline=(f"All remaining concepts fit in {days} days at {current_minutes} min/day."
                  if not cut else
                  f"In {days} days at {current_minutes} min/day, {len(fits)} of {len(items)} remaining concepts fit. "
                  f"Covering all of them needs about {needed_per_day} min/day."))


def what_if_missed(pack, states, today, exam, current_minutes, missed: int) -> dict:
    items = todo(pack, states)
    base, late = schedule(pack, items, current_minutes, today), schedule(pack, items, current_minutes, today, missed)
    catch_up = None
    if base["finish"]:
        days_available = base["days_needed"]            # finish on the original date despite the missed days
        remaining_days = max(1, days_available - missed)
        catch_up = math.ceil(base["total_minutes"] / remaining_days / (1 - REVISION_SHARE))
    return _result("missed_sessions", missed=missed, baseline=_summary(base, exam), outcome=_summary(late, exam),
                   catch_up_minutes_per_day=catch_up, plan=late,
                   headline=(f"Missing {missed} session(s) moves your finish from {base['finish']} to {late['finish']}. "
                             f"About {catch_up} min/day would keep the original date."
                             if base["finish"] else "Every concept is already mastered."))


def what_if_order(pack, states, today, exam, current_minutes) -> dict:
    ranked = []
    for i, (cid, minutes) in enumerate(todo(pack, states), start=1):
        c, st = pack["by_id"][cid], states.get(cid, {})
        unlocks = [pack["by_id"][d]["title"] for d in descendants(pack, cid)]
        missing = [pack["by_id"][p]["title"] for p in c["prerequisites"] if not states.get(p, {}).get("mastered")]
        reason = (f"Needs {', '.join(missing)} first." if missing else
                  f"Foundation for {', '.join(unlocks[:2])}{'…' if len(unlocks) > 2 else ''}." if unlocks else
                  "Final concept on this path.")
        ranked.append({"rank": i, "id": cid, "title": c["title"], "p_known": st.get("p_known"),
                       "minutes": minutes, "ready": not missing, "reason": reason})
    first = next((r for r in ranked if r["ready"]), None)
    return _result("order", ranked=ranked,
                   headline=f"Start with {first['title']}." if first else "Every concept is already mastered.")


SCENARIOS = {
    "daily_minutes": what_if_daily_minutes, "skip": what_if_skip, "days_left": what_if_days_left,
    "missed_sessions": what_if_missed, "order": what_if_order,
}
