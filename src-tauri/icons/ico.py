"""ICO files of the icon scripts, with every frame as it was drawn."""

from __future__ import annotations

from pathlib import Path

from PIL import Image


def write_ico(path: Path, frames: list[Image.Image]) -> None:
    largest, *others = sorted(frames, key=lambda frame: frame.width, reverse=True)
    largest.save(path, format="ICO", sizes=[frame.size for frame in frames], append_images=others)
