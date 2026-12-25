"""Tutor layout and automatic progress contracts."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_podcast_sidebar_is_open_by_default_and_collapsible():
    html = (ROOT / "public" / "tutor.html").read_text(encoding="utf-8")
    assert '<details id="podcastDetails" open>' in html
    assert "<summary>🎧 Listen to this lesson</summary>" in html


def test_manual_milestone_form_is_removed():
    html = (ROOT / "public" / "tutor.html").read_text(encoding="utf-8")
    assert 'id="saveMilestone"' not in html
    assert "Record a milestone" not in html


def test_lesson_start_is_recorded_automatically():
    script = (ROOT / "public" / "js" / "tutor.js").read_text(encoding="utf-8")
    assert "async function recordLessonStarted()" in script
    assert "milestone_key:'lesson_started'" in script
    assert "recordLessonStarted();" in script
    assert "applyLearnerClass();" in script
