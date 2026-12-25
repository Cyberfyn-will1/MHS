"""Shared dashboard shell avoids duplicate account and appearance controls."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_theme_toggle_is_in_topbar_but_not_settings_menu():
    shell = (ROOT / "public" / "dashboard-shell.html").read_text(encoding="utf-8")
    assert 'data-theme-toggle' in shell
    settings = shell.split('id="settingsPop"', 1)[1].split('</div>', 1)[0]
    assert 'data-theme-set' not in settings


def test_sign_out_is_only_in_profile_menu():
    shell = (ROOT / "public" / "dashboard-shell.html").read_text(encoding="utf-8")
    assert 'data-signout' in shell
    assert 'class="side-out"' not in shell


def test_dashboard_footer_uses_2027():
    shell = (ROOT / "public" / "dashboard-shell.html").read_text(encoding="utf-8")
    assert '© 2027' in shell
    assert 'id="year">2026' not in shell
