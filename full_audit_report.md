# ViewRight Application Audit & Architecture Review

**Date:** May 24, 2026
**Repo:** `D:/Claude/viewright`
**Scope:** React frontend (`src/*`), Tauri/Rust backend (`src-tauri/*`), vendored DOCX editor wiring, local document preview and persistence paths.

## Executive Verdict

ViewRight has a strong local-first desktop security architecture. The important foundations are real: file access is brokered in Rust, Tauri capabilities are narrow, external links are allowlisted, local HTML assets are constrained, SQLite access is parameterized, binary document loading uses revocable `viewright-stream` tokens, and most document UI state is split into focused React hooks.

The previous report was directionally useful but overconfident and stale in several places. In particular, it incorrectly described all HTML previews as scriptless, claimed the main app CSP was `default-src 'none'`, treated live loopback preview as deferred, and described `DocumentRouter` keying inaccurately. This rewrite separates the three HTML trust modes and adds missed residual risks.

Current bottom line:

- **Security posture:** Good for a local document app, with clear trust boundaries.
- **Main correction:** Local `.html` files have both Safe and Interactive modes. Interactive mode intentionally executes local scripts inside a confined sandbox.
- **Main missed risks:** async listener cleanup, active-file-only watcher gaps, session-long file grants, local telemetry retention, and incomplete real-file DOCX/PDF dogfood.

---

## 1. Security Architecture And Threat Model

### 1.1 Path Broker And File Grants

ViewRight does not expose broad filesystem APIs to the renderer. File access flows through `PathBroker` in `src-tauri/src/path_broker.rs`.

What is true:

- `normalize_existing_file` canonicalizes existing files and rejects directories.
- `normalize_write_target` canonicalizes an existing file or the parent of a new file target.
- `grant_existing_file_path` and `grant_save_target_path` add exact normalized paths to the broker's allowed set.
- `require_existing_file` and `require_write_target` reject ungranted paths before reads/writes.
- Recents/pinned entries are returned as opaque `known:<hex>` tokens, not raw paths.
- Recent-file tokens are OS-random and one-shot: `grant_known_token` consumes the token on first use.
- `KNOWN_TOKEN_CAP = 256` bounds the known-token map/order memory footprint.

Important nuance:

- The broker is an **authorization gate**, not a full confidentiality wall after a file is opened. Once a document is open, the renderer necessarily knows the granted path and document content.
- Broker grants are retained for the app session. Closing a tab does not revoke that path from `PathBroker.allowed`.
- This is acceptable for a trusted app renderer, but a future XSS/webview compromise would have access to files granted earlier in the same session. A tighter model would revoke grants on close and/or track grants per open document.

### 1.2 Tauri Capability Surface

The Tauri capability file is narrow: `src-tauri/capabilities/default.json` enables core/window/webview/event permissions used by the app chrome and event flow. There is no Tauri shell plugin or generic filesystem plugin exposed to the renderer.

The backend command list is explicit in `src-tauri/src/lib.rs`, and filesystem-affecting commands route through the broker.

### 1.3 Revocable Binary Streaming

The app no longer mirrors opened binary files into Tauri's asset-protocol scope. `read_document` now mints an opaque OS-random broker-owned stream token for PDF/DOCX/image documents, and the frontend converts that token through the custom `viewright-stream` protocol instead of converting a filesystem path. `revoke_path` removes stream tokens for the closed file, so old binary viewer URLs stop resolving immediately and do not become valid again if the same file is reopened later.

This is a strong design choice:

- PDF/DOCX open avoids base64 IPC.
- PDF range requests still work through `viewright-stream`.
- Binary save still uses base64 for DOCX, but it is capped at 150 MB in `src-tauri/src/documents.rs`.
- Relative HTML asset reads use separate commands with type and size limits.

### 1.4 External Links

`open_external` in `src-tauri/src/commands.rs` allowlists only `http://`, `https://`, and `mailto:` schemes, case-insensitively. The frontend also installs an app-level `window.open` guard in `src/state/bridge.ts`, which is important because vendored/editor code may call `window.open` directly.

One small hardening improvement: `external_scheme_allowed` trims leading whitespace for checking but `open_external` passes the original string to `opener::open`. It would be cleaner to pass the trimmed URL.

