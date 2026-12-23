"""Free-trial entitlement rules shared by login and learner dashboards."""
from datetime import datetime, timezone
from math import ceil


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def trial_is_active(ends_at: datetime | None, now: datetime | None = None) -> bool:
    if not ends_at:
        return False
    current = _aware(now or datetime.now(timezone.utc))
    return _aware(ends_at) > current


def trial_days_remaining(ends_at: datetime | None, now: datetime | None = None) -> int:
    if not trial_is_active(ends_at, now):
        return 0
    current = _aware(now or datetime.now(timezone.utc))
    return max(0, ceil((_aware(ends_at) - current).total_seconds() / 86400))
