# ViewRight Architecture

Stack: Tauri 2, Rust, React 19, TypeScript, Vite 8, SQLite. Servers: RightApps on Hetzner, files on R2.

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

The split: RightKit owns the viewers and editors (`documents/*`), the state and rules of the workspace as hooks, and the native document host. ViewRight owns the screens, menus, settings pages, styles, themes, font list and wording (`src/app`, `src/settings`, `src/styles`, `src/theme/appearance.ts`, `src/copy`), and `src-tauri/src/document_host.rs`, which passes its values to the host. A bare `src/…` path that is not in this repository is a RightKit path in the package that owns it, for example `src/documents/…` in `rightkit/packages/{document-core,document-workspace,html-editor,markdown-editor,docx-editor}/src`. The native host is `rightkit/crates/rightkit-document-workspace/src/tauri_host/` (feature `tauri-host`): saving, library, watching, search, Markdown assets, the path broker and the IPC commands. PDF work is in `rightkit-pdf`, windows and menus in `rightkit-tauri-shell`. `configureViewRight()` in `src/workspace.ts` hands the workspace ViewRight's name, legal text, first run & update check. Fix workspace behaviour in the package, publish it, then move the pin here.

| Layer | Owner | Responsibility |
|---|---|---|
| Desktop shell | Tauri and Rust | windows, menus, file associations, dialogs, commands |
| File authority | `rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs` | canonicalize and grant file access, stream binary files, reject arbitrary renderer paths |
| Document IO | `rightkit/crates/rightkit-document-workspace/src/tauri_host/document_io.rs` over `rightkit-document-workspace` and `rightkit-docs` | classify, decode, read, write, backup-safe saves |
| Persistence | `rightkit-document-workspace`, configured by `src-tauri/src/document_host.rs` | recents, pinned files, session tabs, view state |
| Settings | `src-tauri/src/settings_host.rs` over the shell's settings bridge; the older settings document is read in `rightkit/crates/rightkit-document-workspace/src/tauri_host/settings.rs` | user settings |
| Renderer bridge | `@rightkit/document-core` `state/tauriBridge` | typed frontend boundary for Tauri commands |
| App shell | ViewRight: `src/app`, `src/settings`, `src/styles`, `src/theme/appearance.ts`, `src/copy`, `src/main.tsx`, `src/workspace.ts`. Hooks and rules: `@rightkit/document-workspace` `app/use*` | screens, menus, settings pages, styles, tabs, sidebar, command palette, session restore |
| Format panes | `@rightkit/{document-workspace,markdown-editor,html-editor,docx-editor,pdf-ui,media-ui}` `documents/*` | Markdown, TXT/source, HTML, PDF, DOCX, image, web preview |
| Site/server | RightApps, R2, Hetzner (site source NOT in this repo) | Qwik SSR marketing site on Hetzner (PM2 `viewright-site`, port 4212; source in the RightSites repo at `rightsites/viewright`, not this repo); checkout redirects; license/update authority via RightApps API; installer/update artifacts on R2; Cloudflare = DNS/proxy/CDN in front of Hetzner |

## Mac PDF reading

`NativePdfDocument` selects PDFKit for installed Mac pure reading through window-owned
`mac_pdf_view` commands. Native frame, visibility, search, print & read state follow web chrome;
macOS objects stay on AppKit main thread & window/tab cleanup releases their owners. PDF.js loads
only after an explicit editing action or a logged native-reader failure. Editing retains existing
PDF.js managers & undo history. Windows keeps PDF.js. Clean native PDF Save is a no-op; Save As
uses brokered streaming atomic copy, preserving original bytes. OCR is explicit & separate.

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

- The renderer receives opaque broker grants, not arbitrary authority. There is no generic "grant any existing path" command; grants are minted only through purpose-scoped Rust commands (`rightkit/crates/rightkit-document-workspace/src/tauri_host/dialogs.rs`) that each state their own precondition:
  - `open_linked_document(from, target)` — when `from` is present it must already be a granted path (anchors the new grant to an existing one, e.g. a link resolved from an open document); when `from` is absent, `target` is a path the user explicitly typed or pasted into a ViewRight-owned surface, the same trust level as a native open-dialog result. A call from a page script in the preview (`Origin: null`) is always refused.
  - `regrant_saved_target(path)` — refuses any path outside the last few paths written by `write_document`/`write_document_base64` (tracked in a small ring on `PathBroker`), so it cannot be used to grant an arbitrary file.