### 1.5 Persistence And SQL Safety

Persistence uses `rusqlite` with parameterized statements in `src-tauri/src/persistence.rs`. This avoids SQL injection for recents, pins, and view state.

The database is normal bundled SQLite, not SQLCipher. This is explicit in `src-tauri/Cargo.toml`. That is acceptable because the database stores app metadata, not document bodies or secrets, but the distinction matters: paths, filenames, recents, pins, and view state are not encrypted at rest.

If the on-disk DB cannot be opened, `src-tauri/src/lib.rs` falls back to an in-memory DB so startup does not hard-crash.

### 1.6 Local Telemetry

`src/state/telemetry.ts` records loads, errors, unhandled rejections, and custom lifecycle events into a localStorage ring buffer. It does not send network telemetry.

Missed by the previous audit:

- There is no privacy toggle for this local telemetry.
- There is no UI to clear it.
- It may contain filenames, error details, or route/search context depending on future `logEvent` callers.

This is not a network privacy issue, but it is still persisted renderer data.

---

## 2. HTML, Web Preview, And CSP

This is where the previous report needed the most correction.

ViewRight has **three different web-content trust modes**.

### 2.1 Safe Local HTML Preview

Safe mode is implemented by `src/documents/html/HtmlViewer.tsx`.

Security controls:

- Renders via `srcDoc` in an iframe.
- Uses `sandbox="allow-same-origin"` and deliberately omits `allow-scripts`.
- Runs DOMPurify over the document.
- Forbids high-risk tags such as `script`, `iframe`, `object`, `embed`, and `form`.
- Injects a per-document CSP meta tag with `default-src 'none'`.
- Allows only inline styles plus `data:`/`blob:` images and `data:` fonts inside the iframe.
- Uses brokered local asset inlining from `htmlInline.ts` and `read_relative_asset`.
- Intercepts local relative links and external links through brokered routes.

The previous report's scriptless iframe statement is true only for this Safe mode.

### 2.2 Interactive Local HTML Preview

Interactive mode is implemented by `src/documents/html/HtmlDocument.tsx` and `src/documents/html/htmlInteractive.ts`.

This mode is intentionally different:

- It uses `sandbox="allow-scripts"`.
- It does **not** include `allow-same-origin`, so the iframe has an opaque origin and cannot read the app DOM.
- It injects a CSP with `default-src 'none'`, `connect-src 'none'`, `form-action 'none'`, and only inline/blob scripts.
- It preserves inline scripts/event handlers from the local file.
- It inlines same-folder classic `.js`/`.cjs` scripts through `read_relative_script`, capped at 2 MB and containment-checked by Rust.
- Link navigation is bridged through `postMessage`, with parent-side checks for both `event.source` and a per-tab session id.

This is a reasonable "trusted local file, confined execution" design, but it is not scriptless. A malicious local HTML file could still burn CPU, show deceptive UI inside the iframe, or exploit browser engine bugs. It should be described as **confined interactive execution**, not "inert HTML."

### 2.3 Live Loopback Preview

The previous report said this was deferred. That is false.

Live URL preview exists:

- `Open URL...` is wired in `src/app/App.tsx` and `src/app/chrome.tsx`.
- `normalizeLivePreviewUrl` accepts only `http(s)` loopback hosts: `localhost`, `127.0.0.1`, and `::1`.
- `LivePreviewPane.tsx` renders the URL in an iframe with `sandbox="allow-scripts allow-same-origin allow-forms"`.
- The app blocks framing its own origin.

This mode is intentionally a local developer-server browser pane. It has a different trust posture from local file preview and does not grant filesystem authority.

### 2.4 Main App CSP

The main Tauri CSP is not `default-src 'none'`.

Current production CSP in `src-tauri/tauri.conf.json` starts with:

```text
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';
style-src 'self' 'unsafe-inline';
...
frame-src ... loopback hosts ...
```

That policy is pragmatic for React, pdf.js, DOCX styling, revocable binary streaming, and loopback iframes. The strict `default-src 'none'` policies are injected into the Safe/Interactive `srcDoc` documents, not the whole app shell.

---

## 3. React Architecture And Code Quality

### 3.1 Modular Hook Composition

