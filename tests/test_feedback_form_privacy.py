from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_feedback_form_does_not_prefill_personal_contact_information():
    source = (ROOT / "public" / "feedback.html").read_text(encoding="utf-8")
    assert 'value="willnewtgangster@gmail.com"' not in source
    assert 'type="email"' in source


def test_feedback_form_supports_rating_and_area_without_requiring_identity():
    source = (ROOT / "public" / "feedback.html").read_text(encoding="utf-8")
    assert 'id="rating"' in source
    assert 'id="area"' in source
    assert 'id="fullName"' in source
    assert 'id="email"' in source
    assert 'id="fullName" name="fullName" required' not in source
