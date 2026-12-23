"""Regression contracts for the admin console navigation and compact account views."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_admin_menu_handlers_are_bound_during_boot():
    source = (ROOT / "public" / "admin.js").read_text(encoding="utf-8")
    boot = source.split("function bootAdmin()", 1)[1]
    assert "setupMenuHandlers();" in boot


def test_admin_account_tables_have_filters_and_short_lists():
    source = (ROOT / "public" / "admin.js").read_text(encoding="utf-8")
    users = source.split("async function loadUsers()", 1)[1].split("\nasync function ", 1)[0]
    assert "id=\"userSearch\"" in users
    assert "id=\"userTypeFilter\"" in users
    assert "id=\"userStatusFilter\"" in users
    assert "data-show-all" in users
    assert "slice(0, 8)" in users


def test_admin_console_has_settings_and_about_controls():
    source = (ROOT / "public" / "admin.html").read_text(encoding="utf-8")
    assert 'aria-label="Settings"' in source
    assert 'data-about-toggle' in source
    assert 'data-view="more"' in source
