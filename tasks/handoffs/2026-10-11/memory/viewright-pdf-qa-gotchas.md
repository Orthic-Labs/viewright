---
name: viewright-pdf-qa-gotchas
description: "How to test ViewRight PDF editing/save: browser QA mocks the PDF IPC (use it first), the \"T\" toolbar tool is source text not an annotation, and the dev-native shell cannot open file pickers."
metadata: 
  node_type: memory
  type: project
  originSessionId: 6cf83310-c241-4d90-888d-047fed1c6a0b
  modified: 2026-09-02T11:35:19.834Z
---

- Browser QA (`?qa=1&doc=pdf`) mocks the PDF edit IPC via src/state/browserQaPdf.ts (in-memory disk, `window.__viewrightQa.pdfDiskLatin1(path)` for byte assertions); `pnpm qa:functional:browser` covers stamp/ink save + second save. Source-text editing (islands) is still native-only. Use this instead of driving the native app.
- PDF toolbar: "T" = **Add text** (source-graph AddText command composed by Rust as subset-font glyphs; grep the file for `/Type0`/`FontFile2`, not the literal string). "Aa" = Edit PDF text. Ink / Highlight / Stamp are the true pdf.js annotation channel (`saveDocument()` bytes).
- Native verification (only when native-only paths matter): `pnpm dev:tauri` builds "ViewRight Dev" (bundle `app.viewright.dev`, ~2 min Rust compile, Vite HMR after). Computer-use needs a separate access grant for that bundle. Its log at `~/Library/Application Support/ViewRightDev/logs/events.jsonl`; webview console errors (incl. ErrorBoundary stacks) stream into the `pnpm dev:tauri` stdout log.
- Installed app diagnostics: Settings → Diagnostics shows the local log WITH details (telemetry `events.jsonl` drops `detail` by design for privacy).
- PDF engine is the published `rightkit-pdf` crate since 2026-10-11 (local `viewright-pdf` crate deleted); its tests run in RightKit. ViewRight Rust tests: `rightkit cargo test --manifest-path src-tauri/Cargo.toml --workspace` (bare `cargo` is hook-blocked). Real-app PDF edit scenario: `src-tauri/qa-e2e/tests/pdf_edit.rs` on `rightkit-qa` + `rightkit-control` under `qa-native`.

**Why:** On 2026-09-02 I wasted time grepping for FreeText after using the "T" tool, and tried to reproduce a native save bug in the browser harness. See [[verify-by-reading-not-grepping]].
**How to apply:** Run `pnpm qa:functional:browser` (or drive `?qa=1&doc=pdf` with CDP) first; go native only for source-text (islands) paths, and check disk bytes by structure, not string.

- `dev-native` (the default `pnpm dev:tauri`) loads the WebDriver plugin; WebKit automation sessions suppress `<input type=file>` choosers, so the stamp picker never opens there. Use `--features bench-native` for a picker-capable dev shell.
- Never `open_application` on the user's machine to drive tests; it steals focus. Prefer the browser harness.
