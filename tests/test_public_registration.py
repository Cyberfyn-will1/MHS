"""Public registration and trial entitlement regression tests."""
from datetime import datetime, timedelta, timezone

from mhs.services.trials import trial_is_active, trial_days_remaining


def test_trial_is_active_until_expiry():
    now = datetime(2026, 12, 23, tzinfo=timezone.utc)
    assert trial_is_active(now + timedelta(days=14), now)
    assert not trial_is_active(now, now)


def test_trial_days_remaining_rounds_up_and_never_goes_negative():
    now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
    assert trial_days_remaining(now + timedelta(hours=25), now) == 2
    assert trial_days_remaining(now - timedelta(days=1), now) == 0


def test_public_registration_is_student_only_and_has_guardian_gate():
    from mhs.api.auth_api import _registration_age_allowed
    assert _registration_age_allowed("2000-01-01", None, False)[0]
    assert not _registration_age_allowed("2012-01-01", None, False)[0]
    assert not _registration_age_allowed("2012-01-01", "guardian@example.com", False)[0]
    assert _registration_age_allowed("2012-01-01", "guardian@example.com", True)[0]


def test_tutor_milestone_contract_is_limited_to_known_phases_and_keys():
    from mhs.api.tutor_api import MILESTONES, PHASES
    assert PHASES == {"foundation", "practice", "mastery"}
    assert "mastery_checked" in MILESTONES
    assert "arbitrary_admin_role" not in PHASES
