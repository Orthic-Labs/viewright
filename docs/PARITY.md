# Mac vs Windows parity table

Scope: where and why ViewRight differs between macOS and Windows. This is the deliverable of `bogusyogi/viewright#382` ("Full Mac vs Windows parity table: where and why the app differs per platform"). It follows the section list of that issue. It is also desktop-shell contract C16 (`docs/contracts/desktop-shell.md:100`).

Source of each fact: repo-relative `path:line` read in the working tree on 2026-11-03. On 2026-12-23 the moved paths were re-pointed to `rightkit/...`, section 8 was re-read, and the identifiers named in rows E11, E12, I8, S6 and U7 were checked; other line numbers are the 2026-11-03 reading and were not re-checked. Rows that rest on a contract cite the contract line, and name the code line where one was read. No build, test, install, commit, push or app run was done for this file.

Published builds as of 2026-12-23 (public update feed): macOS 0.1.123, Windows 0.1.48. Source is 0.1.167, unpublished.

Ask (Adrian, 2026-10-22, issue #382): "I want full parity table between Mac and Windows. I want to know exactly where and why my apps differ on both platforms."

Rule (Adrian, 2026-10-29, relayed in `docs/contracts/desktop-shell.md:35`, N3): both OSes are separate products. They need not match at all times. Infrastructure products are exempt.

## How to read this file

Columns: Area, Mac, Windows, Differs, Why, Source.

Why uses one of four classes:

- OS API: the platform forces the difference.
- Product decision: a person or a contract chose it. The deciding line is named.
- Accident: used only where the repo itself says the difference is an accident or a defect.
- Unknown: the repo does not say. A run that would settle it is named where one exists.

UNKNOWN in a Mac or Windows cell means the value needs a measurement or a real run on that machine. It is not "n/a". Rule from #382: a row with no number on one platform is a gap to measure.

Row ids are stable so other docs can cite them. Sections 1 to 7 follow #382. Section 8 lists every Rust file that has `cfg(target_os)` and the rows that cover it.

Platforms: macOS arm64 (the contracts say arm64; the release config builds universal, see row U2) and Windows x64.

Capture devices, sample rates and model download are not in this product. ViewRight is a document viewer and editor. No audio or camera capture code and no model store were found in the `cfg` gates read for this file. Section 3 therefore covers input from the OS (open, drop, clipboard, keys). Section 2 covers the OCR backend, which is the only recognition engine.

## 1. Primary user flow timing

The main journey is: trigger (double-click, drop, CLI or menu) then read then render then edit then save then print. No per-stage timing for either OS is recorded in the repo. Every timing cell is UNKNOWN. One timing run fills a whole row: the same files, the installed release build, on the Mac and on the Dell, p50 and p90 over at least 10 runs per stage.

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Cold launch to first window shown (p50, p90) | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. Run: timed cold launch of the installed build on both machines. Windows sets a first-paint background colour before the first controller; the Mac window config does not. | `src-tauri/src/lib.rs:278-279`, `rightkit/crates/rightkit-tauri-shell/src/webview2_env.rs:13-30`, `src-tauri/tauri.conf.json:32` |
| T2 | Open a text, Markdown, DOCX or image file, trigger to rendered (p50, p90) | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. Same renderer code on both. Run: open the same 6 fixtures per format, record the time to first render. | `docs/contracts/desktop-shell.md:68` (open paths queue is shared) |
| T3 | Open a PDF, trigger to first page (p50, p90) | UNKNOWN (PDFKit pane) | UNKNOWN (pdf.js) | Yes, engine differs | OS API plus product decision: Mac reads through the system PDFKit view for low memory (`docs/contracts/pdf.md:11`). Run: `proof-text-50page.pdf` on both, record time to page 1. | `rightkit/packages/document-workspace/src/documents/pdf/NativePdfDocument.tsx:23-25`, `docs/contracts/pdf.md:11,90` |
| T4 | Print, trigger to print UI shown (p50, p90) | UNKNOWN (live webview print) | UNKNOWN (preview window) | Yes, path differs | OS API. See row D1. Run: print the same text, Markdown, HTML, DOCX, PDF and image fixture on both (#289). | `rightkit/packages/document-core/src/app/printPipelineShared.ts:100`, `src-tauri/src/commands/print_preview.rs:31-37` |
| T5 | Save, trigger to bytes on disk and read back (p50, p90) | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. No `cfg` gate on the save path; save is atomic through the broker. Run: save the same 5 MB file on both and time the readback. | `docs/contracts/pdf.md:98` (C5), `docs/contracts/docx.md:82` (C5) |
| T6 | OCR one page, trigger to text (p50, p90) | UNKNOWN; one cold-cache probe was seen near 64 s on macOS 27 (a code comment, not a measured p50) | UNKNOWN | Yes, isolation differs (row E4) | OS API. Run: OCR `docs/qa/fixtures/pdf-find/scan.pdf` cold and warm, 10 runs each, on both. | `src-tauri/src/commands/ocr.rs:11-14` (comment), `docs/contracts/pdf.md:152` |

## 2. Engine, runtime and models

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Web view runtime and version | System web view (WKWebView, inferred from the Tauri host). Version: UNKNOWN | WebView2. Version: UNKNOWN | Yes | OS API. Tauri uses the system web view on each OS. Run: read the version from the installed Mac OS build and from the WebView2 runtime on the Dell. | `rightkit/crates/rightkit-tauri-shell/src/webview2_env.rs:1-8`, `src-tauri/src/lib.rs:278-279` |
| E2 | PDF reading engine | PDFKit pane (`MacPdfReadPane`) when `isMac()` and the Tauri bridge exist | pdf.js `PdfViewer` | Yes | Product decision: "On a Mac, read PDFs through the system PDFKit view with low memory. On Windows, read them with pdf.js." Contract C1 says the split is proposed, with no decision yet to keep it. | `rightkit/packages/document-workspace/src/documents/pdf/NativePdfDocument.tsx:23-25`, `docs/contracts/pdf.md:11,90` |
| E3 | PDF editing engine | pdf.js. The Mac pane hands off to pdf.js for good on the first Markup, text edit or OCR request, keeping page, zoom, fit and rotation | pdf.js from the start | Yes, Mac has a one-way handoff | Product decision (contract C2). Saving does not return to PDFKit. | `docs/contracts/pdf.md:62,92`, `rightkit/packages/document-workspace/src/documents/pdf/NativePdfDocument.tsx:57-60` |
| E4 | OCR backend and isolation | Apple Vision. Each request runs in a one-shot child of the app binary (`--viewright-ocr-worker`), started before Tauri | Windows.Media.Ocr, in process, one recogniser at a time | Yes | OS API: two native backends under `rightkit-ocr`. Isolation on Mac is a product decision recorded in the code comment (Vision calls cannot be cancelled). | `rightkit-ocr` (RightKit), `src-tauri/src/commands/ocr.rs:184-186,275-282`, `src-tauri/src/main.rs:5-8`, `src-tauri/src/lib.rs:14-15,40-45` |
| E5 | OCR runtime and model artifacts | OS-provided Vision models. App model files: none found in `src-tauri/src` (inferred). Version: UNKNOWN | OS-provided Windows OCR with installed language packs. App model files: none found (inferred). Version: UNKNOWN | UNKNOWN | Unknown. `rightkit-ocr` is pinned at 0.2.3 per the pdf contract. Run: record the OS build and the Windows OCR language packs on each machine. | `docs/contracts/pdf.md:52` (D14), `rightkit-ocr` (RightKit) |
| E6 | OCR availability verdict | Probe is bounded at 90 s; a healthy probe is cached; a failure retries. Open: Vision fails a second same-process canary with `e5rtError 13` (#223) | Probe returns `Ok(false)` when there is no Windows OCR language pack, and `Err` on a transient failure | Yes | OS API. | `src-tauri/src/commands/ocr.rs:11-14,275-290`, `rightkit-ocr` (RightKit), `docs/contracts/pdf.md:79` |
| E7 | OCR quality metrics on a shared corpus | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. No corpus score is recorded. Run: OCR one scanned corpus on both and compare the recognised text against ground truth. A real worker pass is unrecorded (#245). | `docs/contracts/pdf.md:79` |
| E8 | Memory, idle and loaded | UNKNOWN. The contract quotes 887.3 MB peak and 965.1 MB idle after closing every tab for 0.1.131 and 0.1.133, but does not say which OS | UNKNOWN | UNKNOWN | Unknown. Run: the matched 337-action, seven-file workload on both installed builds, coalition footprint on Mac and the equivalent on Windows, 0.1.131 as baseline. | `docs/contracts/pdf.md:45,157` (D7, step 7) |
| E9 | Image-mask memory patch in `pdfjs-dist` | Applies: image masks stop using OffscreenCanvas when `FeatureTest.platform.isMac` | Does not apply | Yes | Product decision with a recorded reason: "Isolated 18-render peak 632.14 to 372.55 MiB" on Mac. The reason is not next to the patch (D11). | `patches/pdfjs-dist@6.4.299.patch:11,22`, `docs/contracts/pdf.md:49,118` |
| E10 | Model load time and first-use latency | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. Applies to the OCR backends only. Run: time the first `ocr_available` and first `ocr_page` after a cold start on both. | `src-tauri/src/commands/ocr.rs:11-29` |
| E11 | Windows web view environment | n/a mechanism: no equivalent file | Sets `WEBVIEW2_DEFAULT_BACKGROUND_COLOR` to `FFF7F3EC` and a per-app user data folder before any webview exists | Yes | OS API. WebView2 reads its variables once, when the first controller is created. | `rightkit/crates/rightkit-tauri-shell/src/webview2_env.rs:13-30`, `src-tauri/src/lib.rs:278-279` |
| E12 | Browser accelerator keys (reload, find, print) | Engine default. `disable_browser_accelerator_keys` not located on 2026-12-23 | Engine accelerators switched off with `SetAreBrowserAcceleratorKeysEnabled(false)` so reload cannot blow away open tabs (the call is in `rightkit/crates/rightkit-tauri-shell/src/harden.rs`) | Yes | OS API. The shell's own hardening call is not installed because ViewRight uses the lifecycle plugin (2026-11-03 reading, not re-checked). | `src-tauri/src/context_menu.rs:90-108` (2026-11-03 line numbers); `rightkit/crates/rightkit-tauri-shell/src/harden.rs` |

## 3. Capture and input

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | Open a file from the OS while the app runs or starts | Finder, `open -a` and document handoff arrive as Apple open-document events. The app adds foreground activation | The file arrives in argv. A second launch queues the file and reveals the window | Yes | OS API. Latency to first event: UNKNOWN on both. Run: double-click a file with the app closed, then open, timing to the open-paths event. | `src-tauri/src/app_lifecycle.rs:35-49`, `src-tauri/src/lib.rs:555-560`, `docs/contracts/desktop-shell.md:68` |
| I2 | Second launch | Reveals the main window (single instance) | Same, plus `--prepare-setup` from the installer asks the renderer to run setup recovery without showing the window | Yes, only for `--prepare-setup` | OS API: the Windows installer is the caller (row U4). | `src-tauri/src/app_lifecycle.rs:17-33` |
| I3 | Drag and drop of files | `dragDropEnabled: true` | `dragDropEnabled: true` | No in config. Installed Windows paste and drop acceptance is open (#68) | Same config on both. Windows result: UNKNOWN until the installed run. | `src-tauri/tauri.macos.conf.json:19`, `src-tauri/tauri.conf.json:33`, `docs/contracts/desktop-shell.md:81` |
| I4 | Shortcut modifier and display | Command key; chords shown as symbols (for example the command and shift glyphs) | Control key; chords shown as `Ctrl+Shift+S`. HTML key-shortcut hints map `Ctrl` to `Meta` on Mac and `Control` on Windows | Yes | OS API (platform convention). | `rightkit/packages/document-core/src/platform.ts:34-42`, `rightkit/packages/document-workspace/src/app/shell/StartPage.tsx:100-108` |
| I5 | Menu accelerator hint text | No Alt-letter hint (native menu bar) | Menu titles carry `(Alt+letter)` | Yes | OS API: Windows in-window menus need the hint; the Mac native bar does not. | `rightkit/packages/document-workspace/src/app/DocActionBar.tsx:32-35` |
| I6 | Keys the PDF page keeps for itself | Native PDF host claims Cmd with n, o, f, h, w, p, s, r, e, t, digits and zoom keys, Ctrl+Tab, Alt+Z, F3, F5, F12, Escape, Shift+/ | No native host; pdf.js handles keys in the page | Yes | OS API: the native pane is a separate view that must hand keys back to the app. | `src-tauri/src/native_pdf.rs:19-52` (per `docs/contracts/pdf.md:63`) |
| I7 | Path case rules | Broker `revoke_path` matches case-insensitively. HTML inline paths keep case | Same broker rule. HTML inline paths that look like `C:\` or `\\server` are case-folded | Yes, for HTML inline paths | OS API (file system case rules). | `docs/contracts/file-access-and-library.md:79`, `rightkit/packages/html-editor/src/documents/html/htmlInline.ts:85,150,160-162` |
| I8 | Explorer locations (sidebar roots) | Home, Desktop, Documents, Downloads, iCloud Drive and non-"nobrowse" volumes | Home, Desktop, Documents, Downloads, OneDrive and local drives from `GetLogicalDrives`; network drives hidden | Yes | OS API. The drive listing (`GetLogicalDrives`) is now in `rightkit/crates/rightkit-document-workspace/src/explorer.rs` (found 2026-12-23); the iCloud and OneDrive handling was not re-read. Row source is the contract. | `docs/contracts/file-access-and-library.md:48,63` |
| I9 | File watching on documents | One watcher over open files. Behaviour on APFS, iCloud and external volumes is untested (#311) | Same watcher. OneDrive behaviour unproven | UNKNOWN | Unknown. Run: edit a watched file externally on an iCloud path (Mac) and a OneDrive path (Dell). | `docs/contracts/file-access-and-library.md:48,62` |
| I10 | Clipboard paste probe (QA only) | Pastes from a private named pasteboard; compiled only in `qa-native` Mac builds | No equivalent probe | Yes, QA only | OS API (NSPasteboard named boards). A Windows paste test gap is #68 and #249. | `src-tauri/src/commands/clipboard.rs:1-12`, `src-tauri/src/lib.rs:353-358`, `docs/contracts/desktop-shell.md:81` |
| I11 | Window button frames (QA only) | `viewright.traffic_lights` control command reads the three window buttons | No equivalent: Windows has custom caption buttons in the page | Yes, QA only | OS API. | `src-tauri/src/traffic_lights.rs:6-13`, `src-tauri/src/lib.rs:347-350` |

## 4. Delivery and output

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Print path | Prints the live webview print host through the native print UI | Opens an owned preview window (parent disabled while it is open); the full print host HTML is sent to it | Yes | OS API plus product decision. The code says the preview exists only on Windows and the command is a guaranteed no-op elsewhere. | `src-tauri/src/commands/print_preview.rs:31-37`, `rightkit/packages/document-core/src/app/printPipelineShared.ts:97-105`, `docs/contracts/desktop-shell.md:67,74` |
| D2 | Print preview payload safety | n/a | Document HTML is placed in a local-origin window with `innerHTML`; sanitization of interactive HTML is unread (G6) | Yes | Unknown. Run: read `printHost` and the interactive-HTML print path (desktop-shell G6). | `rightkit/packages/document-workspace/src/app/PrintPreviewWindow.tsx:22-27` (per `docs/contracts/desktop-shell.md:59`), `docs/contracts/desktop-shell.md:113` |
| D3 | Edit an image in another app | Opens the default handler | Opens Paint from the System known-folder path; if that fails, the default handler | Yes | OS API (`SHGetKnownFolderPath`). | `src-tauri/src/commands/external.rs:26-39,47-62` |
| D4 | Reveal a file | Menu text "Reveal in Finder" | Menu text "Reveal in File Explorer"; command `reveal_in_file_explorer` is broker-checked on both | Yes, label only | OS API (platform wording). | `rightkit/packages/document-workspace/src/app/sidebar/explorer/ExplorerRowMenu.tsx:48`, `rightkit/packages/document-workspace/src/app/sidebar/SidebarDocumentMenu.tsx:80`, `docs/contracts/desktop-shell.md:73` |
| D5 | New-window and link routing | Engine default | `target="_blank"`, middle-click and "open in new window" for http(s) become ViewRight web tabs (`viewright:open-url`), so WebView2 cannot spawn a detached window | Yes | OS API (WebView2 `NewWindowRequested`). | `src-tauri/src/context_menu.rs:115-146` |
| D6 | Default app for file types | LaunchServices; the shell sets a default only if the running bundle id matches. Types registered through `Info.plist` (`CFBundleDocumentTypes`, one exported MDX type) | Windows ProgIDs registered by the NSIS bundle. The app cannot set a default silently; Windows opens the Default apps list (#238) | Yes | OS API. 86 extensions in 7 groups on both. Needs Adrian to choose ViewRight once on the Dell (desktop-shell G8). | `src-tauri/src/commands/file_associations.rs:3-4,18-33,61-86`, `src-tauri/Info.plist:26,52`, `docs/contracts/desktop-shell.md:70,115` |
| D7 | Clipboard behaviour and timing | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. The shell owns the clipboard. Run: the clipboard scenarios on both shipped hosts (#249, #68). | `docs/contracts/desktop-shell.md:81` |
| D8 | Export and readback receipts | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. Save is atomic and verified through the broker with no `cfg` gate. Run: save-as and reopen the same PDF, DOCX and Markdown on both, compare bytes. | `docs/contracts/pdf.md:98,102` |

## 5. Shell and UI

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | Main window minimum size | 360 x 420 | 640 x 480 | Yes | Unknown. Not stated in the repo. Both start at 1100 x 750. | `src-tauri/tauri.macos.conf.json:9-12`, `src-tauri/tauri.conf.json:24-27` |
| S2 | Title bar and window buttons | Native decorations with the overlay title bar and system traffic lights; title hidden | Frameless window; ViewRight draws the minimise, maximise and close buttons | Yes | OS API plus product decision. Adrian is unhappy with the Windows chrome against Edge (#348, p1, open). | `src-tauri/tauri.macos.conf.json:16-18`, `src-tauri/tauri.conf.json:31`, `rightkit/packages/document-workspace/src/app/Toolbar.tsx:53-56,101-108`, `docs/contracts/desktop-shell.md:19,56` |
| S3 | Menus | One native menu bar built in Rust (app, file, edit, view, format, insert, window); renderer sends enabled and checked ids | In-window menus drawn by the page; native `install` is a no-op | Yes | OS API plus product decision. The shell menu cannot yet express check items or submenus (rightkit#1049). | `src-tauri/src/native_menu.rs:135,276-297`, `rightkit/packages/document-core/src/app/shell/nativeMenu.ts:23-25`, `docs/contracts/desktop-shell.md:56,69` |
| S4 | Traffic-light clearance in the tab strip and toolbar | Spacer and extra left padding when the sidebar is collapsed, so tabs and menus clear the lights | None needed | Yes | OS API. | `rightkit/packages/document-workspace/src/app/tabs/TabStrip.tsx:131,413-416`, `rightkit/packages/document-workspace/src/app/Toolbar.tsx:85-88` |
| S5 | Window material and first-paint colour | No OS glass. No background colour set in the window config | No Mica (R4). Window `backgroundColor` `#F7F3EC` and the WebView2 default background | Yes, first-paint only | Product decision: "Mica stays off permanently. Adrian's rule is 'no glass for us'" (relayed). In-page CSS glass exists on both and contradicts the quote (D3, A1). | `src-tauri/tauri.conf.json:32`, `docs/contracts/desktop-shell.md:18,51` |
| S6 | Foreground activation on file open | Not located on 2026-12-23. The 2026-11-03 reading (`activate_macos_foreground`, set to Regular policy and activate) finds no match in `src-tauri/` or `rightkit/crates/` | No equivalent | Yes | OS API (AppKit; `set_focus` alone is unreliable for background apps). The function sat in `pdf_bench.rs`, a bench-named module, which the repo called a defect to fix (D6); that file is gone. | `docs/contracts/desktop-shell.md:54`; `src-tauri/src/app_lifecycle.rs` (open-file path, not re-read) |
| S7 | Fatal startup alert | `osascript` display alert, 120 s timeout | PowerShell hidden, `WScript.Shell.Popup`, 120 s timeout | Yes | OS API. A third branch (`zenity`) covers other systems. | `src-tauri/src/lib.rs:95-135` |
| S8 | Console window | n/a | `windows_subsystem = "windows"` in every profile, so no console window opens | Yes | OS API. A console CLI binary is proposed because of this (CLI contract C2). | `src-tauri/src/main.rs:1-2`, `docs/contracts/desktop-shell.md:66,97` |
| S9 | Settings, onboarding and permission prompts | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. No `cfg(target_os)` gate in the settings code was found. Run: the side-by-side visual audit "light and dark, and Mac and Windows" asked for in #361. | `docs/contracts/pdf.md:22` (R8) |
| S10 | Tray and menu bar extra | UNKNOWN | UNKNOWN | UNKNOWN | Unknown. The window ACL grants tray commands but the renderer does not call them (D7). Run: launch the installed build on both and look. | `src-tauri/capabilities/default.json:34-59` (per `docs/contracts/desktop-shell.md:55`) |

## 6. Updates, model store, releases

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| U1 | Installer product | Signed, notarized DMG; DMG window 660 x 400 with background art | NSIS installer with a custom template and hooks | Yes | OS API. | `src-tauri/tauri.macos.conf.json:24-39`, `src-tauri/tauri.windows.conf.json:4`, `src-tauri/tauri.conf.json:216-220`, `right-release.config.mjs,10` |
| U2 | CPU architecture of the release | Release config builds `universal-apple-darwin` and names `ViewRight_<version>_universal.dmg`; the contracts say arm64 | x86_64 (`x86_64-pc-windows-msvc`) | Yes | Unknown. The Mac architecture is undecided and the config disagrees with itself (build-release-update D13). | `right-release.config.mjs,300`, `docs/contracts/build-release-update.md:77` |
| U3 | Update channel | Tauri updater, status URL gets `platform=darwin` | Tauri updater, status URL gets `platform=windows`. `installMode` is `passive` | Yes, platform filter and install mode | OS API (per-platform releases). Mac also carries an `NSUpdateSecurityPolicy` so only the Developer ID team's `app.viewright` may replace the bundle. The updater plugin is retired in policy but still the live transport (D2). | `src-tauri/src/license_host.rs:165-177`, `src-tauri/tauri.conf.json:38-45`, `src-tauri/Info.plist:10-20` |
| U4 | Update and install recovery | No installer hook found | NSIS hook runs `--prepare-setup` so open documents are preserved, then relaunches after setup; uninstall is deliberately not an update | Yes | OS API (NSIS scripting). Whether the Mac update flow preserves dirty state is UNKNOWN. Run: update an installed Mac build with an unsaved document open. | `src-tauri/windows/hooks.nsi:1,44-52`, `rightkit/packages/document-workspace/src/app/useDocumentRuntimeEffects.ts:499`, `src-tauri/src/app_lifecycle.rs:23-26` |
| U5 | Signing | Developer ID Application identity, hardened runtime, notarization with profile `apple-dev-notary` | Windows publisher identity per E19 (every build carries the one identity). Identity string is not in the repo | Yes | OS API. Windows value: UNKNOWN. Run: `signtool verify` on the installed exe and on a dev build. | `src-tauri/tauri.macos.conf.json:28-29`, `right-release.config.mjs`, `docs/contracts/desktop-shell.md:17,99` |
| U6 | Product version | One version for both products | One version for both products | No, and the repo says this contradicts the separate-products rule | The repo names this a contradiction (D12 against R9), not an accident. | `right-release.config.mjs`, `docs/contracts/build-release-update.md:76` |
| U7 | Build route in the working tree | `package:mac` exists in `package.json` (2026-12-23); `dev:mac` is absent | Scripts exist and carry `--platform win`; they are uncommitted (not re-checked) | Partly | Gap listed by the repo as D2 (HEAD has no build route; the working-tree route is Windows only). The repo does not call it an accident. | `package.json` (scripts); `docs/contracts/build-release-update.md:66,95` |
| U8 | Crash reporting and logs | No `cfg(target_os)` gate in `logs.rs` or the panic hook. Native log bundle: UNKNOWN | Same code. WebView2 profile is kept under the app data folder | UNKNOWN | Unknown. App data root is `<platform data dir>/Orthic Labs/ViewRight` on both. Run: force a panic and export the log bundle on both. | `src-tauri/src/lib.rs:297`, `docs/contracts/file-access-and-library.md:61` |
| U9 | RightKit mandatory-set adoption | UNKNOWN | UNKNOWN. Only a Windows gate route exists in the working tree | UNKNOWN | Unknown. Run: `rightkit-host-gate` to the qualify tier on both machines. | `docs/contracts/build-release-update.md:66,97` |
| U10 | Model download and replace flow | None found | None found | No (none) | No model store or download code was found in the `cfg` gates or the contracts read. OCR models are OS-provided (row E5). | `rightkit-ocr` (RightKit) |

## 7. Known platform-only defects

Each row is an open issue or an unproven item named in a contract. Issue numbers are in `bogusyogi/viewright`.

| Id | Area | Mac | Windows | Differs | Why | Source |
| --- | --- | --- | --- | --- | --- | --- |
| K1 | #348 title bar and menus against Edge | Not the subject | Open, p1. No side-by-side screenshots exist | Yes | Product decision pending: Adrian's approval is the acceptance. | `docs/contracts/desktop-shell.md:19,56,91` |
| K2 | #238 default app | Settable when the bundle id matches | Cannot be set silently; needs Adrian's choice in Windows Settings | Yes | OS API. | `docs/contracts/desktop-shell.md:70,115` |
| K3 | #68 packaged paste and drop acceptance | Not listed | Open, needs an installed Windows build | Yes | Unknown. | `docs/contracts/desktop-shell.md:81` |
| K4 | #287 pdf.js performance on Windows | Not the subject (PDFKit) | Open | Yes | Unknown. Run: PDF open and scroll timing on the Dell. | `docs/contracts/pdf.md:145` |
| K5 | #335, D9: whether the installed Windows build has PDF editing | Not the subject | Unrecorded. The code has no OS gate; the edit scenario passed on a Dell debug build | UNKNOWN | Unknown. Run: PDF edit on the installed Windows build. | `docs/contracts/pdf.md:47` |
| K6 | #223 and #245 Apple Vision | Second same-process canary fails with `e5rtError 13`; no real worker pass recorded | No equivalent | Yes | OS API. | `docs/contracts/pdf.md:79` |
| K7 | #222 Mac PDF release hold | No upload until installed memory and OCR acceptance pass and Adrian approves | No hold recorded | Yes | Product decision (contract C18; the rule is stated as "no upload before both"). | `docs/contracts/pdf.md:124` |
| K8 | #100 native pane password prompt, print dialog, outline and undo | No installed-build proof beyond opening | Not the subject | Yes | Unknown. Run: the password PDF (`docs/qa/fixtures/pdf-find/locked.pdf`) on an installed Mac. | `docs/contracts/pdf.md:53,151` |
| K9 | #311 file watching on APFS, iCloud, external volumes | Untested | OneDrive and drives unproven | UNKNOWN | Unknown. See row I9. | `docs/contracts/file-access-and-library.md:48` |

## 8. Coverage of every `cfg(target_os)` file

This lists every Rust file under `src-tauri/src` that contains a `target_os` gate, re-read on 2026-12-23 with `grep -rl target_os`. The 2026-11-03 list was stale: `context_menu.rs`, `webview2_env.rs`, `external.rs`, `print_preview.rs` and `pdf_bench.rs` have no platform gate now, and `pdf_bench.rs` is absent. The proposed check in "Drift check" needs this list to stay equal to the file set.

| File | Rows |
| --- | --- |
| `src-tauri/src/app_lifecycle.rs` | I1, I2, S6 |
| `src-tauri/src/commands.rs` | not read (gate at line 26, `qa-native` Mac only) |
| `src-tauri/src/commands/clipboard.rs` | I10 |
| `src-tauri/src/commands/ocr.rs` | T6, E4, E6, E10 |
| `src-tauri/src/lib.rs` | T1, E1, E4, E11, I1, I10, I11, S7, S6 |
| `src-tauri/src/license_host.rs` | U3 |
| `src-tauri/src/main.rs` | E4, S8 |
| `src-tauri/src/native_menu.rs` | S3 |
| `src-tauri/src/traffic_lights.rs` | I11 |

Not in `src-tauri/src` and not checked by the drift rule: `rightkit-ocr` (`rightkit/crates/rightkit-ocr`, rows E4, E5, E6) and `rightkit/crates/rightkit-tauri-shell/src/webview2_env.rs` (rows T1, E1, E11).

Not file-level `cfg` but still platform behaviour, covered above: `src-tauri/tauri.macos.conf.json`, `src-tauri/tauri.windows.conf.json`, `src-tauri/tauri.linux.conf.json` (Linux targets exist in config and are out of scope for this table), `src-tauri/Info.plist`, `src-tauri/windows/hooks.nsi`, and the renderer files that call `isMac()` or `isWindows()` (`rightkit/packages/document-core/src/platform.ts`, `rightkit/packages/document-core/src/app/printPipelineShared.ts`, `rightkit/packages/document-core/src/app/shell/nativeMenu.ts`, `rightkit/packages/document-workspace/src/app/DocActionBar.tsx`, `rightkit/packages/document-workspace/src/app/tabs/TabStrip.tsx`, `rightkit/packages/document-workspace/src/app/Toolbar.tsx`, `rightkit/packages/document-workspace/src/app/shell/StartPage.tsx`, `rightkit/packages/document-workspace/src/app/sidebar/explorer/ExplorerRowMenu.tsx`, `rightkit/packages/document-workspace/src/app/sidebar/SidebarDocumentMenu.tsx`, `rightkit/packages/document-workspace/src/documents/pdf/NativePdfDocument.tsx`).

One renderer call is Mac-only and has no row above: `rightkit/packages/document-workspace/src/app/useClosedTabEviction.ts:35` closes the parked native PDF reader when a PDF tab is removed from open documents, only on Mac. It follows from row E2 (the native reader has its own lifetime).

`resourceCensusDev.ts:192` (file no longer found in source, 2026-12-23) also branches on the platform for a dev-only memory census. It has no user effect and no row.

## Decisions

- Generated, not hand-kept. Ruled 2026-11-03 by the Orchestrator under Adrian's delegation (reversible; Adrian may override): the table must not be able to drift from its source. Not yet built (see Drift check). `scripts/check-parity.mjs` is the generator's check: it derives the set of platform-gated Rust files from the `cfg` gates in `src-tauri/src` and fails when section 8 differs from that set or names a row id that does not exist. Sections 1 to 7 stay hand-filled cells; the check proves each gated file has a row, not that the row is correct. The `tauri.*.conf.json` and `Info.plist` differences are not yet derived by the script.
- For Adrian to confirm: the Mac minimum window size, the Mac and Windows split of the PDF reader (contract C1 is proposed, with no decision to keep it), and the Mac release architecture (row U2).

## Drift check

Proposed, not implemented: `scripts/check-parity.mjs` does not exist (checked 2026-12-23; `scripts/` holds `check-release-truth.mjs`, `mac-association-matrix.json` and `qa-functions-consolidation.mjs`). The steps below are the spec for it. Intended use: run it through the one RightKit gate as a content scan; it prints each violation and exits 1.

1. Lists every file under `src-tauri/src` with a `cfg(...)` that names `target_os`, `windows` or `unix`, ignoring a trailing `#[cfg(test)]` module.
2. Reads section 8 of this file and collects the paths in its first column.
3. Fails when a gated file is missing from section 8, when a listed path no longer gates by platform, or when a row id in section 8 is not defined in sections 1 to 7.

Not done yet: hooking the script into the gate's scan list (RightKit owns that list), and warning when a `tauri.*.conf.json` or `Info.plist` changes without this file changing.
