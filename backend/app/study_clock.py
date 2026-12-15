"""One calendar for the entire cohort, even when the host runs on UTC."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

INDIA = ZoneInfo("Asia/Kolkata")


def today_ist() -> date:
    return datetime.now(INDIA).date()
