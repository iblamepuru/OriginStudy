"""Exam Mentor rules: streaks with a weekly freeze, the 365-day heatmap, and Bronze/Silver/Gold levels.

A day counts for the streak with at least STREAK_MINUTES of study or one completed quiz.
One missed day per ISO week is covered by a freeze, which keeps the streak alive without adding to it.
"""

from datetime import date, timedelta

STREAK_MINUTES = 20
LEVELS = [("gold", 95), ("silver", 80), ("bronze", 60)]


def qualifies(day: date, minutes: dict[date, int], quiz_days: set[date]) -> bool:
    return minutes.get(day, 0) >= STREAK_MINUTES or day in quiz_days


def streak(minutes: dict[date, int], quiz_days: set[date], today: date) -> dict:
    active = [d for d, m in minutes.items() if m > 0] + list(quiz_days)
    today_done = qualifies(today, minutes, quiz_days)
    if not active:
        return {"current": 0, "longest": 0, "today_done": False, "freezes_used": []}
    first = min(active)
    day = today if today_done else today - timedelta(days=1)    # an unfinished today does not break the streak
    count, used, pending, weeks = 0, [], [], set()
    while day >= first:
        if qualifies(day, minutes, quiz_days):
            count += 1
            used += pending                # a freeze only counts once a studied day sits before it
            pending = []
        else:
            week = day.isocalendar()[:2]
            if week in weeks:
                break
            weeks.add(week)
            pending.append(day.isoformat())
        day -= timedelta(days=1)
    return {"current": count, "longest": max(count, longest(minutes, quiz_days, first, today)),
            "today_done": today_done, "freezes_used": used}


def longest(minutes: dict[date, int], quiz_days: set[date], first: date, today: date) -> int:
    best = run = 0
    weeks: set = set()
    day = first
    while day <= today:
        if qualifies(day, minutes, quiz_days):
            run += 1
            best = max(best, run)
        elif day != today:
            week = day.isocalendar()[:2]
            if run > 0 and week not in weeks:
                weeks.add(week)            # freeze keeps the run alive
            else:
                run, weeks = 0, set()
        day += timedelta(days=1)
    return best


def heatmap(minutes: dict[date, int], today: date, days: int = 365) -> list[dict]:
    start = today - timedelta(days=days - 1)
    return [{"date": (start + timedelta(days=i)).isoformat(), "minutes": minutes.get(start + timedelta(days=i), 0)}
            for i in range(days)]


def level(score: int | None) -> str | None:
    if score is None:
        return None
    return next((name for name, cut in LEVELS if score >= cut), None)