The React shell is well factored:

- `App.tsx` composes the shell and dialogs.
- `useDocumentTabs` owns open tabs, edits, active path, and DOCX dirty state.
- `useLibrary` owns recents/pins.
- `useDocuments` owns open/save/print, close prompts, watcher/session/launch wiring.
- `useViewState` owns per-document view state.
- `useSearchController` owns shared find/replace UI state.
- `useCommandPalette` builds command entries.

This is a real improvement over a monolithic app component. Avoid "100% clean" language, though. There are still lifecycle and product-risk issues listed below.

### 3.2 DocumentRouter Keying

The previous report's JSX snippet was inaccurate. `App.tsx` does not render:

```tsx
<DocumentRouter key={doc.path} ... />
```

Instead, `src/documents/DocumentRouter.tsx` keys each heavy viewer internally by `doc.path`. That still achieves the intended behavior: switching documents remounts the active viewer, which clears viewer-local search/listener state and re-registers the current `SearchProvider`.

### 3.3 SearchProvider Contract

The unified `SearchProvider` contract in `src/documents/types.ts` is real and useful. Implementations exist for:

- PDF search via `usePdfSearch.ts`.
- Rich TXT via `ViewRightTextEditor.tsx`.
- Source textarea views via `TxtEditor.tsx`.
- Markdown preview via `MarkdownView.tsx`.
- Safe HTML preview via `HtmlViewer.tsx`.
- DOCX via `DocxPane.tsx` and its bridge.

Nuance:

- Interactive local HTML does not currently expose a search provider.
- Live loopback web previews do not expose a search provider.
- PDF search is intentionally approximate around text-item/span boundaries.

### 3.4 Dynamic Imports

Dynamic imports of Tauri APIs in click handlers and bridge functions are not inherently "AI slop" here. They keep plain browser/Vite testing usable and avoid touching Tauri APIs outside the desktop runtime.

There is, however, one real lifecycle issue:

`useDocuments.ts` registers `open-file` and `file-changed` event listeners by resolving async promises and pushing unlisten callbacks into an array. If the effect cleans up before those promises resolve, the eventual unlisten callback can be lost. This is the same async cleanup class of bug that the prior wrong-project audit described elsewhere.

Recommended fix pattern:

- Store each unlisten promise.
- In cleanup, mark disposed and call resolved unlisteners.
- If a promise resolves after disposal, call it immediately.

---

## 4. Missing Or Incomplete Areas

### P1: Active-File-Only Watcher Can Miss Background Tab Changes

`src-tauri/src/watcher.rs` intentionally holds only one active watcher. `useDocuments.activate` re-arms the watcher for the active file.

Risk: if a background tab's file changes while it is not being watched, the app may not notice when the user returns to that tab. There is no visible mtime/hash check on activation. A later save from stale in-memory content could overwrite external changes.

Recommended fix:

- Store last-seen file metadata/content hash per open file.
- On activation, stat or hash the file before arming the watcher.
- If it changed while inactive, show the same conflict flow used for live watcher events.

### P1: Session-Long Grants Are Not Revoked On Tab Close

Path grants remain in the broker for the lifetime of the app session. This is simpler, but it increases blast radius if the renderer is compromised after many files have been opened.

Recommended fix:

- Track grants by document/tab.
- Revoke the exact path when the final tab using it closes.
- Keep save targets granted only while relevant.

### P1: Interactive HTML Needs Explicit Product Framing

Interactive HTML is useful, but the UI/reporting should not imply all local HTML is inert. It executes local scripts by default for `.html` documents.

Recommended hardening:

- Make the mode label explicit: "Interactive" vs "Safe".
- Consider defaulting unknown local HTML to Safe if the app is positioned as a reader, or keep Interactive but show a one-time trust hint.
- Add a "stop preview" or reload/kill affordance for runaway scripts.

### P2: Text Encoding Selection

`src-tauri/src/documents.rs` accepts only UTF-8 text and uses `String::from_utf8_lossy` for invalid bytes. That does **not** decode Windows-1252/Latin-1 correctly; it replaces invalid byte sequences with replacement characters and marks the document as lossy.

Recommended fix:

