# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

Current checkpoint: latest `main` — **verify with `git log -1 --oneline`**. Last committed checkpoint as of 2026-06-02 is `d4134f0 fix: repaint blank scanned pdf pages` (tail of a run of PDF rendering + brand file-association fixes after `dec3e11 fix: enforce accessible local themes`).

> **Pending uncommitted work (2026-06-02, not yet committed):** a PDF scanned-page rendering fix + an audit-driven cleanup are in the working tree. Run `git status --short` before editing. See "2026-06-02 session" below.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/HANDOVER.md` for a cold-start brief.
- Check `docs/FIND_REPLACE_PLAN.md` for find/replace history (Phase 1–3 are shipped; treat its "pending" notes as stale and verify against code).
- Check `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md` for the next planned audit prompt.
- `AGENTS.md` mirrors this file for non-Claude agents.

## Current Status

- Local-first Tauri 2 + React + TS + Vite + Rust document app. **Edits** md/mdx/txt/html/docx; **views** pdf and images. Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02 (txt now edits as plain source in CodeMirror).
- PDF: scanned/image-only pages (JBIG2/JPEG2000/color-managed) now render natively — pdf.js decoder WASM is served at a stable `/pdfjs/` path via the `pdfjsWasmAssets` Vite plugin (content-hashing previously 404'd the decoders and pages painted blank). The old `pdfImageFallback.ts` workaround was deleted.
- Find is unified on the shared `FindBar` across md/html source, markdown preview, interactive HTML, PDF (read-only provider), and DOCX (ProseMirror bridge). Match-case + whole-word supported; regex/cross-doc not yet.
- Vendor DOCX editor (`vendor/docx-editor/`) is **intentionally tracked** for reproducibility; only its `node_modules/` is gitignored. Must not contain nested `.git`/`.github`.
- Site files live under `site/` (privacy + terms pages exist; deploy via `docs/CLOUDFLARE_PAGES_DEPLOY.md`, publishes only `site/`).

## Verification (re-run before new work — tree moves fast)

- `pnpm test` clean: **171/171** across 42 files (2026-06-02 working tree, after the audit cleanup removed dead WYSIWYG tests). Was 149/149 at `dec3e11`.
- `tsc --noEmit` clean · `pnpm build` clean.
- `cargo check` clean — **0 warnings** (the old `display_name_for_path` dead-code warning was removed in `6a19db8`).
- Windows installer: `pnpm build:exe` (= `tauri build --bundles nsis` + `scripts/copy-installer.mjs`, copies `ViewRight_<ver>_x64-setup.exe` to repo root). Dev: `pnpm dev:tauri` (hot-reload, no installer).

## 2026-06-02 session (audit + PDF fix — uncommitted)

- **PDF wasm fix.** `vite.config.ts` gained `pdfjsWasmAssets()` serving `jbig2/openjpeg/qcms` decoders at `/pdfjs/` (dev middleware + build emit); `PdfViewer.tsx` uses `wasmUrl: "/pdfjs/"`. Deleted `src/documents/pdf/pdfImageFallback.ts` + its callers in `PdfViewer.tsx`/`PdfThumbnails.tsx`.
- **View-only de-scope cleanup.** Deleted the dead rich-text `.txt` cluster: `ViewRightTextEditor.tsx`, `RichTextToolbar.tsx`, `richTextMarkdown.ts`, `useRichTextSearch.ts`, `sanitize.test.ts`, `src/types/turndown-plugin-gfm.d.ts`. Dropped deps `marked`, `turndown`, `turndown-plugin-gfm`, `@types/turndown` and their Vite chunk/optimizeDeps entries. **Kept `LinkDialog.tsx`** — still used by the live CodeMirror editor.
- **Security.** Shiki output in `markdown/CodeBlock.tsx` is now `DOMPurify.sanitize`d (verified: preserves `--shiki-light`/`--shiki-dark` CSS vars). Still TODO (needs dev-app eyes): DOMPurify on KaTeX (`markdown/Math.tsx`), pin interactive-HTML `postMessage` origin, drop `allow-same-origin` from `web/LivePreviewPane.tsx`.
- Full audit findings (doc drift, dead code, naming, architecture, security) were triaged this session; the "safe" batch above is applied, the "needs eyes" batch is pending.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. It needs a deep-dive audit and real runtime dogfooding (esp. PDF fidelity on scanned/100+ page/password docs).
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes; only `git add` files you modified.
- Thread context may be stale. Verify against code before making claims.
