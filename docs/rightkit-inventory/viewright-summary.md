# ViewRight RightKit inventory

Repo `viewright`, commit `4f087ad00882e942591330ff4f04c14943209225`, generated 2026-10-27T20:20:20+00:00. Read-only inventory; no code changed.

Full data: `docs/rightkit-inventory/viewright-inventory.json` (`files`, `rows`, `seedChecks`, `coverage`).

## Coverage

- Tracked files: 2517, classified: 2517, unclassified: 0.
- Files per class: config 40, excluded 382, generated 145, glue 42, product 282, rightkit-use 20, should-move 1476, test 130. Of the should-move files, 1333 are the vendored eigenpal docx-editor.
- Behaviour rows: 82 (ADOPT 8, DELETE 2, MOVE 64, PRODUCT 8).
- Source files (should-move, product, glue, rightkit-use) in at least one row: 1820 of 1820.
- Seed rows re-checked: 74 (48 triage + 26 ledger exceptions): changed 26, confirmed 42, obsolete 6.
  - changed: the 26 triage KEEP rows; KEEP no longer exempts, so each now has a proposed owner.
  - obsolete: M1 print-current-webview, M17 b1 webview-fetch, M18 lkg-cache, M10 sqlite-rollback, M11 b4 ephemeral back end, M6 b1 cache directory (code gone at this commit).
- RightKit owners with at least one call site: `@rightkit/app-update`, `@rightkit/doc-render`, `@rightkit/legal`, `@rightkit/legal-ui`, `@rightkit/license`, `@rightkit/logs`, `@rightkit/media-ui`, `@rightkit/onboarding`, `@rightkit/pdf-ui`, `@rightkit/platform-ui`, `@rightkit/qa`, `@rightkit/qa-chrome`, `@rightkit/react-shell`, `@rightkit/settings-ui`, `@rightkit/tauri-shell`, `@rightkit/theme`, `rightkit_app_settings`, `rightkit_child_process`, `rightkit_crash`, `rightkit_credentials`, `rightkit_crypto`, `rightkit_daemon`, `rightkit_db`, `rightkit_device`, `rightkit_file_watch`, `rightkit_fs`, `rightkit_license`, `rightkit_logs`, `rightkit_ocr`, `rightkit_pdf`, `rightkit_qa`, `rightkit_tauri_shell`.
- Evidence method: a scan of non-comment `rightkit_*::` (Rust) and `@rightkit/*` import (TS/JS) lines. Each `useEvidence` entry is `file:line (owner)`. I spot-checked five of them against the source. Cargo.toml and package.json declarations are not counted as evidence.

## Top MOVE capabilities (by rows, then files)

