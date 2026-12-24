"""ICO files of the icon scripts: the frames are drawn here, ``right-release icons ico`` packs them."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image


REPO = Path(__file__).resolve().parents[2]


def write_ico(path: Path, frames: list[Image.Image]) -> None:
    pnpm = shutil.which("pnpm")
    if pnpm is None:
        raise RuntimeError("pnpm is not on PATH")
    with TemporaryDirectory() as folder:
        for frame in frames:
            frame.save(Path(folder) / f"{frame.width}.png", format="PNG")
        subprocess.run(
            [pnpm, "exec", "right-release", "icons", "ico", "--out", str(path.resolve()), "--dir", folder],
            cwd=REPO,
            check=True,
        )
