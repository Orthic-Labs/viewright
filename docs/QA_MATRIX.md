# ViewRight Dogfood QA Matrix

Real-file dogfood evidence for each release candidate. Passing `tsc`/`vitest`/`cargo`/`vite build`
does **not** prove ViewRight survives real documents — this matrix does. Copy the RC template for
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
- **DOCX:** tables, embedded images, headers/footers, footnotes, comments, tracked changes, multiple fonts, manual page breaks, a TOC; round-trip each by reopening in Word/LibreOffice after a ViewRight save.

Tracked synthetic Markdown fixtures for quick local smoke live in `samples/showcase.md` and
`samples/feature-tour.md`. They are not a substitute for the real corpus above, but they are the
canonical committed docs for renderer sanity checks.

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
| HTML Safe forms/scripts | ⬜ | ⬜ | n/a | ⬜ | ⬜ | scripts must NOT run; sanitized scriptless iframe |
| HTML Interactive scripts | ⬜ | ⬜ | n/a | ⬜ | ⬜ | scripts run in opaque-origin sandbox; no network; Stop works |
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

## RC: 2026-06-12 — final audit-remediation installer (`28f37b3`, code checkpoint `7a18368`)

Evidence file: `docs/qa-evidence/2026-06-12-audit-remediation.md`.

Final installer artifact: `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe`, 6,610,769 bytes,
SHA-256 `A9E7582412BE9687BCFBEC0C690C40D8542C4DDD8503D3E6A70BD5F2697D1BC2`. A final installed-app
smoke after docs checkpoint `28f37b3` silently installed the artifact, launched the installed exe,
closed it cleanly, and restored the local app profile afterward.

| Format | Open (dialog/drag/recent) | Render fidelity | Find / Replace | Edit + Save in place | Reopen round-trip | Notes |
|---|:--:|:--:|:--:|:--:|:--:|---|
| TXT plain | ✅ | ✅ | ⬜ | ⬜ | ✅ | Installed executable accepted disposable `.txt`; persisted to recents/session. |
| Markdown README/sample | ✅ | ✅ | ⬜ | ⬜ | ✅ | Rapid six-file handoff missed Markdown once; isolated installed launch opened/persisted cleanly. |
| HTML inline CSS/sample | ✅ | ✅ | ⬜ | ⬜ | ✅ | Installed executable accepted disposable HTML; persisted to recents/session. |
| PDF scanned | ✅ | ✅ | ⬜ | n/a | ✅ | Real `real-pcr.pdf` copy opened as 2-page scanned PDF. Side-by-side with Adobe exposed intrinsic `/Rotate 180`; fixed so page rendering and thumbnails preserve PDF rotation metadata. |
| Image scan/JPEG | ✅ | ✅ | n/a | ⬜ | ✅ | Real `real-scan-page.jpg` copy opened with image toolbar/zoom controls visible. |
| DOCX minimal synthetic | ✅ | ✅ | ⬜ | ⬜ | ✅ | Synthetic minimal DOCX opened/rendered during installed six-format smoke. |
| DOCX real file | ✅ | ⚠️ | ⬜ | ❌ | ❌ | Real DOCX copy contains 70 text runs; editable page still risks blank rendering, but the current release exe shows a read-only extracted-text fallback instead of an empty document. WYSIWYG fidelity and round-trip remain unproven. |

Additional installed-app checks:

- ✅ Final audit-remediation NSIS installer built, installed silently, launched, closed cleanly, and restored the local app profile after smoke.
- ✅ Earlier installed-app lifecycle pass created the Start shortcut, launched from Start, uninstalled silently, reinstalled silently, and launched again.
- ✅ ViewRight Open With ProgIDs and open commands registered for supported classes.
- ⚠️ Windows `UserChoice` preserves existing default apps, so Explorer double-click uses ViewRight only after the user explicitly chooses it as default/Open With handler.
- ⚠️ Image external-edit/save-as has app-shell regression coverage; installed-app dogfood remains to run.
- ⬜ DOCX WYSIWYG render and round-trip against Word/LibreOffice/default handler remain unproven beyond the extracted-text fallback.

---

## RC: 2026-05-23 — post-audit fixes (live dogfood, `pnpm tauri dev`)

Verified interactively with Adrian in the running desktop app. Fixtures in `dogfood-fixtures/`.

| Area | Result | Notes |
|---|:--:|---|
| TXT source editing | ✅ | plain CodeMirror source path; the old WYSIWYG rich-text TXT surface was removed 2026-06-02 |
| TXT save flush (type → immediate Ctrl+S / close) | ✅ | latest CodeMirror buffer preserved through the shared edit mirror |
| Source caret visibility | ✅ | CodeMirror caret/highlights visible across TXT/MD/HTML source |
| Markdown toolbar link/image | ✅ | inserts `[text](url)` with `url` pre-selected (was `)(url)`) |
| Ctrl+Z undo / redo (MD source) | ✅ | fixed — typing AND toolbar edits undo/redo (textarea made uncontrolled) |
| "Open…" removed from all File menus | ✅ | opening via sidebar / Ctrl+O only |
| DOCX File menu = Save / Save As / Page setup / Print | ✅ | vendor in-editor Open removed (was the data-loss vector) |
| DOCX Save As | ✅ | writes a real .docx copy and REPLACES the active tab (single tab, Word-style) |
| DOCX Save (Ctrl+S) | ✅ | saves in place; no stray .docx dropped in Downloads |
| Watcher conflict (external edit while dirty) | ✅ | "File changed on disk" dialog (Keep / Reload); no silent overwrite |
| Non-UTF-8 file (latin1.txt) | ✅ | lossy-decode warning banner shown |
| View-state restore (MD scroll, PDF page/zoom) | ✅ | restored on tab-return / reopen |
| Heading slug dedup (headings.md) | ✅ | renders correctly; ids `intro` / `intro-1` (unit-tested) |
| TXT/MD edit → save round-trip | ✅ | edited headings.md in-app and saved |

Bugs found during dogfood and fixed same-session: old WYSIWYG TXT caret invisible; Ctrl+Z dead in source
editor; redundant/dangerous "Open…" in File menus; DOCX Save As left two tabs; Save As hint wrapping.

Still to dogfood (pending / not-yet-built features): DOCX hyperlink → system browser, PDF password
modal, recents/pins persistence across restart, command palette, and the unbuilt PDF reader basics
(#21 outline/thumbnails/rotate) once implemented. Large real PDFs / DOCX with comments+track-changes
round-trip in Word/LibreOffice still need a pass.

Open follow-ups raised in dogfood: Alt+F,A letter mnemonics for menu items; an inline URL-input
field for link insertion (currently type-over `url` placeholder).
