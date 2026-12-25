"""MHS sample learner avatars are original local SVG assets."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_six_original_sample_profile_illustrations_exist():
    assets = ROOT / "public" / "images" / "profile-samples"
    files = sorted(assets.glob("learner-*.svg"))
    assert len(files) == 6
    for asset in files:
        content = asset.read_text(encoding="utf-8")
        assert "<svg" in content
        assert "Original illustrated profile placeholder" in content