- Add encoding detection/selection for TXT/MD/HTML source paths.
- Preserve original encoding on save unless the user opts into UTF-8 conversion.

### P2: Large Text File Strategy

Text open/save is capped at 20 MB. That prevents crashes, but it means the previous report's "support 50 MB+" recommendation is still a real gap.

Recommended fix:

- Add a large-file read-only/source-only mode.
- Avoid rich WYSIWYG and full-document search indexing for very large files.
- Consider chunked read/search for TXT/MD.

### P2: Export Roadmap And PDF Protection Are Deferred

Print-to-PDF already works through the OS print flow, but ViewRight does not currently have a native "Export to PDF" pipeline or PDF protection/encryption flow.

Deferred export/protection items:

- Native PDF export beyond the current print dialog.
- Password-protected/encrypted PDF output via a pinned, verified qpdf binary bundled with the app.
- Markdown export targets such as standalone HTML and DOCX.
- Large-file TXT export/search behavior that avoids loading/rendering entire files.

qpdf is the right technical direction for robust PDF protection, but it should be treated as release work: pin the qpdf version, verify the binary/checksum/signature, include license notices, bundle required Windows runtime files, and test the packaged installer output.

### P2: DOCX Fidelity Matrix Exists But Is Not Complete

`docs/QA_MATRIX.md` already lists the right DOCX fixture corpus: tables, images, headers/footers, footnotes, comments, tracked changes, fonts, page breaks, and TOC.

Current gap: many of those rows remain unchecked. The gap is not "create a matrix"; it is "finish the real-file dogfood and record evidence."

### P2: PDF/DOCX Real-File Dogfood Still Matters

The code has good architecture, but static review cannot prove:

- PDF text-layer alignment on many real PDFs.
- Password/scanned/mixed-orientation PDF behavior.
- DOCX round-trip fidelity in Word/LibreOffice.
- DOCX comments/tracked-changes preservation.

The existing `docs/QA_MATRIX.md` is the right place to continue tracking this.

### P2: Local Telemetry Controls

If ViewRight makes strong privacy claims, add:

- A settings toggle for local diagnostic logging.
- A "clear diagnostics" button.
- A cap and schema review for anything logged through `logEvent`.

---

## 5. Microsoft Defender And SmartScreen

There is no code-level Microsoft Defender integration required for ViewRight. Defender and SmartScreen operate at the OS level and scan the installer, executable, DLLs, and runtime behavior.

What ViewRight should do for release:

- Code-sign the NSIS installer and installed executable.
- Prefer an EV certificate if instant SmartScreen reputation is important; a standard certificate can still work but reputation usually accrues over time.
- Submit release builds to the Microsoft Security Intelligence portal before public distribution, especially while reputation is new.
- Keep avoiding AV heuristics: no arbitrary shell execution, no startup registry tricks, no unsigned DLL loading, no broad filesystem access.

Do not claim signing "guarantees" no warning. It reduces risk and builds reputation; Microsoft can still flag binaries.

---

## 6. Corrected Summary Table

| Area | Status | Notes |
|---|---|---|
| Path broker | Strong | Tokenized recents/pins and brokered reads/writes are real. Grants persist for session. |
| Tauri permissions | Strong | Narrow capabilities, no shell/fs plugin exposed. |
| Safe HTML preview | Strong | DOMPurify, no scripts, strict iframe CSP, brokered asset/link handling. |
| Interactive HTML preview | Useful but higher risk | Scripts intentionally run in opaque-origin sandbox with no network. Needs clear UX framing. |
| Live loopback preview | Implemented | Loopback-only web tabs exist. Prior report was stale. |
| Main CSP | Reasonable | Not `default-src 'none'`; shell policy allows what the app needs. |
| External links | Strong | `http(s)/mailto` allowlist plus `window.open` guard. |
| SQLite | Safe for injection | Parameterized. Not encrypted. Stores metadata only. |
| React structure | Good | Hook split and viewer keying are real. Avoid "100% clean" claims. |
| Search unification | Mostly complete | Shared bar covers text/source/Safe HTML/PDF/DOCX; Interactive HTML and live web previews remain out. |
| Watcher/conflict model | Partially resolved | Activation-time fingerprint checks now catch background-tab edits; runtime dogfood still owed. |
| Async listener cleanup | Resolved | `useDocuments` listener cleanup now uses the disposed guard. |
| TXT encoding/large files | Partially resolved | Legacy encoding detect/preserve is implemented; large-file mode/20 MB cap remains deferred. |
| Exports/PDF protection | Deferred | OS print-to-PDF exists; native export targets and qpdf-backed protection are not implemented. |
| DOCX/PDF dogfood | In progress | QA matrix exists; real-file evidence is still incomplete. |

