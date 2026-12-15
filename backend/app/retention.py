"""Retention estimator for OriginTwin: a simple forgetting curve per concept.

    R(t) = exp(-t / S)

t is the number of days since the last successful recall and S is the memory
stability in days. S starts at 1 day after the first success, grows by
GROWTH after each later success (spaced at least MIN_GAP_HOURS apart, so
cramming does not count), and halves after a failed recall.

A revision is due when R falls to REVIEW_AT, i.e. t* = S * ln(1 / REVIEW_AT).

This is a deliberately simple, explainable model (Ebbinghaus-style decay with
SM-2-like stability growth). It is an ESTIMATE: delayed revision tests are the
observations that correct it.
"""

import math
from datetime import datetime, timedelta

FIRST_STABILITY_DAYS = 1.0
GROWTH = 2.5
LAPSE_FACTOR = 0.5
MAX_STABILITY_DAYS = 180.0
MIN_GAP_HOURS = 12
REVIEW_AT = 0.80


def stability(recalls: list[tuple[datetime, bool]]) -> tuple[float | None, datetime | None]:
    """Replay (time, success) recalls in time order. Returns (S in days, last success time)."""
    s, last_success = None, None
    for at, ok in sorted(recalls, key=lambda r: r[0]):
        if ok:
            if s is None:
                s = FIRST_STABILITY_DAYS
            elif last_success is None or at - last_success >= timedelta(hours=MIN_GAP_HOURS):
                s = min(MAX_STABILITY_DAYS, s * GROWTH)
            last_success = at
        elif s is not None:
            s = max(FIRST_STABILITY_DAYS, s * LAPSE_FACTOR)
    return s, last_success


def estimate(recalls: list[tuple[datetime, bool]], now: datetime) -> dict:
    s, last = stability(recalls)
    if s is None:
        return {"retention": None, "stability_days": None, "next_review": None, "due": False,
                "note": "Not recalled successfully yet"}
    days = max(0.0, (now - last).total_seconds() / 86400)
    r = math.exp(-days / s)
    review_at = last + timedelta(days=s * math.log(1 / REVIEW_AT))
    return {"retention": round(r, 3), "stability_days": round(s, 2), "next_review": review_at.isoformat(),
            "due": r <= REVIEW_AT, "note": "Estimate from a forgetting curve"}


def retention_at(recalls: list[tuple[datetime, bool]], when: datetime) -> float | None:
    """R at a future (or past) moment, used by the what-if simulator."""
    s, last = stability([r for r in recalls if r[0] <= when])
    if s is None:
        return None
    return math.exp(-max(0.0, (when - last).total_seconds() / 86400) / s)
