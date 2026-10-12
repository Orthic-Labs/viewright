#!/usr/bin/env python3
"""Render check for changed-font replacements written by tests/probe2.rs.

Usage: python3 -I render_check.py <render_dir> <results.json>

<render_dir> holds <n>.json / <n>.pdf pairs and before-<file>.pdf originals (see write_render_case).
For each case the original page and the saved page are rendered with sips; the pixels outside the
replaced island's box (expanded for replacement text) are compared to see whether the edit landed
where it belongs, and the expanded box in the AFTER image is checked for visible ink.

Kind "batch" carries a JSON array of two geometries (two islands in one save). The "inside" region is
the union of both expanded boxes, and "ok" needs ink in each box.
"""
import glob
import json
import math
import os
import subprocess
import sys
import shutil
import tempfile
from collections import Counter, defaultdict

from PIL import Image, ImageChops
from pypdf import PdfReader, PdfWriter

RENDER_HEIGHT = 2200          # px, sips --resampleHeight
DIFF_THRESHOLD = 24           # per-channel difference that counts as changed
INK_THRESHOLD = 200           # a channel below this counts as ink
OUTSIDE_MAX = 150             # changed pixels allowed outside the expanded box
INK_MIN = 30                  # ink pixels required inside the expanded box in the AFTER image
MARGIN_MIN_PX = 12            # expansion on every side: max(12 px, 0.6 x box height)
MARGIN_FRAC_OF_HEIGHT = 0.6
RIGHT_EXTRA_FRAC_OF_WIDTH = 0.5   # replacement text may be wider: extra room to the right
SIPS_TIMEOUT_S = 300


def extract_one_page(src, page_no, dst):
    """Writes page `page_no` (1-based) of `src` as a one-page PDF. The MediaBox and CropBox are both
    written explicitly as the same box (the MediaBox read by page_info), so sips renders exactly the
    area that the island geometry is converted against. Inherited boxes are made explicit too."""
    reader = PdfReader(src)
    page = reader.pages[page_no - 1]
    box = page.mediabox
    page.mediabox = box
    page.cropbox = box
    writer = PdfWriter()
    writer.add_page(page)
    with open(dst, "wb") as f:
        writer.write(f)


def page_info(src, page_no):
    """Rotation and MediaBox (points) of one page of `src`."""
    reader = PdfReader(src)
    page = reader.pages[page_no - 1]
    try:
        rotate = int(page.rotation)
    except Exception:
        rotate = int(page.get("/Rotate", 0))
    rotate %= 360
    mb = page.mediabox
    return {
        "rotate": rotate,
        "mediabox": [float(mb.left), float(mb.bottom), float(mb.right), float(mb.top)],
    }


class Renderer:
    def __init__(self, tmp):
        self.tmp = tmp
        self.seq = 0
        self.info_cache = {}     # (file, page) -> page_info
        self.before_cache = {}   # (file, page) -> (png path, (width, height))

    def next_png(self, stem):
        self.seq += 1
        return os.path.join(self.tmp, f"{stem}-{self.seq}.png")

    def render(self, pdf_path, page_no, png_path):
        one = png_path[:-4] + ".one.pdf"
        extract_one_page(pdf_path, page_no, one)
        proc = subprocess.run(
            ["sips", "-s", "format", "png", "--resampleHeight", str(RENDER_HEIGHT), one, "--out", png_path],
            capture_output=True,
            text=True,
            timeout=SIPS_TIMEOUT_S,
        )
        if proc.returncode != 0 or not os.path.exists(png_path):
            raise RuntimeError(f"sips rc={proc.returncode}: {proc.stderr.strip()[:300]}")
        with Image.open(png_path) as im:
            return png_path, im.size

    def info(self, file_name, before_path, page_no):
        key = (file_name, page_no)
        if key not in self.info_cache:
            self.info_cache[key] = page_info(before_path, page_no)
        return self.info_cache[key]

    def before(self, file_name, before_path, page_no):
        key = (file_name, page_no)
        if key not in self.before_cache:
            self.before_cache[key] = self.render(before_path, page_no, self.next_png("before"))
        return self.before_cache[key]