---

## 7. Practical Next Steps

1. Fix async Tauri event listener cleanup in `useDocuments.ts`.
2. Add activation-time mtime/hash checks for open files so background-tab changes cannot be missed.
3. Add broker grant revocation on tab close.
4. Clarify Interactive vs Safe HTML in UI/docs, and add a way to stop/reload runaway interactive previews.
5. Add text encoding selection or at least preserve/label non-UTF-8 files more explicitly.
6. Keep export work deferred and scoped: native PDF export/protection with verified qpdf, Markdown-to-HTML/DOCX, and large-file TXT export/search.
7. Finish `docs/QA_MATRIX.md` real-file dogfood for DOCX/PDF edge cases.
8. Add local telemetry controls before making privacy claims.
9. Code-sign release binaries and submit final installers to Microsoft for reputation review.

---

## 8. Resolution Log (2026-05-24)

Worked as a single pass. All changes gated: `tsc --noEmit` clean · `vitest` 70/70 · `vite build` clean
(chunk-size warnings only) · `cargo test` 27/27 · `cargo check` clean (one pre-existing dead-code
warning). **Self-verified only — runtime dogfood is still owed (see `state.md`).**

| # | Item | Status | Where |
|---|---|---|---|
| §1.4 | `open_external` opens the trimmed URL | ✅ Done | `commands.rs::open_external` |
| 1 | Async listener cleanup (`disposed` guard) | ✅ Done | `useDocuments.ts` OS/watcher effect |
| 2 | Activation-time fingerprint (mtime+size) check | ✅ Done | `documents.rs::fingerprint`, `file_fingerprint` cmd, `useDocuments.activate` |
| 3 | Broker grant + binary stream revocation on tab close | ✅ Done | `path_broker.rs::revoke_path`, `binary_stream.rs`, `revoke_path` cmd, `useDocuments.doClose` |
| 4 | Interactive vs Safe framing + stop/reload | ✅ Done | `HtmlDocument.tsx` (badge + Stop), View menu already labelled |
| 5 | TXT encoding detect / faithful decode / preserve | ✅ Done | `documents.rs` (`encoding_rs`+`chardetng`), banner in `App.tsx` |
| 8 | Local telemetry controls (toggle + clear) | ✅ Done | `telemetry.ts`, `settings.tsx`, `SettingsPanel.tsx` (Privacy) |
| 6 | Native exports / PDF protection / large-file TXT | ⏳ Deferred | Out of this pass's scope; remains scoped-deferred per the audit |
| 7 | QA_MATRIX real-file DOCX/PDF dogfood | ⏳ Deferred | Needs real fixtures + Word/LibreOffice + running app |
| 9 | Code-sign + Microsoft reputation submission | ⏳ Deferred | Needs a code-signing cert + installer build + MS submission |

**Known residual on #3 (revocation):** binary viewer URLs are now revoked with the tab via
`viewright-stream` tokens. HTML in-session sub-page grants made during navigation still are not
individually revoked when the tab closes; that remains narrower than the original session-long
all-grants blast radius and is documented in `path_broker.rs::revoke_path`.

**Note on #4:** the audit suggested *considering* defaulting unknown local HTML to Safe. The default
stays Interactive — the deliberate local-site-preview product decision recorded in `state.md`. The
explicit "scripts run" badge + Stop button provide the trust framing and the kill affordance the audit
asked for without reversing that decision.

**Note on #5 semantics change:** `lossy` previously meant "not valid UTF-8, decoded with replacement
chars." It now means "even the detected encoding couldn't decode cleanly." A correctly-detected legacy
file (e.g. Windows-1252) is no longer flagged lossy — it's labelled with its encoding and preserved on
save. The `App.tsx` banner was updated to match (warning vs. informational).
