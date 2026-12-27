"""The time, in one place."""

import time
from datetime import UTC, date, datetime, timedelta


def now_ms() -> int:
    """Return the milliseconds since 1970."""
    return time.time_ns() // 1_000_000


def now_s() -> int:
    """Return the seconds since 1970, in which DynamoDB counts until when it keeps an item."""
    return now_ms() // 1000


def iso(ms: int) -> str:
    """Return a time as YYYY-MM-DDTHH:MM:SSZ."""
    return datetime.fromtimestamp(ms // 1000, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def now() -> str:
    """Return the time as it is stored and sent."""
    return iso(now_ms())


def today() -> date:
    """Return the day in UTC, which decides what is due and what is purged."""
    return datetime.fromtimestamp(now_ms() // 1000, UTC).date()


def day_in(days: int) -> str:
    """Return the day that is so many days away."""
    return (today() + timedelta(days=days)).isoformat()
