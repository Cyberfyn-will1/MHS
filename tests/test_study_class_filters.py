"""Study catalogue defaults to learner class and remains alphabetically ordered."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_study_catalogue_uses_assigned_class_when_no_filter_is_selected():
    script = (ROOT / "public" / "js" / "study.js").read_text(encoding="utf-8")
    assert "params.get('class') || state.user.class || ''" in script


def test_summary_subject_catalogue_is_alphabetical_and_descriptive():
    script = (ROOT / "public" / "js" / "study.js").read_text(encoding="utf-8")
    assert "list.sort(function (a, b)" in script
    assert "Summaries by subject" in script
    assert "worked examples and practice" in script