- Binary documents are served through revocable `viewright-stream` tokens.
- Unsupported binaries are rejected cleanly.
- Local HTML relative access is folder-confined.
- Explicit web navigation is allowlisted to `http` and `https` and opens in ViewRight web tabs by default; `mailto` and the right-click "open in browser" escape hatch route through the OS opener.
- Interactive HTML may run scripts, but it runs in an opaque-origin sandbox and never has same-origin access to the app.
- The Tauri capability boundary (`src-tauri/capabilities/default.json`) enumerates core/window/updater/http plugin permissions only — Tauri 2.11.x has no mechanism to scope the app's own `#[tauri::command]`s per-capability (that boundary is entirely the `generate_handler!` registration list in `lib.rs` plus each command's own broker checks above); nothing was added there that would not actually restrict anything.

## App Shell

The shell is tab-first:

- recently used tabs remain mounted for fast switching, under a weighted budget of 8 live tabs (`LIVE_TAB_LIMIT` in `rightkit/packages/document-workspace/src/app/tabMountPolicy.ts`); older tabs are released and rebuilt on return
- inactive panes are hidden with `visibility:hidden` so WebView2 iframes do not reload
- Windows currently relies on WebView2/OS background scheduling; ViewRight does not implement `TrySuspend()`/`Resume()`. Explicit idle suspension remains deferred until installed minimize/restore, autosave & unsaved-state acceptance is proven. Rust file watching, session state & other native services have independent lifecycles.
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
| Markdown/MDX | rendered hybrid editor plus source; opt-in Safe HTML preview | `MarkdownDocumentCore`, ProseMirror projection, unified/remark, CodeMirror, DOMPurify (`security/sanitizeMarkdownHtml.ts`, see [invariants](MARKDOWN_SECURITY_INVARIANTS.md)); MDX frames load from `viewright-preview://` |
| HTML | interactive preview, safe preview, Safe scoped block editor, source drawer | sandboxed iframe, sanitized ProseMirror projection, DOMPurify, CodeMirror |
| Web URL (http/https, including localhost) | live preview | sandboxed iframe plus device-width chrome |
| PDF | viewer plus inline text/annotation editing | pdf.js display/editor layers, decoder WASM served at `/pdfjs/`, & Rust/lopdf sparse text mutation |
| DOCX | editable document surface | `@rightkit/docx-editor` (EigenPal upstream, ProseMirror) |
| images | viewer/editor | browser decoding plus Fabric-based editing |

PDF editing follows [current PDF editor architecture](PDF-EDITOR-NOW.md): explicit Edit PDF mode,
page-inline text entry, toolbar-owned tools/properties, in-memory commands/history, & atomic explicit
Save/Save As. Click-away, tool changes, Done, & undo never write file. Deferred capabilities
live in [PDF Editor — Later](pending/PDF-EDITOR-LATER.md); full-page reconstruction is never silent
default.

## Markdown core (architecture v2, built)

`MarkdownCoreProvider` wraps each Markdown tab in `DocumentRouter.tsx` and owns one
`MarkdownDocumentCore` (`src/documents/markdown/core/`): text buffer, change map, history, source
map with stable node IDs. The old `markdownHybridMarkdown.ts` is gone; ProseMirror parse and
serialize live in `projection/pmFromMarkdown.ts` and `pmToMarkdown.ts`. Analysis (`analysis/`), assets, references,
properties, protected-block editors, export, the sanitizer and the performance budget are
TypeScript modules under `src/documents/markdown/`. Rust adds `save_/commit_/rollback_markdown_asset`
and `index_markdown_folder`. There is no Rust analysis orchestrator and no `run_markdown_analysis`
command: analysis is TypeScript-only by design. The rules are in the
[Markdown contract](contracts/markdown-and-mdx.md).

## Search Architecture

Search is provider-based. The shared Find bar talks to whichever provider the active surface registers.

