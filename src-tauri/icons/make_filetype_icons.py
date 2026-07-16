"""Generate adaptive ViewRight document icons for OS file associations.

The application icon remains unchanged. Each document icon keeps the approved
ViewRight V mark and adds a format-colored badge using the same palette as the
in-app sidebar. Small icon frames deliberately use shorter markers so they
remain distinct in Explorer and Finder at 16-32 px.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from struct import pack

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "_source.png"
FONT = ROOT.parent.parent / "public" / "fonts" / "SplineSansMono-Variable.woff2"
DEFAULT_OUTPUT = ROOT / "filetypes"

CREAM = "#F7F3EC"
SLATE = "#111722"
WHITE = "#FFFFFF"


@dataclass(frozen=True)
class DocumentIcon:
    key: str
    large: str
    medium: str
    tiny: str
    badge_color: str
    image_marker: bool = False


DOCUMENT_ICONS = (
    # Keep these colors aligned with src/documents/FileTypeIcon.tsx.
    DocumentIcon("markdown", "MD", "MD", "M", "#2F7D45"),
    DocumentIcon("text", "TXT", "TXT", "T", "#68707A"),
    DocumentIcon("pdf", "PDF", "PDF", "P", "#B83A2F"),
    DocumentIcon("docx", "DOCX", "DOC", "D", "#1F5FAE"),
    DocumentIcon("html", "HTML", "HTML", "H", "#B45424"),
    DocumentIcon("image", "IMG", "IMG", "", "#8A3B8E", image_marker=True),
)

ICO_SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)
ICNS_SIZES = (32, 64, 128, 256, 512, 1024)


def load_source() -> Image.Image:
    source = Image.open(SOURCE).convert("RGBA")
    if source.size != (1024, 1024):
        source = source.resize((1024, 1024), Image.Resampling.LANCZOS)
    return source


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT, max(size, 5))


def rounded_badge(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    color: str,
    radius: int,
) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=color)


def draw_centered_text(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    label: str,
    size: int,
    stroke: int = 0,
) -> None:
    face = font(size)
    bounds = draw.textbbox((0, 0), label, font=face, stroke_width=stroke)
    width = bounds[2] - bounds[0]
    height = bounds[3] - bounds[1]
    x = box[0] + ((box[2] - box[0] - width) / 2) - bounds[0]
    y = box[1] + ((box[3] - box[1] - height) / 2) - bounds[1]
    draw.text((x, y), label, font=face, fill=WHITE, stroke_width=stroke, stroke_fill=WHITE)


def draw_image_marker(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], stroke: int) -> None:
    left, top, right, bottom = box
    width = right - left
    height = bottom - top
    inset = max(1, round(min(width, height) * 0.2))
    x0, y0 = left + inset, top + inset
    x1, y1 = right - inset, bottom - inset
    line = max(1, stroke)
    draw.ellipse(
        (
            x0 + round((x1 - x0) * 0.62),
            y0,
            x0 + round((x1 - x0) * 0.84),
            y0 + round((y1 - y0) * 0.22),
        ),
        fill=WHITE,
    )
    draw.line(
        (
            x0,
            y1,
            x0 + round((x1 - x0) * 0.38),
            y0 + round((y1 - y0) * 0.42),
            x0 + round((x1 - x0) * 0.58),
            y0 + round((y1 - y0) * 0.68),
            x0 + round((x1 - x0) * 0.72),
            y0 + round((y1 - y0) * 0.52),
            x1,
            y1,
        ),
        fill=WHITE,
        width=line,
        joint="curve",
    )


def render_icon(source: Image.Image, spec: DocumentIcon, size: int) -> Image.Image:
    icon = source.resize((size, size), Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(icon)

    if size <= 24:
        box = (
            round(size * 0.25),
            round(size * 0.24),
            round(size * 0.75),
            round(size * 0.63),
        )
        rounded_badge(draw, box, spec.badge_color, radius=max(1, round(size * 0.08)))
        if spec.image_marker:
            draw_image_marker(draw, box, stroke=1)
        else:
            draw_centered_text(draw, box, spec.tiny, round(size * 0.33))
        return icon

    if size < 64:
        box = (
            round(size * 0.24),
            round(size * 0.27),
            round(size * 0.76),
            round(size * 0.58),
        )
        rounded_badge(
            draw,
            box,
            spec.badge_color,
            radius=max(2, round(size * 0.08)),
        )
        if spec.image_marker:
            draw_image_marker(draw, box, stroke=max(1, round(size * 0.04)))
        else:
            draw_centered_text(draw, box, spec.medium, round(size * (0.22 if len(spec.medium) <= 3 else 0.17)))
        return icon

    box = (
        round(size * 0.23),
        round(size * 0.27),
        round(size * 0.77),
        round(size * 0.52),
    )
    rounded_badge(draw, box, spec.badge_color, radius=max(3, round(size * 0.075)))
    if spec.image_marker and size < 96:
        draw_image_marker(draw, box, stroke=max(1, round(size * 0.035)))
    else:
        label = spec.large
        ratio = 0.19 if len(label) <= 3 else 0.145
        draw_centered_text(draw, box, label, round(size * ratio), stroke=max(0, round(size * 0.002)))
    return icon


def save_ico(source: Image.Image, spec: DocumentIcon, path: Path) -> None:
    frames: list[bytes] = []
    for size in ICO_SIZES:
        stream = BytesIO()
        render_icon(source, spec, size).save(stream, format="PNG")
        frames.append(stream.getvalue())

    offset = 6 + (16 * len(frames))
    entries = []
    for size, data in zip(ICO_SIZES, frames):
        entries.append(
            pack(
                "<BBBBHHII",
                0 if size == 256 else size,
                0 if size == 256 else size,
                0,
                0,
                1,
                32,
                len(data),
                offset,
            )
        )
        offset += len(data)

    path.write_bytes(pack("<HHH", 0, 1, len(frames)) + b"".join(entries) + b"".join(frames))


def save_icns(source: Image.Image, spec: DocumentIcon, path: Path) -> None:
    frames = [render_icon(source, spec, size) for size in ICNS_SIZES]
    frames[-1].save(path, format="ICNS", append_images=frames[:-1])


def save_preview(source: Image.Image, specs: list[DocumentIcon], path: Path) -> None:
    cell_width = 184
    icon_size = 128
    label_height = 44
    margin = 24
    preview = Image.new("RGBA", (margin * 2 + cell_width * len(specs), icon_size + label_height + margin * 2), CREAM)
    draw = ImageDraw.Draw(preview)
    label_font = font(18)

    for index, spec in enumerate(specs):
        x = margin + (index * cell_width) + ((cell_width - icon_size) // 2)
        y = margin
        preview.alpha_composite(render_icon(source, spec, icon_size), (x, y))
        label = spec.large
        bounds = draw.textbbox((0, 0), label, font=label_font)
        label_width = bounds[2] - bounds[0]
        draw.text(
            (margin + (index * cell_width) + ((cell_width - label_width) / 2), y + icon_size + 14),
            label,
            font=label_font,
            fill=SLATE,
        )

    preview.convert("RGB").save(path, format="PNG", optimize=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--only", nargs="*", choices=[spec.key for spec in DOCUMENT_ICONS])
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    selected = [spec for spec in DOCUMENT_ICONS if not args.only or spec.key in args.only]
    source = load_source()

    for spec in selected:
        stem = f"viewright-{spec.key}"
        save_ico(source, spec, output_dir / f"{stem}.ico")
        save_icns(source, spec, output_dir / f"{stem}.icns")
        print(f"wrote {spec.key}: {stem}.ico + {stem}.icns")

    save_preview(source, selected, output_dir / "preview.png")
    print(f"wrote preview: {output_dir / 'preview.png'}")


if __name__ == "__main__":
    main()
