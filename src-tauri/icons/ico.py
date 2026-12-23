"""The one ICO writer of the icon scripts: PNG frames in the order given."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from struct import pack

from PIL import Image


def write_ico(path: Path, frames: list[Image.Image]) -> None:
    images: list[bytes] = []
    for frame in frames:
        data = BytesIO()
        frame.save(data, format="PNG")
        images.append(data.getvalue())

    offset = 6 + (16 * len(images))
    entries = []
    for frame, data in zip(frames, images):
        entries.append(
            pack(
                "<BBBBHHII",
                0 if frame.width == 256 else frame.width,
                0 if frame.height == 256 else frame.height,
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