| Capability | MOVE rows | Files | Proposed owner(s) |
|---|---|---|---|
| desktop-shell | 14 | 28 | @rightkit/tauri-shell; rightkit-tauri-shell; rightkit-tauri-shell (command error type); rightkit-tauri-shell (dialogs + broker grant); rightkit-tauri-shell associations + @rightkit/settings-ui |
| app-shell-ui | 11 | 43 | @rightkit/react-shell |
| settings-ui | 4 | 17 | @rightkit/settings-ui; @rightkit/settings-ui + @rightkit/theme |
| html-editor | 2 | 65 | new: html-editor; rightkit-tauri-shell preview/site protocol |
| docx | 2 | 17 | new: docx-editor (vendored once in RightKit); rightkit-docs (docx) + new: docx-editor UI |
| browser-qa | 2 | 11 | @rightkit/qa (IPC mock layer); @rightkit/qa + @rightkit/qa-chrome |
| file-browser | 2 | 8 | new: file-browser (rightkit-fs user_dirs + rightkit-fsindex); new: file-browser UI (@rightkit/react-shell) |
| document-io | 2 | 7 | rightkit-docs (text + format detection) / rightkit-fs; rightkit-fs + rightkit-crypto + rightkit-fsindex |
| release-tooling | 2 | 7 | @rightkit/release (installer) + new: document-lifecycle; @rightkit/release (shared Vite preset) |
| structured-logging | 2 | 2 | @rightkit/logs; rightkit-logs + rightkit-tauri-shell logs |
| licensing | 2 | 2 | @rightkit/license (dev tool); rightkit-license / rightkit-device |
| markdown-editor | 1 | 131 | new: markdown-editor (on @rightkit/doc-render) |
| pdf-engine | 1 | 17 | @rightkit/pdf-ui (editor) + rightkit-pdf host commands + rightkit-ocr |
| document-lifecycle | 1 | 16 | new: document-lifecycle (@rightkit/media-ui) |
| pdf-ui | 1 | 16 | @rightkit/pdf-ui |
| agent-experience-gates | 1 | 15 | @rightkit/ax / @rightkit/release (generic gates); app-specific gates stay as config |
| document-workspace | 1 | 12 | new: document-workspace (@rightkit/media-ui) |
| text-editor | 1 | 12 | new: text-editor (CodeMirror) |
| desktop-qa | 1 | 10 | rightkit-qa |
| mdx-preview | 1 | 9 | new: mdx-preview (@rightkit/doc-render) |
| recent-documents | 1 | 7 | new: recent-documents (over rightkit-db) |
| search | 1 | 7 | @rightkit/react-shell find + @rightkit/pdf-ui find |
| legal-ui | 1 | 6 | @rightkit/legal-ui |
| print | 1 | 4 | new: print (with rightkit-tauri-shell print) |
| qa-evidence | 1 | 4 | @rightkit/qa (perf bench) |
| open-with | 1 | 2 | new: open-with (rightkit-child-process) |
| clipboard | 1 | 2 | rightkit-tauri-shell clipboard + @rightkit/platform-ui |
| safe-filesystem | 1 | 1 | rightkit-fs (user_dirs) + rightkit-daemon (AppRoot) |
| update-policy | 1 | 1 | @rightkit/app-update |
| platform-ui | 1 | 1 | @rightkit/platform-ui |

## Direct third-party use where a RightKit owner exists or should

