---
title: ReadRight — V1 (As-Built)
status: shipped (dev-verified)
date: 2026-05-22
stack: Tauri 2 · React 18 · TypeScript · Vite 5 · Rust
---

# ReadRight — V1 (As-Built)

A local-first desktop document reader. Opens `.md`, `.mdx`, `.txt`, `.pdf`, `.html`, and `.docx`, with **semantic rendering for markdown** (the product), faithful display for everything else, an editable text layer, a pinned/open-documents sidebar, full theming, and a frameless premium UI. Standalone Tauri 2 app at `D:\Claude\readright\`. Fully offline — nothing leaves the device.

> [!NOTE] What changed from the original plan
> V1 shipped **beyond** the original "wedge" scope. HTML and DOCX (planned for V1.1) are implemented; txt/md/html are editable; a full theme engine and settings panel landed. The original `readright-plan.md` is the historical plan; this doc is the source of truth for what exists.

---

## Formats & view modes

| Format | View | Editable | Notes |
|---|---|---|---|
| `md` / `mdx` | Preview ⇄ Source | Yes (source) | Semantic engine in preview; live preview reflects edits |
| `txt` | Editor | Yes | Notepad replacement; reading font; drafts persist |
| `html` | Rendered ⇄ Code | Yes (code) | Sandboxed iframe + DOMPurify; themed scrollbar |
| `pdf` | Viewer | No | pdf.js viewer: virtualized pages, positioned text layer (select + Ctrl+F), zoom (fit-width/page), page nav, password PDFs, DPR-crisp, prints real PDF |
| `docx` | Editor | Yes | `@eigenpal/docx-editor-react`; client-side round-trip save back to `.docx` |

Binary files (`.doc`, `.xlsx`, images, zip, …) are rejected with a friendly message rather than erroring. Non-UTF-8 text is decoded lossily so odd-encoding files still open.

---

## Markdown semantic engine (the product)

`parseMarkdown` (unified + remark + remark-gfm + frontmatter) → **6 detectors** → **confidence gate** → React.

Detectors: `frontmatter`, `callout` (GFM `[!TYPE]`), `stepper` (numbered process), `comparison` (pros/cons), `faq` (`### Q:` accordion), `richTable` (sortable, sticky header, numeric bar viz).

**Confidence gate (internal — never a default UI element):**

```
high confidence  -> render semantic component
low confidence   -> plain markdown (silent fallback)
explicit hint    -> force component  (<!-- readright: KIND -->)
dev mode         -> show detector / debug metadata
```

Detectors are pure functions returning node-or-null; fixture-tested (9 tests).

---

## Multi-document & sidebar

- **Open list** in the sidebar — opening a file adds a row, never replaces. Active row carries a copper **ribbon**; each row has **pin (★)** and **close (✕)** on hover. Pinned rows sort to the top.
- **Header**: `+` (New / Open dropdown), **clock** (recents menu), **pin** (pin-open vs auto-collapse).
- **Auto-collapse**: unpinned → thin rail that **expands on hover**; pinned → stays open.
- **Footer**: **Settings** (text, left) · **appearance** quick-switcher (icon, right).
- **File-type icons** via `react-file-icon` (PDF/MD/MDX/HTML/DOCX/TXT badges). Filenames display **without extension** (the icon names the type).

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

- **6 themes** (3 dark, 3 light): Ink & Copper, Slate & Amber, Obsidian & Iris, Paper & Ink, Daylight & Slate, Parchment & Sienna — plus **Auto (system)**.
- **Custom primary + secondary** accent color pickers.
- **Fonts**: 5 bundled woff2 (Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono) **+ any installed system font** (type the family name).
- **Size** (S/M/L/XL), **line-height** slider, **contrast** (normal/high).
- Applied via CSS variables on `<html>`; reading column only. Persisted to localStorage.
- **Settings panel** sections: Appearance · AI Providers (v1.1 placeholder) · About. Quick switcher (theme + font) in the footer.

---

## Window & persistence

- Frameless window (`decorations: false`) with a custom drag region + min/max/close controls.
- **SQLite (rusqlite)**: pinned files, recents, per-document view state.
- **localStorage**: settings, session (open tabs), unsaved drafts, sidebar pin state.

---

## Structure

```
readright/
  src/
    app/            App, Sidebar, Toolbar, DocActionBar
    documents/
      DocumentRouter.tsx, FileTypeIcon.tsx, types.ts
      markdown/     parseMarkdown, detectors/*, components, renderNodes, fixtures
      txt/          TextEditor
      pdf/          PdfViewer
      html/         HtmlViewer
      docx/         DocxPane
    settings/       settings (provider+engine), themes, fonts, SettingsPanel, AppearanceMenu
    state/          bridge (IPC), library (SQLite calls)
    styles/         index.css (tokens, fonts, scrollbars, print)
  src-tauri/
    src/            commands, documents, persistence, watcher, app_lifecycle, lib, main
    migrations/     0001_init.sql
    capabilities/   default.json
  public/fonts/     5 variable woff2
  docs/             this file + plan + architecture.html
```

**Rust commands:** `read_document`, `write_document`, `write_document_base64`, `list_pinned`, `list_recent`, `toggle_pin`, `record_recent`, `save_view_state`, `watch_file`.

---

## Run & package

```
pnpm install
pnpm tauri dev          # dev window (HMR)
pnpm test               # detector unit tests
pnpm tauri build        # NSIS installer → Start-menu entry + file associations
```

Installer output: `src-tauri/target/release/bundle/nsis/ReadRight_0.1.0_x64-setup.exe`.

---

## Verified

`tsc --noEmit` clean · 9/9 detector tests · `vite build` clean (pdf.js worker + fonts bundled offline) · `cargo check` clean · release build + NSIS installer produced.

## Deferred to V1.1+

PDF annotation + positioned text layer (real select/search) · OCR (tesseract → cleanup) · BYOK AI (summaries, "explain this", classifier) · MCP server (localhost, read-only) · shared-package extraction into a suite.

## Known limitations

- DOCX editing depends on `@eigenpal/docx-editor-react`; complex Word documents still need real-file dogfooding for round-trip fidelity.
- PDF viewer (virtualized + text layer + zoom) is compile-verified but needs runtime dogfooding on large/real PDFs; in-app find/thumbnails/rotate/outline are increment 2 (see `pdf-viewer-spec.md`).
- Backend file read/write isn't yet path-restricted (allowed-path broker is a pre-public-release task).
- "Read Right" trademark overlaps an existing US literacy brand — clear before any public release.
