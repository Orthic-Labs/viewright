"""Generate ViewRight platform icons from the approved dark V mark.

The source art is ``_source.png``: the production dark tile with the blue V mark.
Do not redraw it here; this script only creates the platform-required sizes.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

from ico import write_ico


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_source.png"


def load_source() -> Image.Image:
    src = Image.open(SOURCE).convert("RGBA")
    if src.size != (1024, 1024):
        src = src.resize((1024, 1024), Image.Resampling.LANCZOS)
    return src


def save_resized(src: Image.Image, name: str, size: int) -> None:
    out = ROOT / name
    out.parent.mkdir(parents=True, exist_ok=True)
    src.resize((size, size), Image.Resampling.LANCZOS).save(out)


def save_ico(src: Image.Image, path: Path, sizes: list[tuple[int, int]]) -> None:
    write_ico(path, [src.resize(size, Image.Resampling.LANCZOS) for size in sizes])


def save_all() -> None:
    src = load_source()
    save_resized(src, "icon.png", 512)
    save_resized(src, "32x32.png", 32)
    save_resized(src, "128x128.png", 128)
    save_resized(src, "128x128@2x.png", 256)

    ico_sizes = [
        (16, 16),
        (20, 20),
        (24, 24),
        (32, 32),
        (40, 40),
        (48, 48),
        (64, 64),
        (128, 128),
        (256, 256),
    ]
    save_ico(src, ROOT / "icon.ico", ico_sizes)
    src.save(ROOT / "icon.icns", format="ICNS")

    print("wrote ViewRight icon assets from", SOURCE)


if __name__ == "__main__":
    save_all()
