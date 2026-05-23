# ReadRight Dogfood QA Matrix

Real-file dogfood evidence for each release candidate. Passing `tsc`/`vitest`/`cargo`/`vite build`
does **not** prove ReadRight survives real documents — this matrix does. Copy the RC template for
each candidate, run every row against an actual file, and record pass/fail + a note (and a
screenshot or log path for anything that fails or looks wrong).

Legend: ✅ pass · ⚠️ works with caveats (note it) · ❌ fail (link evidence) · ⬜ not yet run.

## How to run

1. `pnpm tauri dev` (or install the built bundle).
2. Open each fixture via the OS dialog, drag-drop, and a recent-file entry.
3. For editable formats: edit, save in place, reopen, confirm content survived.
4. Capture a screenshot for anything ❌/⚠️ into `docs/qa-evidence/<rc>/`.

## Fixture corpus to assemble

Keep these somewhere outside the repo (they are not committed):

- **TXT:** plain ASCII, UTF-8 with emoji/CJK, non-UTF-8 (e.g. Windows-1252/Latin-1), a very large file (50+ MB), a `.txt` whose body is Markdown containing raw HTML (`<script>`, `<style>`, `onerror`).
- **Markdown:** a README with images + anchors + tables + fenced code, Mermaid diagram, KaTeX math, YAML frontmatter, deliberately malformed Markdown, a very large doc.
- **HTML:** static doc with inline CSS, relative images, a page with forms/scripts, malformed HTML.
- **PDF:** large multi-hundred-page, mixed page orientation, password-protected, scanned/no text layer, outline/bookmarked, image-heavy, with forms/annotations.
- **DOCX:** tables, embedded images, headers/footers, footnotes, comments, tracked changes, multiple fonts, manual page breaks, a TOC; round-trip each by reopening in Word/LibreOffice after a ReadRight save.

---

## RC template (copy per candidate)

### RC: <date> — <commit>

| Format | Open (dialog/drag/recent) | Render fidelity | Find / Replace | Edit + Save in place | Reopen round-trip | Notes |
|---|:--:|:--:|:--:|:--:|:--:|---|
| TXT plain | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| TXT UTF-8 (emoji/CJK) | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| TXT non-UTF-8 | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | encoding preserved on save? |
| TXT huge (50MB+) | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | first-open latency; UI freeze? |
| TXT w/ raw HTML | ⬜ | ⬜ | n/a | ⬜ | ⬜ | no script/style/onerror injected |
| Markdown README | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | images/anchors/tables/code |
| Markdown Mermaid | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| Markdown KaTeX | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| Markdown frontmatter | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| Markdown malformed | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | no crash |
| Markdown large | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | latency |
| HTML inline CSS | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| HTML relative images | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | local asset behavior |
| HTML forms/scripts | ⬜ | ⬜ | n/a | ⬜ | ⬜ | scripts must NOT run (sandbox) |
| HTML malformed | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | no crash |
| PDF large | ⬜ | ⬜ | ⬜ | n/a | n/a | open latency; search latency |
| PDF mixed orientation | ⬜ | ⬜ | ⬜ | n/a | n/a | |
| PDF password | ⬜ | ⬜ | ⬜ | n/a | n/a | prompt UX |
| PDF scanned (no text) | ⬜ | ⬜ | ⬜ | n/a | n/a | search returns 0 gracefully |
| PDF outlined | ⬜ | ⬜ | ⬜ | n/a | n/a | outline present? (gap) |
| PDF image-heavy | ⬜ | ⬜ | ⬜ | n/a | n/a | memory |
| PDF forms/annotations | ⬜ | ⬜ | ⬜ | n/a | n/a | |
| DOCX tables | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | reopen in Word/LO |
| DOCX images | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX headers/footers | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX footnotes | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX comments | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX tracked changes | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX multiple fonts | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX page breaks | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |
| DOCX TOC | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | |

Also confirm per RC:

- [ ] Open via OS file association (double-click in Explorer).
- [ ] External-change reload prompts a conflict when the doc is dirty (does not silently overwrite).
- [ ] Watcher reload picks up an external edit when the doc is clean.
- [ ] Reopening a file restores view mode (and scroll/page once view-state persistence lands).

---

## RC: 2026-05-23 — P0 fixes (post-audit)

> ⬜ NOT YET RUN. The corpus + runs require dogfooding in the running app with real files.
> Code-level P0 correctness/security fixes are in; this matrix is the runtime gate that still
> must be executed before private-alpha expansion.
