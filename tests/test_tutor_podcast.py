"""Browser-native podcast mode contract for the Learning Tutor."""

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_tutor_page_exposes_accessible_podcast_controls():
    html = (ROOT / "public" / "tutor.html").read_text(encoding="utf-8")
    for control_id in (
        "podcastPlay",
        "podcastPause",
        "podcastStop",
        "podcastRate",
        "podcastVoice",
        "podcastTranscript",
    ):
        assert f'id="{control_id}"' in html
    assert 'aria-live="polite"' in html


def test_tutor_script_uses_browser_speech_and_handles_unsupported_browsers():
    script = (ROOT / "public" / "js" / "tutor.js").read_text(encoding="utf-8")
    assert "window.speechSynthesis" in script
    assert "SpeechSynthesisUtterance" in script
    assert ".getVoices()" in script
    assert ".pause()" in script
    assert ".resume()" in script
    assert ".cancel()" in script
    assert "not supported" in script.lower()
