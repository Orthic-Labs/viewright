# ReadRight — Plan (V1 Wedge)

A desktop document reader whose reason to exist is **markdown rendered like a premium document, not a wiki page** — backed by a **pinned daily-files sidebar** so the things you read every day are one click away and reopen exactly where you left them. TXT gets real typography; PDF gets fast page rendering (selectable/searchable text layer is V1.1). Everything else is deferred until the core reader loop is something used daily and trusted.

**Building stance:** personal tool first, public release downstream. Every V1 decision optimizes for "I open this every day and trust it" over feature parity with Notepad / Reader / Word.

**Build location:** standalone Tauri 2 app at `D:\Claude\readright\`, matching HeardRight's shape (Tauri 2 + React 18 + TS + Vite 5). There is **no `right-suite` / `right-ui` / `rightkit` monorepo** — that was an assumption in the prior draft and does not exist. Shared packages get **extracted later**, only from components that survive daily use. Day-one dependency on a non-existent workspace is removed.

**Name caution:** "Read Right" overlaps an active US literacy-education brand ([readright.com](https://www.readright.com/)). Different software category, but similarity + related goods can create USPTO refusal risk — run clearance before any logo/domain/public release. The whole "*Right*" family (HeardRight / MailRight / ReadRight) compounds the collision surface, so clear the family, not just one domain. ~30 min due diligence before public work; not blocking for the personal build.

---

## The Wedge (what V1 actually is)

```
ReadRight V1 =
  markdown rendered beautifully
  + semantic detectors
  + pinned daily files
  + TXT viewer
  + PDF viewing only
  + restore last state
```

The semantic markdown engine **is the product**, not a Phase 2 enhancement. It is the only non-commodity part — TXT/PDF viewers are table stakes. Build it first, against fixture tests and real documents.

**Deferred (V1.1+):** DOCX, HTML sandbox, PDF annotation, form fill, OCR, BYOK AI, MCP server, monorepo extraction. Each is real work that adds weeks; none is needed to prove the reader loop.

---

## Detector Confidence — internal, not user-facing

Confidence is an engine signal, never a default UI element. A premium reader does not say "I'm 72% sure this is a stepper" — that reads as broken, not honest.

```
high confidence  -> render semantic component
low confidence   -> render normal markdown (silent fallback)
explicit hint    -> force component  (<!-- readright: stepper -->)
dev mode         -> show detector / debug metadata
```

Precision over recall: a missed component is invisible; a wrong component is a trust-killer. Tune detectors to fall back silently rather than guess. Debug metadata lives behind a dev-mode toggle for tuning, off for everyone else.

---

## Stack (V1)

| Layer | Choice |
|---|---|
| Shell | Tauri 2 |
| Webview UI | React 18 + TypeScript + Vite 5 (matches HeardRight) |
| Styling | Tailwind |
| Backend | Rust (serde, rusqlite, notify) |
| MD parsing | `unified` + `remark` + `remark-gfm`; custom remark plugin for semantic detection (TypeScript, in webview) |
| PDF | `pdf.js` — renders pages; text extraction started (positioned selectable/searchable text layer = V1.1). **No annotation in V1.** |
| TXT | monospace display, bundled font, proper size/line-height. No parsing, no smart-render. |
| File watch | `notify` crate, 100ms debounce |
| Storage | SQLite via `rusqlite` (bundled — no SQLCipher/Perl dep) — pinned, recents, view state only |
| Settings | `tauri-plugin-store` (JSON) |
| Fonts | bundled woff2 (Inter, Source Serif Pro, JetBrains Mono), local asset protocol, no CDN |
| Packaging | NSIS installer (Windows primary) |
| Updates | Tauri updater → R2 manifest (wire at public-release phase) |

Fonts total ~600KB. Verify zero external font requests in DevTools Network on first launch.

---

## Build Architecture

```
D:\Claude\readright\
  src\
    app\                 # shell, sidebar, tabs, toolbar
    documents\
      DocumentRouter.tsx
      markdown\
        parseMarkdown.ts
        detectors\
          callout.ts
          stepper.ts
          comparison.ts
          faq.ts
          frontmatter.ts
          richTable.ts
        components\
        fixtures\
      txt\
      pdf\
    state\               # pinned, recents, view state
    settings\
    styles\
  src-tauri\
    src\
      commands.rs        # Tauri IPC
      documents.rs       # file open/read metadata
      persistence.rs     # SQLite
      watcher.rs         # notify debounce
      app_lifecycle.rs   # single instance, file associations later
    migrations\
    resources\fonts\
```

---

## Semantic Detectors (the product)

Six deterministic detectors, each a pure function over the remark AST that emits either a semantic node or `null` (silent fallback). Each ships with fixtures.

1. **frontmatter** → document header card
2. **callout** → GFM `> [!TIP|WARNING|NOTE|IMPORTANT|CAUTION]`
3. **stepper** → numbered list under a process-keyword heading, or explicit `<!-- readright: stepper -->` hint
4. **comparison** → paired headings + bullet lists (pros/cons cards)
5. **faq** → sequence of `### Q:` headings → accordion
6. **richTable** → sortable, sticky header, optional bar viz for numeric columns

**Fixture-driven from day one.** `detectors/fixtures/` holds real markdown samples (true positives + adversarial near-misses that MUST fall back to plain). A detector change that flips a fixture is a test failure. This is where false positives get caught before they reach the reader.

