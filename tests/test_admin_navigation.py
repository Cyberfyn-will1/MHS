"""Admin navigation and account controls must respect hidden state."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_admin_more_menu_hidden_state_is_not_overridden_by_grid_css():
    css = (ROOT / "public" / "style.css").read_text(encoding="utf-8")
    assert ".menu-more[hidden]" in css
    assert "display: none !important" in css


def test_admin_logout_is_an_accessible_icon_control_and_footer_is_2027():
    html = (ROOT / "public" / "admin.html").read_text(encoding="utf-8")
    assert 'aria-label="Sign out"' in html
    assert "Logout</button>" not in html
    assert "© 2027" in html


def test_admin_settings_do_not_duplicate_theme_controls():
    html = (ROOT / "public" / "admin.html").read_text(encoding="utf-8")
    assert 'data-admin-theme=' not in html