def island_box_pt(quads):
    """Axis-aligned box (PDF points, minx, miny, maxx, maxy) over all quad points.
    Each quad is 8 numbers: x0 y0 x1 y1 x2 y2 x3 y3."""
    xs, ys = [], []
    for q in quads:
        for k in range(0, len(q) - 1, 2):
            xs.append(float(q[k]))
            ys.append(float(q[k + 1]))
    if not xs:
        raise ValueError("island has no quads")
    return min(xs), min(ys), max(xs), max(ys)


def islands_of(geometry):
    """A single island is a geometry object; a batch case is a JSON array of geometries."""
    if isinstance(geometry, list):
        return [g or {} for g in geometry]
    return [geometry or {}]


def island_px(box_pt, left, top, sx, sy):
    """Island box in pixels (bx0, by0, bx1, by1, margin, expanded (ex0, ey0, ex1, ey1)).
    PDF y is up; image y is down."""
    minx, miny, maxx, maxy = box_pt
    bx0 = (minx - left) * sx
    bx1 = (maxx - left) * sx
    by0 = (top - maxy) * sy
    by1 = (top - miny) * sy
    bh = by1 - by0
    bw = bx1 - bx0
    margin = max(MARGIN_MIN_PX, MARGIN_FRAC_OF_HEIGHT * bh)
    expanded = (
        bx0 - margin,
        by0 - margin,
        bx1 + margin + RIGHT_EXTRA_FRAC_OF_WIDTH * bw,
        by1 + margin,
    )
    return bx0, by0, bx1, by1, margin, expanded


def island_on_page(px, w, h):
    """True when the island itself (not its expansion) overlaps the rendered MediaBox.

    irs-p17.pdf (2025 Pub 17): the page box is 0,0,612,792 with no CropBox, /Rotate or /UserUnit
    differences, so the box conversion itself was right. The failing islands are the Antenna House
    print slug (Userid, Schema, Leadpct, Ok to Print, AH XSL/XML, page footer line). The page content
    starts with `1 0 0 -1 0 1008 cm`, which places that slug at y of about 880-903 pt, above the
    792 pt top edge. Their expanded boxes therefore had negative y and sips cannot draw them. Such
    islands are class "offpage", not "error"."""
    bx0, by0, bx1, by1 = px[:4]
    return bx1 > 0 and bx0 < w and by1 > 0 and by0 < h


def clip_box(expanded, w, h):
    ex0, ey0, ex1, ey1 = expanded
    return (
        max(0, math.floor(ex0)),
        max(0, math.floor(ey0)),
        min(w, math.ceil(ex1)),
        min(h, math.ceil(ey1)),
    )


