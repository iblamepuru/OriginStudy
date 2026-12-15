"""Reminder policy: local notifications always; WhatsApp only when every rule allows it.

WhatsApp rules (from the plan): opt-in only, guardian consent for minors, at most one
nudge a day, quiet hours, STOP works, and only with internet (otherwise queued).
The twin never sends: it writes what the cloud backend would send through the
WhatsApp Business Platform with an approved template, labelled "simulated".
"""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Kolkata")
TEMPLATES = {
    "skipped_topic": "Hi {name}, you planned {topic} for today and it is still waiting. Ten minutes now keeps your plan on track. Reply STOP to unsubscribe.",
    "streak_break": "Hi {name}, your {days}-day study streak ended yesterday. One short quiz today starts a new one. Reply STOP to unsubscribe.",
    "revision_due": "Hi {name}, time to revise {topic}: a 5-minute review now helps you remember it for the exam. Reply STOP to unsubscribe.",
}


def in_quiet_hours(now: datetime, start: int, end: int) -> bool:
    h = now.astimezone(TZ).hour
    return (start <= h or h < end) if start > end else (start <= h < end)


def quiet_end(now: datetime, end: int) -> datetime:
    local = now.astimezone(TZ)
    target = datetime.combine(local.date(), time(end), TZ)
    return target if target > local else target + timedelta(days=1)


def whatsapp_decision(settings, now: datetime, online: bool, today: date) -> tuple[str, str]:
    """Returns (status, reason). Status is one of: skip, blocked, scheduled_quiet_hours, queued_offline, simulated_sent."""
    if settings is None or not settings.whatsapp_opt_in or not settings.phone:
        return "skip", "WhatsApp not opted in"
    if settings.stopped:
        return "blocked", "The learner replied STOP"
    if settings.is_minor and not settings.guardian_consent:
        return "blocked", "Guardian consent is required for a minor"
    if settings.last_whatsapp == today:
        return "skip", "Already sent one nudge today"
    if not online:
        return "queued_offline", "Offline: queued until the phone is online"
    if in_quiet_hours(now, settings.quiet_start, settings.quiet_end):
        return "scheduled_quiet_hours", f"Quiet hours: scheduled for {settings.quiet_end}:00"
    return "simulated_sent", "Would be sent with an approved template (simulated: no WhatsApp credentials in the twin)"


def inbound(settings, text: str) -> str:
    word = text.strip().upper()
    if word in ("STOP", "UNSUBSCRIBE"):
        settings.stopped = True
        return "Unsubscribed. No more WhatsApp reminders."
    if word == "START":
        if not settings.whatsapp_opt_in:
            return "Opt in from the app first."
        settings.stopped = False
        return "Reminders are back on."
    return "Reply STOP to unsubscribe or START to resume."
