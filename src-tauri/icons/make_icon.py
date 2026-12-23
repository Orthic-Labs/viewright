"""Generate ViewRight platform icons from the approved dark V mark.

The source art is ``_source.png``: the production dark tile with the blue V mark.
Do not redraw it here; this script only creates the platform-required sizes.
"""

from __future__ import annotations

from pathlib import Path
from struct import pack
from io import BytesIO

from PIL import Image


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
    images: list[bytes] = []
    for size in sizes:
        frame = src.resize(size, Image.Resampling.LANCZOS)
        data = BytesIO()
        frame.save(data, format="PNG")
        images.append(data.getvalue())

    offset = 6 + (16 * len(images))
    entries = []
    for (width, height), data in zip(sizes, images):
        entries.append(
            pack(
                "<BBBBHHII",
                0 if width == 256 else width,
                0 if height == 256 else height,
                0,
                0,
                1,
                32,
                len(data),
                offset,
            )
        )
        offset += len(data)

    path.write_bytes(pack("<HHH", 0, 1, len(images)) + b"".join(entries) + b"".join(images))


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
