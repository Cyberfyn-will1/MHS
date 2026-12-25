"""Nightly portal schedule uses Kampala wall-clock time consistently."""
from datetime import datetime, timezone

from mhs.services import wellbeing


def test_wind_down_begins_at_2240_kampala(monkeypatch):
    monkeypatch.setenv('CURFEW_ENABLED', '1')
    state = wellbeing.status(datetime(2026, 12, 25, 22, 40))
    assert state["phase"] == "wind_down"
    assert state["minutes_left"] == 30
    assert "10:40 PM" in state["message"]


def test_portal_closes_at_2310_and_reopens_at_0400(monkeypatch):
    monkeypatch.setenv('CURFEW_ENABLED', '1')
    closed = wellbeing.status(datetime(2026, 12, 25, 23, 10))
    assert closed["phase"] == "closed"
    assert closed["reopen_at"].startswith("2026-12-26T04:00:00")
    still_closed = wellbeing.status(datetime(2026, 12, 26, 3, 59))
    assert still_closed["phase"] == "closed"
    open_again = wellbeing.status(datetime(2026, 12, 26, 4, 0))
    assert open_again["phase"] == "open"


def test_aware_utc_timestamp_is_converted_to_kampala_time(monkeypatch):
    monkeypatch.setenv('CURFEW_ENABLED', '1')
    # 19:40 UTC is 22:40 in Kampala (UTC+3).
    state = wellbeing.status(datetime(2026, 12, 25, 19, 40, tzinfo=timezone.utc))
    assert state["phase"] == "wind_down"
    assert state["minutes_left"] == 30
