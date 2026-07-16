# ViewRight Architecture

Updated: 2026-06-28
Current tip: Run `git log -1 --oneline` to verify the working tip (pinned hashes go stale).
Stack: Tauri 2, Rust, React 19, TypeScript, Vite 8, SQLite, Qwik 2 SSR, RightApps, Hetzner, R2.

ViewRight is a local-first desktop document app. The product principle is simple:
the user opens a file, the Rust backend grants exactly that file, and the React
renderer presents the right editing or viewing surface without gaining blanket
disk access.

## System Shape

```text
OS entry points / dialogs / drag-drop / recents
  -> Rust path broker and document commands
  -> brokered document token or stream token
  -> React app shell
  -> format-specific pane
  -> active-pane save/find/print handlers
```

Major layers:

| Layer | Owner | Responsibility |
|---|---|---|
| Desktop shell | Tauri and Rust | windows, menus, file associations, dialogs, commands |
| File authority | `src-tauri/src/path_broker.rs` | canonicalize and grant file access, stream binary files, reject arbitrary renderer paths |
| Document IO | `src-tauri/src/commands/document_io.rs`, `src-tauri/src/documents.rs` | classify, decode, read, write, backup-safe saves |
| Persistence | `src-tauri/src/persistence.rs` | recents, pinned files, session tabs, view state |
| Renderer bridge | `src/state/tauriBridge.ts` | typed frontend boundary for Tauri commands |
| App shell | `src/app/*` | tabs, sidebar, command palette, settings, session restore |
| Format panes | `src/documents/*` | Markdown, TXT/source, HTML, PDF, DOCX, image, web preview |
| Site/server | RightApps, R2, Hetzner (site source NOT in this repo) | Qwik SSR marketing site on Hetzner (PM2, `~/sites/viewright/qwik` — lives on the box, not this repo); checkout redirects; license/update authority via RightApps API; installer/update artifacts on R2; Cloudflare = DNS/proxy/CDN in front of Hetzner |

## File Authority

The renderer should not manufacture file access.

Allowed entry points:

- native open/save dialogs
- drag and drop
- OS file association and cold launch
- second-instance file handoff
- recents and pinned files
- same-folder image paging after the active image is granted
- HTML relative links/assets after folder containment checks
- explicit user-provided local paths (Open URL dialog input, open-from-clipboard paste) via `open_linked_document`
- re-granting a path ViewRight itself just wrote (save-as, duplicate, DOCX save-as) via `regrant_saved_target`

Security invariants:

- The renderer receives opaque broker grants, not arbitrary authority. There is no generic "grant any existing path" command; grants are minted only through purpose-scoped Rust commands (`src-tauri/src/commands/dialogs.rs`) that each state their own precondition:
  - `open_linked_document(from, target)` — when `from` is present it must already be a granted path (anchors the new grant to an existing one, e.g. a link resolved from an open document); when `from` is absent, `target` is a path the user explicitly typed or pasted into a ViewRight-owned surface, the same trust level as a native open-dialog result.
  - `regrant_saved_target(path)` — refuses any path outside the last few paths written by `write_document`/`write_document_base64` (tracked in a small ring on `PathBroker`), so it cannot be used to grant an arbitrary file.
- Binary documents are served through revocable `viewright-stream` tokens.
- Unsupported binaries are rejected cleanly.
- Local HTML relative access is folder-confined.
- Explicit web navigation is allowlisted to `http` and `https` and opens in ViewRight web tabs by default; `mailto` and the right-click "open in browser" escape hatch route through the OS opener.
- Interactive HTML may run scripts, but it runs in an opaque-origin sandbox and never has same-origin access to the app.
- The Tauri capability boundary (`src-tauri/capabilities/default.json`) enumerates core/window/updater/http plugin permissions only — Tauri 2.11.x has no mechanism to scope the app's own `#[tauri::command]`s per-capability (that boundary is entirely the `generate_handler!` registration list in `lib.rs` plus each command's own broker checks above); nothing was added there that would not actually restrict anything.

## App Shell

The shell is tab-first:

- open tabs remain mounted for fast switching
- inactive panes are hidden with `visibility:hidden` so WebView2 iframes do not reload
- on Windows, a minimized/hidden window schedules WebView2 `TrySuspend()` after an idle delay; restore/focus cancels the timer and calls `Resume()`. Rust-side file watching, session state, single-instance handoff, and other native services continue independently.
- save, print, find, and global key handlers are active-pane scoped
- session restore brings back file-backed tabs across relaunches
- unsaved drafts and close prompts protect local edits
- collapsed-sidebar close controls are hover-scoped, not sticky: closing an inactive tab leaves the
  active document visible, closing the active tab clears `activePath` and shows the empty state, and the
  overhanging close X hides after every close instead of re-anchoring to another tab

The command palette, menus, sidebar, and settings are shell features. Format panes register their current capabilities upward instead of letting the shell guess what can be saved, printed, searched, or switched.