def process_case(json_path, renderer):
    with open(json_path, encoding="utf-8") as f:
        meta = json.load(f)
    res = dict(meta)
    res["jsonFile"] = os.path.basename(json_path)
    try:
        render_dir = os.path.dirname(os.path.abspath(json_path))
        before_path = os.path.join(render_dir, meta["before"])
        after_path = os.path.join(render_dir, meta["pdf"])
        file_name = meta["file"]
        page_no = int(meta["page"])

        info = renderer.info(file_name, before_path, page_no)
        res["rotate"] = info["rotate"]
        res["mediabox"] = info["mediabox"]
        if info["rotate"] != 0:
            # Rotated pages are not converted (the quads would need the rendered orientation).
            res["class"] = "rotated"
            return res

        left, bottom, right, top = info["mediabox"]
        islands = islands_of(meta.get("geometry"))
        boxes_pt = [island_box_pt((g.get("quads") or [])) for g in islands]

        before_png, (w, h) = renderer.before(file_name, before_path, page_no)
        sx = w / (right - left)
        sy = h / (top - bottom)
        conv = [island_px(b, left, top, sx, sy) for b in boxes_pt]
        res["imageSize"] = [w, h]
        res["boxesPx"] = [[round(c[0], 2), round(c[1], 2), round(c[2], 2), round(c[3], 2)] for c in conv]
        res["marginsPx"] = [round(c[4], 2) for c in conv]

        # Islands whose own box lies outside the rendered MediaBox are in the print slug above the
        # trim (see the irs-p17 note below). sips cannot draw them, so no pixel check can see them.
        offpage = [i for i, c in enumerate(conv) if not island_on_page(c, w, h)]
        if offpage:
            res["offpageIslands"] = offpage
            res["class"] = "offpage"
            return res

        expanded = []
        for c in conv:
            box = clip_box(c[5], w, h)
            if box[2] <= box[0] or box[3] <= box[1]:
                raise ValueError(f"empty expanded box {box}")
            expanded.append(box)
        res["expandedBoxesPx"] = [list(b) for b in expanded]
        if len(expanded) == 1:
            res["boxPx"] = res["boxesPx"][0]
            res["marginPx"] = res["marginsPx"][0]
            res["expandedBoxPx"] = res["expandedBoxesPx"][0]

        after_png, after_size = renderer.render(after_path, page_no, renderer.next_png("after"))
        if after_size != (w, h):
            raise ValueError(f"after size {after_size} differs from before size {(w, h)}")
        after_info = page_info(after_path, page_no)
        if after_info["mediabox"] != info["mediabox"] or after_info["rotate"] != 0:
            raise ValueError(f"after page box {after_info} differs from before {info}")

        with Image.open(before_png) as bi, Image.open(after_png) as ai:
            b_rgb = bi.convert("RGB")
            a_rgb = ai.convert("RGB")

        d = ImageChops.difference(b_rgb, a_rgb)
        dr, dg, db = d.split()
        dmax = ImageChops.lighter(ImageChops.lighter(dr, dg), db)
        mask = dmax.point(lambda v: 255 if v > DIFF_THRESHOLD else 0)
        total_changed = mask.histogram()[255]

        # Inside region = union of the expanded boxes.
        region = Image.new("L", (w, h), 0)
        for box in expanded:
            region.paste(255, box)
        inside_changed = ImageChops.multiply(mask, region).histogram()[255]
        outside_changed = total_changed - inside_changed

        # Ink must appear in every expanded box (one for subst/same, both for batch).
        inks = []
        for box in expanded:
            ar, ag, ab = a_rgb.crop(box).split()
            dark = ImageChops.darker(ImageChops.darker(ar, ag), ab)
            inks.append(dark.point(lambda v: 255 if v < INK_THRESHOLD else 0).histogram()[255])
        ink_after = min(inks)

        if outside_changed > OUTSIDE_MAX:
            cls = "misplaced"
        elif ink_after < INK_MIN:
            cls = "vanished"
        else:
            cls = "ok"
        res.update({
            "totalChangedPx": total_changed,
            "outsideChanged": outside_changed,
            "insideChanged": inside_changed,
            "insideInkAfter": ink_after,
            "insideInkAfterPerBox": inks,
            "class": cls,
        })
    except Exception as e:  # one bad case never stops the run
        res["class"] = "error"
        res["error"] = f"{type(e).__name__}: {e}"
    return res


def sort_key(path):
    stem = os.path.splitext(os.path.basename(path))[0]
    return (0, int(stem), "") if stem.isdigit() else (1, 0, stem)


def main():
    if len(sys.argv) != 3:
        print("usage: python3 -I render_check.py <render_dir> <results.json>", file=sys.stderr)
        return 2
    render_dir = os.path.abspath(sys.argv[1])
    out_path = sys.argv[2]
    cases = sorted(glob.glob(os.path.join(render_dir, "*.json")), key=sort_key)
    # Rendered pages are large (hundreds of MB per run). Keep them beside the cases, on the same
    # volume as the render dir, never in the per-user temp folder on the internal disk, and remove
    # them when the run ends; the JSON result is what is kept.
    tmp = tempfile.mkdtemp(prefix="render-check-", dir=os.path.dirname(render_dir))
    print(json.dumps({"renderDir": render_dir, "cases": len(cases), "tmp": tmp}), flush=True)

    renderer = Renderer(tmp)
    results = []
    for path in cases:
        res = process_case(path, renderer)
        results.append(res)
        print(json.dumps(res, default=str), flush=True)

    by_kind = defaultdict(Counter)
    misplaced_subst = Counter()
    for r in results:
        by_kind[str(r.get("kind", "?"))][r.get("class", "error")] += 1
        if r.get("kind") == "subst" and r.get("class") == "misplaced":
            misplaced_subst[str(r.get("file"))] += 1
    summary = {
        "totalCases": len(results),
        "countsByKindAndClass": {k: dict(v) for k, v in sorted(by_kind.items())},
        "filesWithMisplacedSubst": [
            {"file": f, "misplacedSubst": n} for f, n in misplaced_subst.most_common()
        ],
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, default=str)
    print("SUMMARY " + json.dumps(summary, indent=2, default=str), flush=True)
    shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
