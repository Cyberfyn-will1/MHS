"""MHS sample learner avatars are original local SVG assets and used as fallbacks."""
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


def test_shared_profile_uses_local_sample_avatar_without_a_photo():
    script = (ROOT / "public" / "js" / "app-shell.js").read_text(encoding="utf-8")
    assert "function avatarPath(user)" in script
    assert "/images/profile-samples/learner-01.svg" in script
    assert "renderAvatar(el, user)" in script