## Format Surfaces

| Format | Surface | Engine |
|---|---|---|
| TXT and code-like text | source editor | CodeMirror 6 |
| Markdown/MDX | preview plus source | unified/remark, custom semantic detectors, CodeMirror |
| HTML | interactive preview, safe preview, source drawer | sandboxed iframe, DOMPurify, CodeMirror |
| loopback URL | dev preview | sandboxed iframe plus device-width chrome |
| PDF | read-only viewer | pdf.js plus decoder WASM served at `/pdfjs/` |
| DOCX | editable document surface | vendored Eigenpal DOCX editor and ProseMirror |
| images | viewer/editor | browser decoding plus Fabric-based editing |

## Search Architecture

Search is provider-based. The shared Find bar talks to whichever provider the active surface registers.

| Surface | Find | Replace |
|---|---:|---:|
| TXT, Markdown source, HTML source | yes | yes |
| Markdown preview | yes | no |
| HTML interactive/safe preview | yes | no |
| PDF | yes | no |
| DOCX | yes | yes |

Cross-document search runs across mounted open tabs. Regex and filesystem-wide search are not built.

## Licensing And Updates

The app is free with all features. A license unlocks lifetime access to the paid update stream.

Production server authority lives in the Qwik SSR site and RightApps backend on Hetzner:

| Endpoint | Purpose |
|---|---|
| `POST /v1/licenses/activate` | exchange a `VR-...` key for an activation token |
| `POST /api/licenses/deactivate` | release a device activation through the RightApps backend |
| `GET /releases/latest.json` | token-gated Tauri updater manifest |
| `https://store.viewright.cc/checkout?sku=...` | RightApps checkout and Stripe payment flow |
| RightApps admin API | license issuance and release registration |

Live route authority:

- The production marketing site (content, pricing, downloads, legal pages, documentation, changelog
  and comparison pages) is Qwik SSR source living on Hetzner at `~/sites/viewright/qwik` — **not** in
  this repo; there is no `qwik/` directory here. It is served by PM2. Cloudflare provides DNS/proxy/CDN
  in front of Hetzner — not Cloudflare Pages hosting.
- `/checkout/` on `viewright.cc` redirects to `store.viewright.cc/checkout`, preserving the selected SKU when possible.
- `site/` is a legacy static snapshot only. Do not treat it as production evidence.
- `functions/` — these are standalone Cloudflare Worker functions (NOT Cloudflare Pages site hosting,
  which has been removed). The per-app license Workers (`functions/api/licenses/`) have been deleted
  from this repo — they were superseded by the unified RightApps API on Hetzner. Remaining:
  `functions/releases/latest.json.ts` is the Tauri updater thin-proxy still called at
  `viewright.cc/releases/latest.json` (legacy compatibility; decommission after old installed app
  versions age out). `functions/api/checkout/intent.ts` is the pre-RightApps checkout-intent proxy
  (legacy; superseded). `functions/_lib/` provides shared CORS/rate-limit helpers. Do not add new
  license or checkout authority to `functions/`.

Activation tokens are stored in the OS keyring. The installed app keeps working forever without a token; the token only gates the paid updater manifest.

Remaining release/revenue gates:

- smoke-test the live RightApps checkout, webhook, key email and activation path
- publish the first signed paid-release manifest through RightApps
- keep Windows installer signing evidence current before public release claims

## Release Architecture

Packaging targets:

- Windows: NSIS installer, Start menu shortcut, file associations, and per-association document icons registered through the post-install hook
- macOS: `.app` and `.dmg` with matching document icons declared through merged `CFBundleDocumentTypes`; signed/notarized local builds work, but broader native release dogfood is still required before broad public rollout
- Linux: AppImage and deb builds

The canonical local release/audit gate is `pnpm verify`: TypeScript, Vitest, named regression guards, Vite build, site preflight, Rust fmt/check/test/clippy, and production dependency audit. Counts move; re-run it before release claims.

## Platform Strategy

ViewRight should remain one app on `main`, not separate Windows and Mac products.

Shared code:

- React shell, panes, settings, themes
- Markdown/TXT/HTML/PDF/DOCX/image logic where browser APIs are portable
- Rust broker, document IO, persistence, and update/license commands

Platform adapters:

- Windows: WebView2 DevTools/context menus, NSIS, Registry/file association behavior, Windows clipboard formats
- macOS: WKWebView behavior, Finder associations, NSPasteboard, app menu conventions, Developer ID signing/notarization

## Known Gaps

- PDF is read-only; annotation and form editing are not built.
- DOCX editing is functional but still needs broad real-Word fidelity testing.
- macOS signed/notarized local builds are working, but broader native release validation is still pending.
- Regex find and filesystem-wide search are not built.
- Public benchmark numbers are Windows-only until the same methodology is run elsewhere.
