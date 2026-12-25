"""Admin header and certificate route must not expose duplicate or dead controls."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_admin_has_one_signout_control_outside_settings():
    html = (ROOT / "public" / "admin.html").read_text(encoding="utf-8")
    assert html.count('aria-label="Sign out"') == 1
    settings = html.split('id="admin-settings-menu"', 1)[1].split("</div>", 1)[0]
    assert 'aria-label="Sign out"' not in settings


def test_certificate_menu_routes_to_the_real_manager_not_a_disabled_stub():
    source = (ROOT / "public" / "admin.js").read_text(encoding="utf-8")
    assert "case 'certificate-manager':" in source
    assert "case 'certificates':" not in source
    assert "Certificate management is temporarily disabled." not in source
