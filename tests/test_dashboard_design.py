"""Dashboard shell design contracts.

These tests guard the shared shell used by every role dashboard.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_dashboard_has_accessible_secondary_navigation():
    shell = (ROOT / "public" / "dashboard-shell.html").read_text(encoding="utf-8")
    assert 'aria-label="More navigation"' in shell
    assert 'data-more-toggle' in shell
    assert 'id="moreNavigation"' in shell


def test_dashboard_shell_keeps_settings_and_profile_in_topbar():
    shell = (ROOT / "public" / "dashboard-shell.html").read_text(encoding="utf-8")
    topbar = shell.split('<div class="shell">', 1)[0]
    assert 'aria-label="Settings"' in topbar
    assert 'aria-label="Your profile"' in topbar


def test_all_role_dashboards_stay_within_eight_primary_panels():
    from mhs.roles import ROLES

    for role, definition in ROLES.items():
        assert len(definition["cards"]) <= 8, role
