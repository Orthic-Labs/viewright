"""Generate ViewRight platform icons from the approved glass-book raster.

The source art is ``_source.png``: a transparent, no-tile open book/check icon.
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
    save_resized(src, "64x64.png", 64)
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

    for name, size in {
        "StoreLogo.png": 50,
        "Square30x30Logo.png": 30,
        "Square44x44Logo.png": 44,
        "Square71x71Logo.png": 71,
        "Square89x89Logo.png": 89,
        "Square107x107Logo.png": 107,
        "Square142x142Logo.png": 142,
        "Square150x150Logo.png": 150,
        "Square284x284Logo.png": 284,
        "Square310x310Logo.png": 310,
    }.items():
        save_resized(src, name, size)

    ios_sizes = {
        "AppIcon-20x20@1x.png": 20,
        "AppIcon-20x20@2x.png": 40,
        "AppIcon-20x20@2x-1.png": 40,
        "AppIcon-20x20@3x.png": 60,
        "AppIcon-29x29@1x.png": 29,
        "AppIcon-29x29@2x.png": 58,
        "AppIcon-29x29@2x-1.png": 58,
        "AppIcon-29x29@3x.png": 87,
        "AppIcon-40x40@1x.png": 40,
        "AppIcon-40x40@2x.png": 80,
        "AppIcon-40x40@2x-1.png": 80,
        "AppIcon-40x40@3x.png": 120,
        "AppIcon-60x60@2x.png": 120,
        "AppIcon-60x60@3x.png": 180,
        "AppIcon-76x76@1x.png": 76,
        "AppIcon-76x76@2x.png": 152,
        "AppIcon-83.5x83.5@2x.png": 167,
        "AppIcon-512@2x.png": 1024,
    }
    for name, size in ios_sizes.items():
        save_resized(src, f"ios/{name}", size)

    android_sizes = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, size in android_sizes.items():
        for name in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            save_resized(src, f"android/{folder}/{name}", size)

    print("wrote ViewRight icon assets from", SOURCE)


if __name__ == "__main__":
    save_all()