Detector logic lives in TypeScript so it can later run as a browser extension or CLI without a Rust port.

---

## Architecture Decisions (V1)

- **No SQLite on the render hot path.** Rendering is React-over-AST built from the file on disk. SQLite holds user state only: pinned, recents, view state.
- **Detectors are pure, testable functions** returning semantic-node-or-null. No side effects, no I/O — fixture-testable in isolation.
- **File watch** via `notify`, 100ms debounce. External edits (e.g. in VSCode) reload instantly. ReadRight is a *reader* paired with any editor.
- **PDF** renders pages only in V1; raw text is extracted but the positioned text layer (real selection/search UX) is V1.1. No annotation, no form fill — those land in V1.1 and need a portability spike first (pdf-lib annotation fidelity across Acrobat/Preview is the riskiest deferred feature).
- **Theme tokens** as CSS variables; root carries `data-theme`/`data-primary`, Tailwind reads vars. Inherit HeardRight's copper-on-dark default. (Local to this app in V1; extract to a shared package only if MailRight materializes.)
- **Single instance** via `tauri-plugin-single-instance`; opening a file when running reuses the window.
- **Window:** 1100×750 default; restore size + sidebar width + last file/view/scroll on launch.
- **Tauri CSP** strict. File associations (`.md`, `.mdx`, `.txt`, `.pdf`) registered on install via opt-in dialog — wire at packaging phase, not day one.

---

## SQLite Schema

```sql
CREATE TABLE pinned_files (
  path TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  format TEXT NOT NULL,          -- 'md' | 'mdx' | 'txt' | 'pdf'
  sort_order INTEGER NOT NULL,
  pinned_at INTEGER NOT NULL
);

CREATE TABLE recent_files (
  path TEXT PRIMARY KEY,
  format TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  last_view TEXT,                -- 'preview' | 'source' | 'split'
  last_scroll_pos INTEGER DEFAULT 0
);

CREATE INDEX idx_recent_by_opened ON recent_files(opened_at DESC);
```

Settings (theme, font, dev-mode toggle) → `tauri-plugin-store` as JSON.

---

## First Useful Milestone

1. Standalone Tauri app runs (`pnpm tauri dev` opens a window).
2. Open `.md`, `.txt`, `.pdf` from menu / drag-drop.
3. Pin files; pins survive restart and load on launch.
4. Restore last file, view mode, and scroll position.
5. Markdown semantic rendering: callouts, steppers, comparisons firing via fixtures.
6. Low-confidence detections silently fall back to normal markdown.
7. PDF renders pages; text extraction started (positioned select/search layer is V1.1) — no annotation.

That milestone proves the reader loop. Everything after is incremental.

---

## Week 1 Prototyping Kit

**Day 1 — scaffold.** `cargo create-tauri-app` (React + TS + Vite + pnpm) into `D:\Claude\readright\`, matching HeardRight. `pnpm tauri dev` opens a window. Bundle Inter + Source Serif Pro + JetBrains Mono as woff2; verify zero external font requests in DevTools.

**Day 2 — file open + TXT.** Native open dialog (`tauri-plugin-dialog`). Read file in Rust, return to webview. TXT as `<pre>` in JetBrains Mono with proper size/line-height. Drag-and-drop.

**Day 3 — markdown + first detector.** Wire `unified` + `remark` + `remark-gfm`. Render basic markdown. Add the **callout** detector + component. Preview/Source/Split toggle. Stand up `detectors/fixtures/` and the test harness.

**Day 4 — stepper + comparison detectors.** Custom remark plugin walks the AST, emits semantic nodes or falls back to null. Iterate against real markdown + adversarial fixtures. This is the heart of the product.

**Day 5 — pdf.js + persistence skeleton.** Embed pdf.js, open a real PDF, confirm page render + text extraction (positioned text layer deferred to V1.1). Stand up SQLite (pinned/recents/view state) and restore-last-state. Settings panel skeleton (theme + font only).

---

## V1.1 (after the reader loop is trusted)

Ordered by independent value, each gated on the spike noted:

| Feature | Note |
|---|---|
| DOCX editing | Superseded by V1 implementation: `@eigenpal/docx-editor-react` editable client-side round-trip. Continue dogfooding with complex Word files for fidelity. |
| HTML sandbox | sanitized render in sandboxed iframe, strict CSP (`default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src self`) + DOMPurify, view-source toggle. |
| PDF annotation + form fill | `pdf-lib`, stored inside the PDF (portable). **Needs an early spike** — annotation fidelity across Acrobat/Preview is the riskiest deferred feature. |
| Premium PDF export | Tauri webview print + custom print CSS. |
| OCR | `tesseract-rs` local recognition → optional BYOK cleanup → invisible text layer. Stage 2 disableable for fully-offline. |
| BYOK AI | OpenAI-compatible client. Ambiguous-pattern classifier (improves detector accuracy, never user-visible), doc summary, "explain this section". Defaults OFF, per-use data-egress notice. |
| MCP server | localhost-only, random port, read-only over pinned/recent set. Default OFF for public release. |

---

## V2

LaTeX/math (KaTeX), plugin system, multi-window, monorepo extraction (`right-ui`/`rightkit`) **only** from components proven across two shipping apps.