| Surface | Find | Replace |
|---|---:|---:|
| TXT, Markdown source, HTML source | yes | yes |
| Markdown preview | yes | no |
| HTML interactive/safe preview | yes | no |
| PDF | yes | no |
| DOCX | yes | yes |

Find accepts patterns (regex). Search also runs across open tabs and through the text files of a folder
(`rightkit/crates/rightkit-document-workspace/src/tauri_host/folder_search.rs`). Searching the whole disk is out of scope (#91).

## Licensing And Updates

The app is free with all features. A license unlocks lifetime access to the paid update stream.

Licences and updates are served by RightApps on Hetzner:

| Endpoint | Purpose |
|---|---|
| `POST /v1/licenses/activate` | exchange a `VR-...` key for an activation token |
| `POST /api/licenses/deactivate` | release a device activation through the RightApps backend |
| `POST /v1/licenses/refresh` | native license refresh and clock re-anchor, done by the shell licence host that `src-tauri/src/license_host.rs` configures |
| `GET https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform=...` | Tauri updater manifest; the shell update host builds the feed from the Right Suite API contract (`src-tauri/src/license_host.rs`) |
| `GET https://api.orthiclabs.com/v1/apps/viewright/releases/status.json?platform=...` | release status used for Pro nudges and the manual-update fallback, read natively by the shell update host (`rightkit_update_release_status`) |
| `GET /releases/latest.json` on `viewright.cc` | legacy updater manifest proxy kept for old installs |
| `https://store.viewright.cc/checkout?sku=...` | RightApps checkout and Stripe payment flow |
| RightApps admin API | license issuance and release registration |

Live route authority:

- The production marketing site (content, pricing, downloads, legal pages, documentation, changelog
  and comparison pages) is Qwik SSR source in the RightSites repo at `rightsites/viewright` and **not** in
  this repo; there is no `qwik/` directory here. It is served by PM2 (`viewright-site`, port 4212). Cloudflare provides DNS/proxy/CDN
  in front of Hetzner — not Cloudflare Pages hosting.
- `/checkout/` on `viewright.cc` redirects to `store.viewright.cc/checkout`, preserving the selected SKU when possible.
- `functions/` holds two old web routes. `functions/releases/latest.json.ts` answers
  `viewright.cc/releases/latest.json` for old installed versions; remove it when those have aged out.
  `functions/api/checkout/intent.ts` is retired and only redirects to the checkout; removing it is Adrian's
  decision. `functions/_lib/cors.ts` holds the origin rules. Do not add licence or checkout authority here.
- `workers/waitlist` serves the waitlist on `api.viewright.cc`, over `@rightkit/waitlist-worker`.
- Hosting moves off Cloudflare; the RightSites chat owns the Hetzner side.

Activation tokens are stored in the OS keyring. The installed app keeps working forever without a token; the token only gates the paid updater manifest.

Remaining release/revenue gates:

- smoke-test the live RightApps checkout, webhook, key email and activation path
- publish the first signed paid-release manifest through RightApps
- keep Windows installer signing evidence current before public release claims

## Release Architecture

Packaging targets:

- Windows: NSIS installer, Start menu shortcut, file associations, and per-association document icons registered through the post-install hook
- macOS: `.app` and Apple silicon `.dmg` with matching document icons declared through merged `CFBundleDocumentTypes`; signed/notarized builds are published through RightApps (`state.md` records macOS patch releases), and broader native release dogfood is still required before broad claims
- Linux: `tauri.linux.conf.json` and `build:linux:local:unsigned` produce local unsigned AppImage and deb builds only; there is no Linux release target (`scripts/check-release-truth.mjs:185-189`)

Checks before a release: [Testing](TESTING.md). Signing: [Signing](SIGNING.md). Publishing:
[Update routing](UPDATE-TIER-ROUTING.md). All Right Suite apps share one updater signing key; changing it
needs Adrian's explicit approval.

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

- PDF: text edits do not reflow to the next line, and images and shapes in the page cannot be edited.
- DOCX: the editor still needs wide testing with real Word files and with Microsoft Word itself.
- DOCX and text are still decoded on the window's own thread; very large files are not measured (#63).
- Windows: the current source has been built but not run there. See [the acceptance checks](qa/ACCEPTANCE.md).
- Public speed and memory numbers are from Windows only.