- `tauri_plugin_dialog`: `src-tauri/src/commands/dialogs.rs:2,189`, `lib.rs:452`. The shell has no file dialog that grants into the path broker.
- `dirs::home_dir`, `dirs::desktop_dir`, `document_dir`, `download_dir`: `app_paths.rs:218`, `commands/explorer.rs:152-162`. Blocked on rightkit-fs user_dirs (rightkit#765).
- `getrandom`: `commands/markdown_resources.rs:671,698`, next to `rightkit_crypto` at `:673`.
- `walkdir`: `commands/markdown_index.rs:19`. rightkit-fsindex exists but is not used.
- `chardetng` and `encoding_rs` (text encoding detection and round-trip): `documents.rs:268,387`. No RightKit owner.
- `@tauri-apps/plugin-process` relaunch: `src/state/updateLicense.ts:289`.
- `tauri_plugin_updater` and `tauri_plugin_process` registered in `lib.rs:453-454`, beside the shell `update` feature.

## Material questions for RightBoss

1. **Editor engines.** The Markdown hybrid editor (131 files), the HTML preview/editor (61 files in src/documents/html, 2 app hooks, 2 native files), MDX preview, the CodeMirror text editor and the DOCX host are proposed as `new:` capabilities, following the no-exemption rule. Confirm that RightKit is meant to own whole editor engines, not only their mechanisms. This decides most of ViewRight's 282 product files.
2. **Vendored docx-editor (1,333 files).** Should RightKit host one vendored eigenpal copy (`new: docx-editor`), or does it stay vendored in ViewRight until a second app needs DOCX editing? `rightkit-docs` docx is declaration-only here: no call site.
3. **Web backend.** `functions/` (the releases/latest.json proxy and the retired checkout redirect) and `workers/waitlist` belong to RightApps/RightSites hosting, not RightKit. They are marked DELETE-from-app with owner `new: rightapps backend`. Removing them is Adrian-gated (hosting move).
4. **`@rightkit/tauri` M1 row** is still deliberately undeclared, pending bogusyogi/rightkit#1067. The package names commands ViewRight does not register.
5. **Release code calls a bench module.** `activate_macos_foreground` lives in `pdf_bench.rs:190` but is called from `app_lifecycle.rs:47` and `lib.rs:525`. It should move with M1 open-path-queue (rightkit#1054).
6. **Ledger expiry.** All 26 ledger exceptions expire by 2026-11-30, and each one's RightKit issue is still open.

## Rows by verdict

### ADOPT

- **settings-persistence**: Settings document commands settings_get/settings_set over rightkit-app-settings plus explorer record document → rightkit-tauri-shell (host settings bridge) + @rightkit/settings-ui/shell-adapter (seed: M1.md#b6c-settings-commands)
- **desktop-shell**: Path broker adapter: method names, String errors, denial wording over shell broker → rightkit-tauri-shell
- **desktop-shell**: Binary stream for PDF/DOCX/images with size caps and bench counters → rightkit-tauri-shell
- **pdf-engine**: Native PDF view policy (macOS PDFKit pdf-host): allowed window, keys the page keeps → rightkit-tauri-shell pdf-host
- **desktop-qa**: Clipboard QA probe (private pasteboard) and traffic-light position QA read → rightkit-tauri-shell qa-probes
- **media-ui**: Image viewer/editor host over @rightkit/media-ui image → @rightkit/media-ui
- **document-rendering**: Markdown parse/render/sanitize/footnotes/slugs/citations/code highlight via @rightkit/doc-render → @rightkit/doc-render
- **crash-reporting**: Crash reporting: native panic/crash capture and renderer window-error forwarding through the shell → rightkit-crash

### MOVE

- **desktop-shell**: Tauri app bootstrap: plugin registration (dialog, process, updater), command table, setup order, single-instance, test-mode/QA control gate, OCR worker pre-dispatch → rightkit-tauri-shell
- **desktop-shell**: Window drag-drop: dropped paths granted through the path broker and emitted as one native-drop event with position → rightkit-tauri-shell (seed: M1.md#b3-window-drag-drop / exception src-tauri/src/lib.rs)
- **desktop-shell**: macOS native menu bar: File-before-Edit order, Find in Edit, checkable View items, tab items in Window, per-item enabled/checked state from the renderer → rightkit-tauri-shell (seed: M1.md#b1-native-menu (triage KEEP -> MOVE))
- **desktop-shell**: Windows print-preview child window: parent disabled while open, refocus on close, one-shot payload hand-off → rightkit-tauri-shell (seed: M1.md#b2-print-preview-window (triage KEEP -> MOVE))
- **print**: Print pipeline in renderer: print pre-rendered markup, wait for images, per-format print hosts → new: print (with rightkit-tauri-shell print)
- **desktop-shell**: Reveal in file explorer, broker-authorized, over rightkit_child_process::reveal → rightkit-tauri-shell (seed: M1.md#b4-reveal-in-file-explorer)
- **open-with**: Edit image in external editor (Paint on Windows via known-folder API), images only → new: open-with (rightkit-child-process)
- **desktop-shell**: WebView2 environment: first-paint background colour, keep launcher-chosen user data folder, create folder → rightkit-tauri-shell (seed: M1.md#m1-webview2-env (triage KEEP -> MOVE))
- **desktop-shell**: WebView2 context-menu graft for HTML previews, browser accelerator keys off, NewWindowRequested router → rightkit-tauri-shell (seed: M1.md#m1-context-menu (triage KEEP -> MOVE))
- **desktop-shell**: External navigation: broker host (open.viewright.invalid) sent to system browser via NavPolicy/open_checked → rightkit-tauri-shell (seed: M1.md#m1-external-navigation)
- **desktop-shell**: Second-launch and open-document handling: focus existing window, macOS foreground activation, installer --prepare-setup branch → rightkit-tauri-shell (seed: M1.md#m1-open-path-queue)
- **safe-filesystem**: App data root, legacy-install data move, home folder via dirs::home_dir with isolated home under test → rightkit-fs (user_dirs) + rightkit-daemon (AppRoot) (seed: M6.md#b2-home-folder-kept (triage KEEP -> MOVE); M6.md#b1 obsolete)
- **structured-logging**: Native diagnostics log: early pre-install append path, diagnostics gate mirror, record helpers around shell LogsRuntime → rightkit-logs + rightkit-tauri-shell logs (seed: M15.md#b1-logs-commands)
- **structured-logging**: Renderer diagnostics trail: ring buffer, legacy-key import, window error capture, collect/copy → @rightkit/logs
- **settings-ui**: Diagnostics settings section: Email to support (copy then mailto), inline renderer ring-log list → @rightkit/settings-ui (seed: M10.md#m10-diagnostics-section)
- **licensing**: Licence and update host config: keychain namespaces, public keys, ViewRightDevice DeviceIdSource → rightkit-license / rightkit-device (seed: M11.md#b5-device-id-source; M11.md#b4 obsolete)
- **update-policy**: Renderer update + licence flow: update states, licence nudge, manual-download fallback, install-failed recovery, relaunch → @rightkit/app-update (seed: M18.md#m18-update-flow-adapter (KEEP -> MOVE))
- **settings-ui**: Settings licence block: lazy LicenseClientLike, key trim, first-read loading gate, entitlement-aware non-Pro notice → @rightkit/settings-ui (seed: M12.md#m12-update-license-block)
- **desktop-shell**: File associations declaration (bundle id + per-format groups from document_formats.tsv) and settings UI for mac associations → rightkit-tauri-shell associations + @rightkit/settings-ui
- **clipboard**: Open from clipboard: copied files (CF_HDROP) open like drop; clipboard paths parsing → rightkit-tauri-shell clipboard + @rightkit/platform-ui
- **desktop-shell**: Native dialogs: open/save file, choose site root, grant known file token, open linked document, regrant saved target; unsaved-changes warning dialog → rightkit-tauri-shell (dialogs + broker grant)
- **desktop-shell**: Error envelope: typed command error codes (broker denied, not found, OS denied/TCC) for frontend → rightkit-tauri-shell (command error type)
- **document-io**: Text document read/write: format table from shared/document_formats.tsv, encoding detection (chardetng) and re-encode (encoding_rs), lossy flag, atomic save with KeyedWriteLocks → rightkit-docs (text + format detection) / rightkit-fs (seed: M8.md#b1-in-process-save-lock-adopted)
- **recent-documents**: Library: recents, pins (files and dirs), per-document view state, session save/restore, purge user paths → new: recent-documents (over rightkit-db) (seed: M1.md#b6b-library-session-commands (KEEP -> MOVE))
- **file-browser**: Explorer sidebar backend: locations (known folders, drives), one-level listings, grant supported files, per-folder watches, reveal → new: file-browser (rightkit-fs user_dirs + rightkit-fsindex) (seed: M1.md#b6a-explorer-commands (KEEP); exception explorer.rs #765)
- **file-browser**: Explorer sidebar UI: virtualized path-keyed tree, sections Pinned/Recent/Locations, row menu, explorer record → new: file-browser UI (@rightkit/react-shell)
- **app-shell-ui**: Sidebar column: resizable collapsible column, expanded panel, New/Open/Recents popovers, icons → @rightkit/react-shell (seed: M2.md#m2-sidebar-column (KEEP))
- **app-shell-ui**: Collapsed sidebar rail container and icon button → @rightkit/react-shell (seed: M2.md#m2-sidebar-rail)
- **app-shell-ui**: Anchored panel primitive: Popover copy without scroll/resize dismissal → @rightkit/react-shell (seed: M2.md#m2-anchored-panels)
- **app-shell-ui**: Document context menu for a tab, path copy helpers (absolute/relative) → @rightkit/react-shell
- **app-shell-ui**: Titlebar document tab strip: tablist roles, roving focus, close/dirty marker, scroll arrows, drag reorder; tab ids, dirty hook, tab chrome → @rightkit/react-shell (seed: M2.md#m2-tab-strip)
- **app-shell-ui**: Tab overview popover (search, type chips, bulk close) → @rightkit/react-shell (seed: M2.md#m2-tab-overview (KEEP))
- **document-workspace**: Multi-document tab state: open docs, active path, MRU, warm-order persistence, mount/warm policy, eviction, pane liveness, resource census → new: document-workspace (@rightkit/media-ui)
- **document-lifecycle**: Save pipeline: save/save-as with first-line default name, pending save tracking, dirty sets, autosave, close-all with chooser, drafts in localStorage, draft resolution/confirm gate → new: document-lifecycle (@rightkit/media-ui)
- **release-tooling**: Setup-replacement recovery: snapshot dirty documents before installer replaces app, restore after → @rightkit/release (installer) + new: document-lifecycle
- **search**: Find: find bar with session history, search controller, cross-document search, in-frame find protocol, literal/regex utils → @rightkit/react-shell find + @rightkit/pdf-ui find
- **app-shell-ui**: Command palette with ranking, shortcut help, global shortcuts, chords → @rightkit/react-shell
- **app-shell-ui**: Toasts, opening progress, error boundary, confirm dialogs, Open-URL dialog, app lifecycle unlisten guard, ready-show timing, deferred mount → @rightkit/react-shell
- **desktop-shell**: Drag-and-drop to open: overlay, drop coordination (path case rules) → @rightkit/tauri-shell
- **app-shell-ui**: Document zoom (Ctrl/Cmd+wheel, HUD, reset), distraction-free mode → @rightkit/react-shell
- **legal-ui**: Legal gate and About links: manifest-to-link projection, acceptance receipt fields; legal contract sync/check → @rightkit/legal-ui (seed: M14.md#m14-manifest-link-mapping)
- **settings-ui**: Settings store: synchronous boot cache over async backend, empty-store migration, -rgb channel companions, skip unchanged token writes; pre-bundle boot.js → @rightkit/settings-ui + @rightkit/theme (seed: M10.md#m10-boot-cache; M2.md#m2-theme-rgb-channels)
- **settings-ui**: Settings panel and sections: editor, typography, privacy (clipboard-gated copy), theme picker, appearance menu, themes registry, fonts list, on/off control → @rightkit/settings-ui + @rightkit/theme (seed: M2.md#m2-theme-picker (KEEP -> MOVE))
- **platform-ui**: Platform seed for browser QA (?qaPlatform override into __RIGHTKIT_PLATFORM__) → @rightkit/platform-ui (seed: M2.md#m2-platform-qa-override)
- **desktop-shell**: Tauri renderer bridge: invoke sites for app-owned commands, browser-QA fallbacks → @rightkit/tauri-shell (seed: M1.md#b6h-frontend-invoke-sites (KEEP))
- **app-shell-ui**: Format-toolbar primitives: focus-safe buttons, menus that open without focus, colour grid; shared chrome button, toolbar shell, file-type icon, fullscreen icon → @rightkit/react-shell (seed: M2.md#m2-format-toolbar-primitives)
- **app-shell-ui**: Split source/preview pane resize, preview viewport device frames, scoped select-all, base64 helper, perf event counters → @rightkit/react-shell
- **text-editor**: Plain text / source editor: CodeMirror editor, source extensions, formatting toolbar, link dialog, scroll centring, search, editor commands, source theme → new: text-editor (CodeMirror)
- **markdown-editor**: Markdown hybrid live editor: ProseMirror projection over source text buffer, source map, change map, history, block drafts, tables, math, mermaid, code fences, protected blocks, slash/insert menu, outline, properties/frontmatter, links/wiki links, completion, image ingest/smart paste, issues panel, export (HTML/PDF/standalone) → new: markdown-editor (on @rightkit/doc-render)
- **document-io**: Markdown local resources: inspect referenced resources, save/rollback/commit pasted assets (nonce via getrandom), folder index (walkdir) → rightkit-fs + rightkit-crypto + rightkit-fsindex
- **mdx-preview**: MDX preview: compile (mdx-js + sucrase), resolver, runtime script, sandboxed frame bridge, theme, find → new: mdx-preview (@rightkit/doc-render)
- **html-editor**: HTML document: sandboxed preview, interactive mode, sub-pages, site-root grants, block/rich edit with mutation engine and locked ranges, source map, inspect, live CSS bridge, reload, autoviewport → new: html-editor
- **html-editor**: HTML site root and relative assets: viewright-site:// protocol, site-root grants, relative file/asset/script reads with containment → rightkit-tauri-shell preview/site protocol
- **pdf-ui**: PDF viewer: pdf.js loader (patched pdfjs-dist), viewer body, thumbnails, outline, fit, view controls, search, password prompt → @rightkit/pdf-ui
- **pdf-engine**: PDF editor: inline text edit, edit model/session, OCR layer and OCR edit, save plan/recompose, save, to-markdown; native inspect/compose/save commands; OCR commands and worker → @rightkit/pdf-ui (editor) + rightkit-pdf host commands + rightkit-ocr (seed: M1.md#b6f-pdf-ocr-commands (KEEP -> MOVE))
- **qa-evidence**: PDF benchmark instrumentation (bench-native build only): result JSONL, process memory, stream stats, autopilot → @rightkit/qa (perf bench) (seed: M1.md#b6g-pdf-bench-commands (KEEP -> MOVE))
- **docx**: DOCX editing: eigenpal editor host, toolbar, command bridge, blank doc, budget/fallback, find, print, to-markdown, theme, menu API → rightkit-docs (docx) + new: docx-editor UI
- **docx**: Vendored eigenpal docx-editor (core, react, agents, i18n packages) carried in-tree → new: docx-editor (vendored once in RightKit)
- **browser-qa**: Browser QA harness: launch/stop/shot, functional helpers with CDP primitives (dialogs, interception, heap, permissions, media emulation, wheel, insertText) → @rightkit/qa + @rightkit/qa-chrome (seed: M20.md#b3-cdp-gaps-in-browser-qa)
- **desktop-qa**: Native e2e QA (rightkit-qa control): shell/formats/pdf_edit/upgrade suites, legal-gate helper, virtualized tree scroll and path-suffix click → rightkit-qa (seed: M20.md#b1-legal-gate; M20.md#b2-scroll-and-suffix-click (KEEP))
- **browser-qa**: Browser-QA IPC fixtures and mocks (text, docx, pdf, license) → @rightkit/qa (IPC mock layer)
- **agent-experience-gates**: Release/CI gate scripts: brand contract, command ACL, CSP, fonts, site fonts, runtime config, rust regression guards, format taxonomy, file-type icons, markdown engine ownership, mac file associations, live commerce routes; format module graph plugin → @rightkit/ax / @rightkit/release (generic gates); app-specific gates stay as config
- **licensing**: Licence minting script for dev/test → @rightkit/license (dev tool)
- **release-tooling**: Build shims: node stream shim for browser bundle, Vite env types → @rightkit/release (shared Vite preset)

### PRODUCT

- **desktop-shell**: Preview protocol policy (viewright-preview://): per-kind CSP strings, store limits, registering window → rightkit-tauri-shell (seed: M1.md#m1-preview-protocol)
- **desktop-shell**: HTML content DevTools window: token check, html-content-inspect window, command → rightkit-tauri-shell (seed: M1.md#m1-html-devtools)
- **document-io**: Document IO commands: read/write (raw-body DOCX save), copy, revoke, sibling images, fingerprint, watch_file(s) → rightkit-docs + rightkit-tauri-shell (seed: M1.md#b6d-document-io-commands (KEEP))
- **file-watching**: Document/folder watching with debounce and filter policy → rightkit-file-watch (+ Tauri command surface) (seed: M1.md#b6e-watch-commands (KEEP))
- **theme-ui**: Tab fuse curves (active tab joins reader surface) and app visual skin CSS → @rightkit/theme (skin tokens) (seed: M2.md#m2-tab-fuse-curves; M2.md#m2-visual-skin (KEEP))
- **app-shell-ui**: App composition: provider, shell layout, dialogs host, app hooks wiring, toolbar, doc action bar, start page, info inspector, doc stats, document tools, read/edit → @rightkit/react-shell
- **web-preview**: Live web preview of explicit http(s) URL → new: web-preview (rightkit-tauri-shell)
- **desktop-qa**: App QA journeys and matrices (browser + native): format/html/markdown/pdf/docx/search/resources/lifecycle scenarios, fixtures, corpora → @rightkit/qa (runner) — scenarios stay as app tests

### DELETE

- **update-policy**: Web: release manifest endpoint proxy (releases/latest.json), retired checkout redirect, CORS/rate-limit/response helpers → new: rightapps backend (owner: RightApps/RightSites)
- **waitlist**: Waitlist worker (email capture to KV, optional Resend confirmation) → new: rightapps backend (owner: RightSites)
