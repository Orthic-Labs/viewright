---
title: ViewRight — Current As-Built
status: checkpointed (dev-verified, not release-cleared)
date: 2026-05-24
stack: Tauri 2 · React 19 · TypeScript · Vite 8 · Rust
---

# ViewRight — Current As-Built

> **⚠ Snapshot frozen 2026-05-24 — stale in parts.** Not reflected below: the PDF scanned-page WASM fix
> + built thumbnails/outline/rotate/restore (2026-06-02..04); removal of the rich-text `.txt` cluster
> (2026-06-02); image **folder paging** + the **HTML scripts toggle moved to the action-bar `ScriptsSwitch`**
> (2026-06-05); the `html/` directory's full module set. For current state use `state.md` + `docs/HANDOVER.md`
> (authoritative on conflict); treat this as a historical as-built.

A local-first desktop document reader/editor. Opens `.md`, `.mdx`, `.txt`, `.pdf`, `.html`, `.docx`, and common image files, with **semantic rendering for markdown** (the product), faithful display for everything else, an editable text/image layer, a pinned/open-documents sidebar, full theming, and a frameless premium UI. Standalone Tauri 2 app at `D:\Claude\viewright\`. Fully offline — nothing leaves the device.

> [!NOTE] What changed from the original plan
> V1 shipped **beyond** the original "wedge" scope. HTML and DOCX (planned for V1.1) are implemented; txt/md/html are editable; a full theme engine and settings panel landed. The original `viewright-plan.md` is the historical plan; this doc is an as-built snapshot; use `state.md` and `docs/HANDOVER.md` for the latest checkpoint.

---

## Formats & view modes

| Format | View | Editable | Notes |
|---|---|---|---|
| `md` / `mdx` | Preview ⇄ Source | Yes (source) | Semantic engine in preview; live preview reflects edits |
| `txt` | Editor | Yes | Notepad replacement; reading font; drafts persist |
| `html` | Interactive ⇄ Safe (+ source drawer) | Yes (drawer) | Interactive = scripts in opaque-origin `allow-scripts` sandbox; Safe = scriptless DOMPurify render; source drawer overlays either mode for editing |
| `pdf` | Viewer | No | pdf.js viewer: virtualized pages, positioned text layer, zoom (fit-width/page), page nav, password PDFs, internal find, DPR-crisp, prints real PDF |
| `docx` | Editor | Yes | Vendored Eigenpal editor packages; client-side round-trip save back to `.docx`; ViewRight toolbar/chrome work in progress |
| `png` / `jpg` / `jpeg` / `webp` / `gif` / `bmp` / `svg` / `ico` / `avif` | Image viewer/editor | Yes | Native viewer shell with zoom/pan/fit, rotate/flip, inline crop, CSS-style adjustments, Fabric.js text objects, export resize, Save/Save As to `.png`/`.jpg`/`.webp`, and Paint handoff |

Unsupported binary files (`.doc`, `.xlsx`, zip, TIFF, media files, …) are rejected with a friendly message rather than erroring. Non-UTF-8 text is detected/decoded and preserved on save when possible.

---

## Markdown semantic engine (the product)

`parseMarkdown` (unified + remark + remark-gfm + frontmatter) → **6 detectors** → **confidence gate** → React.

Detectors: `frontmatter`, `callout` (GFM `[!TYPE]`), `stepper` (numbered process), `comparison` (pros/cons), `faq` (`### Q:` accordion), `richTable` (sortable, sticky header, numeric bar viz).

**Confidence gate (internal — never a default UI element):**

```
high confidence  -> render semantic component
low confidence   -> plain markdown (silent fallback)
explicit hint    -> force component  (<!-- viewright: KIND -->)
dev mode         -> show detector / debug metadata
```

Detectors are pure functions returning node-or-null; fixture-tested (9 tests).

---

## Multi-document & sidebar

- **Open list** in the sidebar — opening a file adds a row, never replaces. Active row carries a copper **ribbon**; each row has **pin (★)** and **close (✕)** on hover. Pinned rows sort to the top.
- **Header**: `+` (New / Open dropdown), **clock** (recents menu), **pin** (pin-open vs auto-collapse).
- **Toggle**: unpinned → thin rail; pinned → stays expanded. Open/close is an explicit toggle (no hover auto-expand).
- **Footer**: **Settings** (text, left) · **appearance** quick-switcher (icon, right).
- **File-type badges** are built in (PDF/MD/MDX/HTML/DOCX/TXT/image). Filenames display **without extension** (the badge names the type).

---

## Editing, saving, sessions

- **New** (Ctrl+N) — untitled buffer named by its **first 1-2 words** (Notepad-style).
- **Open** (Ctrl+O), **Save** (Ctrl+S), **Save As** (Ctrl+Shift+S → native dialog), **Print** (Ctrl+P).
- Actions live on a **document action bar** below the title bar: `save · save as · print · close`.
- **Unsaved drafts** cached to localStorage on every keystroke — survive close/restart until saved.
- **Session restore** — open tabs reopen on next launch (plus pinned docs).
- File watcher reloads on external edits, with a self-write guard so saving doesn't loop.

