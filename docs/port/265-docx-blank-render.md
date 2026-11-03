# #265 DOCX blank render: findings and guard (2026-11-03)

Status: root cause NOT established by reading. A guard, a pixel check and a synthetic fixture shipped. The acceptance line ("the real fixture renders its text in pixels") is unproven until the compile and journeys run.

## What is known
- `real-wechat-docx-copy.docx` (14,107 bytes, 70 `w:t` runs) is not in the repo; only structure facts are recorded in `state.md` 2026-06-12 (parse, ProseMirror and flow-block conversion hold the text; the paint is blank).
- The gate is `scripts/qa-docx-corpus-consolidation.mjs` over `scripts/lib/docx-corpus-*.mjs` (`verify:docx-fidelity` and `check-docx-fidelity.mjs` were deleted in `11cf4eb9`). `00-wechat-export-repro` already mirrors the file's structure and is not documented to fail, so structure alone does not reproduce the defect.

## Candidates checked against `@eigenpal/docx-editor-core` 1.9.0 and the vendored react adapter
- `w:docGrid` / `w:snapToGrid`: parsed and serialised only; no layout or paint use. Ruled out.
- Missing `w:docDefaults`, eastAsia-only `w:rFonts`: font resolution falls back ascii, hAnsi, eastAsia, cs; page size and margin defaults exist. No path to zero-width text found.
- `w:pgSz` / `w:pgMar`: the parser keeps any numeric value (`g!==void 0`), including 0, and the layout pipeline derives `contentWidth = pageSize.w - margins`. A zero page, or margins that leave no content box, is unguarded and would give a painted page frame with no line boxes. This is the best-supported candidate, but nothing shows the real file has such a section; supported by reading only.
- Not checked in the minified dist: runs inside `w:smartTag` / `w:sdt` / `mc:AlternateContent`, `w:vanish`, theme colour pointing at a missing theme part.

## Shipped
- `src/documents/docx/docxSectionRepair.ts`: before parsing, rewrites degenerate `w:pgSz` (0, missing, negative) and margins that leave under 0.5 in of content, only when needed; healthy files keep their bytes. Wired in `DocxPane.tsx` on both load paths.
- `src/documents/docx/docxFallback.ts`: the probe now checks pixels (box inside the page, visibility, opacity, ink not transparent or page white) instead of trusting `textContent`, and no longer shows the "blank page" overlay for every CJK file (contract D7). CJK with no painted page yet still shows the overlay.
- Gate: `qa-docx-corpus-consolidation.mjs` fails a fixture whose pages have text but no visible ink. New fixture `25-synthetic-wechat-like` (pgSz 0, no docDefaults, WeChat-style runs and table) is in the manifest.

## What would settle it
On the installed build, open the real file with the repair disabled and record: (1) the `w:sectPr` values in `document.xml`, (2) the parsed `sectionProperties`, (3) a screenshot plus `.layout-page` and `.layout-line` counts and the first span's computed colour and rect. Any of pgSz 0, no `.layout-line`, or a span with a zero rect or white ink names the cause.
