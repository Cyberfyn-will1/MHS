"""Build the Mengo badge icons used by every page.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Purpose: The school badge is supplied as a JPEG. Browsers prefer PNG and ICO,
         so this script makes square, padded copies once and writes them to
         public/images/brand/. It never changes the source image.

Run: python scripts/make_brand_assets.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

BASE = Path(__file__).resolve().parent.parent
SOURCE = BASE / "public" / "mengo badge.jpg"
OUT_DIR = BASE / "public" / "images" / "brand"
SIZES = {"badge-512.png": 512, "badge-192.png": 192, "badge-180.png": 180, "badge-32.png": 32}


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Badge source not found: {SOURCE}")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    image = Image.open(SOURCE).convert("RGBA")
    # Pad to a square on white so the badge keeps its shape in round icons.
    side = max(image.size)
    canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
    canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2), image)

    for name, size in SIZES.items():
        canvas.resize((size, size), Image.LANCZOS).save(OUT_DIR / name, optimize=True)

    ico = OUT_DIR / "mengo-badge.ico"
    canvas.save(ico, sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    print(f"Brand icons written to {OUT_DIR.relative_to(BASE)}")


if __name__ == "__main__":
    main()