---

## Appearance

- **8 ViewRight-local themes** (4 dark, 4 light): ViewRight Night, Ink & Copper, Slate & Amber, Obsidian & Iris, ViewRight Paper, Paper & Copper, Daylight & Slate, Parchment & Sienna — plus **Auto (system)**.
- **Custom primary + secondary** accent color pickers.
- **Fonts**: 5 bundled woff2 (Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono) **+ any installed system font** (type the family name).
- **Size** (S/M/L/XL), **line-height** slider, **contrast** (normal/high).
- Applied via CSS variables on `<html>`; reading column only. Persisted to localStorage.
- **Settings panel** sections: Theme · Typography · Editor · Privacy · About. Quick switcher (theme + font) in the footer.

---

## Window & persistence

- Frameless window (`decorations: false`) with a custom drag region + min/max/close controls.
- **SQLite (rusqlite)**: pinned files, recents, per-document view state.
- **localStorage**: settings, session (open tabs), unsaved drafts, sidebar pin state.

---

## Structure

```
viewright/
  src/
    app/            App, Sidebar, Toolbar, DocActionBar
    documents/
      DocumentRouter.tsx, FileTypeIcon.tsx, types.ts
      markdown/     parseMarkdown, detectors/*, components, renderNodes, fixtures
      txt/          TextEditor
      pdf/          PdfViewer
      html/         HtmlViewer
      docx/         DocxPane
      image/        ImageViewer + Fabric/crop/save helpers
    settings/       settings (provider+engine), local themes, fonts, SettingsPanel, AppearanceMenu
    state/          bridge (IPC), library (SQLite calls)
    styles/         index.css (tokens, fonts, scrollbars, print)
  src-tauri/
    src/            commands, documents, persistence, watcher, app_lifecycle, lib, main
    migrations/     0001_init.sql
    capabilities/   default.json
  public/fonts/     5 variable woff2
  docs/             this file + plan + architecture.html
```

**Rust layer:** document commands, path broker, revocable `viewright-stream` binary protocol, persistence, watcher, lifecycle/file-association handling.

## Find / Replace

Shared Find v2 is implemented; runtime dogfood is still owed.

- Shared `FindBar` for provider-backed text surfaces.
- Markdown preview search (CSS Custom Highlight API).
- MD/TXT/HTML source find/replace (CodeMirror 6 — `TxtEditor`).
- Interactive HTML preview search (in-frame TreeWalker + postMessage bridge).
- Safe HTML preview search (CSS Custom Highlight API).
- PDF search through the shared bar (pdf.js text layer).
- DOCX find/replace bridge through the vendored editor's live `EditorView`.
- Literal search with match-case and whole-word options where supported.

Pending:

- Runtime dogfood on DOCX and interactive HTML find.
- Find in live web / loopback preview tabs (no DOM authority over external origins).
- Regex and cross-document search.

---

## Run & package

```
pnpm install
pnpm dev:tauri          # dev window (HMR)
pnpm test               # unit/integration tests
pnpm build:exe          # NSIS installer → Start-menu entry + file associations
```

Installer output: `src-tauri/target/release/bundle/nsis/ViewRight_0.1.0_x64-setup.exe`.

---

## Verified

Latest checkpoint verification:

- `pnpm exec tsc --noEmit` clean
- `pnpm vitest run --testTimeout=15000` clean: 175/175 tests (as of this v1 doc, 2026-06-03; the suite is 222/222 across 50 files as of 2026-06-04 — see `state.md`)
- `pnpm build` clean
- `cargo check` clean: 0 warnings

## Deferred to V1.1+

PDF annotation · OCR · BYOK AI · MCP server · shared-package extraction into a suite · DOCX long-term vendor strategy (decided: vendored + currency mechanism, see `docs/EIGENPAL_UPGRADE.md`).

Export/protection deferrals: native PDF export beyond the OS print dialog · password-protected/encrypted PDF output via a pinned, verified qpdf bundle · Markdown-to-HTML export · Markdown-to-DOCX export · large-file TXT export/search mode.

## Known limitations

- DOCX editing depends on vendored Eigenpal packages; complex Word documents still need real-file dogfooding for round-trip fidelity.
- PDF viewer needs runtime dogfooding on large/real PDFs; thumbnails, outline, rotate, and restore-last-page are all implemented but need live confirmation on edge-case files (scanned/mixed-size/password).
- Image editing is code/test verified, but still needs runtime dogfooding on real image files.
- Path broker exists and should be re-audited before public release.
- View Right is the working public brand after the domain check; complete final trademark clearance before public release.
