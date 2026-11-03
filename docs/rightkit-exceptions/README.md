# RightKit exceptions: how this folder relates to the ledger

`.rightkit/ownership-exceptions.json` is the one register of ViewRight code that is not product code and still lives
in the app. Each entry names a path (never the whole repository), the owner package, the issue that moves the code
(a RightKit issue when the owner lacks the capability, a ViewRight issue when the owner has it and the app must adopt
it), and an expiry (legacy entries: 2026-11-30 at the latest). The `M*.md` files in this folder stay as the
explanation behind each entry: need, what the published owner lacks, other apps, proof.

An entry is deleted in the same commit that removes the app code it covers, when its issue ships.

## In the ledger (26 entries on 2026-10-24)

| Path | Owner | Issue | Section |
|---|---|---|---|
| `src-tauri/src/native_menu.rs` | rightkit-tauri-shell | bogusyogi/rightkit#1049 | M1 b1 |
| `src-tauri/src/commands/print_preview.rs` | rightkit-tauri-shell | bogusyogi/rightkit#1050 | M1 b2 |
| `src-tauri/src/lib.rs` (drag-drop arm) | rightkit-tauri-shell | bogusyogi/rightkit#995 | M1 b3 |
| `src-tauri/src/commands/external.rs` (`reveal_in_file_explorer`) | rightkit-tauri-shell | bogusyogi/rightkit#1051 | M1 b4 |
| `src-tauri/src/commands/settings.rs` | rightkit-tauri-shell (host settings bridge) | bogusyogi/viewright#385 | M1 b6c |
| `src-tauri/src/webview2_env.rs` | rightkit-tauri-shell | bogusyogi/rightkit#1052 | M1 webview2-env |
| `src-tauri/src/context_menu.rs` | rightkit-tauri-shell | bogusyogi/rightkit#1053 | M1 context-menu (external-navigation resolved 2026-11-03: `host_windows_plugin()` keeps the shell NavigationPolicy, `external_navigation.rs` deleted) |
| `src-tauri/src/app_lifecycle.rs` | rightkit-tauri-shell | bogusyogi/rightkit#1054 | M1 open-path-queue |
| `src-tauri/src/logs.rs` | rightkit-logs, rightkit-tauri-shell logs | bogusyogi/rightkit#1055 | M15 b1 |
| `src/state/legal.ts` | @rightkit/legal-ui | bogusyogi/rightkit#1056 | M14 |
| `src-tauri/qa-e2e/tests/common/mod.rs` (`accept_legal_gate`) | rightkit-qa | bogusyogi/rightkit#1057 | M20 b1 |
| `scripts/qa-browser-functional-helpers.mjs` | @rightkit/qa | bogusyogi/rightkit#1058 | M20 b3 |
| `src-tauri/src/license_host.rs` (`ViewRightDevice`) | rightkit-device | bogusyogi/rightkit#1059 | M11 b5 |
| `src/settings/sections/UpdateLicenseBlock.tsx` | @rightkit/settings-ui | bogusyogi/rightkit#1066 | M12 |
| `src/app/tabs/TabStrip.tsx` | @rightkit/react-shell | bogusyogi/rightkit#1060 | M2 tab-strip |
| `src/documents/toolbarPrimitives.tsx` | @rightkit/react-shell | bogusyogi/rightkit#1061 | M2 format-toolbar-primitives |
| `src/app/sidebar/SidebarPrimitives.tsx` | @rightkit/react-shell | bogusyogi/rightkit#1062 | M2 anchored-panels |
| `src/app/sidebar/SidebarRail.tsx` (rail container and icon button) | @rightkit/react-shell | bogusyogi/rightkit#1087 | M2 sidebar-rail |
| `src/platform.ts` | @rightkit/platform-ui | bogusyogi/rightkit#1063 | M2 platform-qa-override |
| `src/settings/settings.tsx` (-rgb companions) | @rightkit/theme | bogusyogi/rightkit#1064 | M2 theme-rgb-channels |
| `src/settings/settings.tsx` (boot cache) | @rightkit/settings-ui | bogusyogi/rightkit#988 | M10 boot-cache |
| `public/boot.js` (pre-bundle boot-cache read, early window show) | @rightkit/settings-ui | bogusyogi/rightkit#988 | M10 boot-cache |
| `src/settings/sections/DiagnosticsSection.tsx` | @rightkit/settings-ui | bogusyogi/rightkit#1065 | M10 diagnostics-section |
| `src-tauri/src/app_paths.rs` (home folder) | rightkit-fs | bogusyogi/rightkit#765 | M6 b2 |
| `src-tauri/src/commands/explorer.rs` (known-folder block: `dirs::desktop_dir`, `document_dir`, `download_dir`) | rightkit-fs | bogusyogi/rightkit#765 | M6 b2 |

Removed with the code on 2026-10-24: the release-status fetch (`src/state/updateLicense.ts`, M17 b1: the shell update host reads it natively, bogusyogi/rightkit#1069 stays open for the platform filter) and the cache-directory repair (`src-tauri/src/app_paths.rs`, M6 b1: it existed only for `tauri-plugin-http`, which is gone).

## Open rulings on the mandatory set

`rightkit-mandatory.json` declares M3, M4, M7 and M22 not applicable (M3, M4, M7: bogusyogi/rightkit#1140; M22: bogusyogi/rightkit#994) and M17 not applicable pending bogusyogi/rightkit#1068 (no HTTP request of its own; `rightkit-http` is only transitive via `rightkit-license`). One enforced row stays undeclared on purpose: M1 `@rightkit/tauri` (bogusyogi/rightkit#1067). The package has nothing ViewRight can use (`rightSuiteTauriAppConfigs.viewright` names commands the app does not register), so the row is neither adopted nor declared not applicable until that ruling lands.

## Not in the ledger

Under the placement rule (app-specific means product domain logic and product presentation only) product code is not
an exception, so the 16 entries below were removed on 2026-10-24. The sections stay here as the record of why the
published owners do not replace them. The Rust files below use RightKit owners for the mechanisms (path broker,
`rightkit-file-watch`, `rightkit-pdf`, `rightkit-ocr`, `rightkit-db`); what is left is ViewRight's document and format
model.

| Section | Code | Why it is product |
|---|---|---|
| M1 b6a | `src-tauri/src/commands/explorer.rs` | The sidebar Explorer: locations, one-level listings, the grant of supported files, per-folder watches. Only ViewRight has a file tree over arbitrary user folders. The known-folder block (`dirs::desktop_dir`, `document_dir`, `download_dir`) is the one part that is not product; it is in the ledger under bogusyogi/rightkit#765. |
| M1 b6b | `src-tauri/src/commands/library.rs` | Recents, pins, per-document view state and session restore in ViewRight's database. |
| M1 b6d | `src-tauri/src/commands/document_io.rs` | Open, save, copy and asset commands over the path broker with ViewRight's format table and conflict hashes. |
| M1 b6e | `src-tauri/src/watcher.rs` | The command surface over `rightkit-file-watch` with ViewRight's debounce and filter policy for open documents. |
| M1 b6f | `src-tauri/src/commands/pdf_adapter.rs` | PDF inspect, compose and save commands over `rightkit-pdf` and `rightkit-ocr`; the PDF editor is ViewRight's product. |
| M1 b6g | `src-tauri/src/pdf_bench.rs` | Debug instrumentation of ViewRight's own PDF stream path; commands exist only in the `bench-native` build. |
| M1 b6h | `src/state/tauriBridge.ts` | The renderer's invoke sites for the app-owned commands above; shell commands already go through `@rightkit/tauri-shell`. |
| M1 preview-protocol | `src-tauri/src/preview_protocol.rs` | The two preview kinds' CSP strings, store limits and trust: ViewRight's security policy over the shell's `PreviewStore`. |
| M1 html-devtools | `src-tauri/src/html_devtools.rs` | Which document, window and command open DevTools for the interactive HTML preview; the mechanism is the shell's `DevToolsPolicy::ContentOnly` and `open_content_devtools`. |
| M18 update-flow-adapter | `src/state/updateLicense.ts` (update flow) | ViewRight's update states: when the licence nudge shows, the manual-download fallback and the install-failed recovery, mapped from the owner's native client. |
| M20 b2 | `src-tauri/qa-e2e/tests/common/mod.rs` (scroll and suffix click) | QA for ViewRight's 5001-row virtualized, path-keyed tree and path-suffix tabs. |
| M2 sidebar-column | `src/app/Sidebar.tsx` | Layout and persistence of ViewRight's resizable, collapsible Pinned/Recent/Locations column. |
| M2 tab-overview | `src/app/tabs/TabOverview.tsx` | Product behaviour of a multi-document viewer: open-document overview with search, type chips and bulk close. |
| M2 tab-fuse-curves | `src/app/tabs/TabFuseCurves.tsx` | ViewRight's visual skin: the active tab joins the reader surface. |
| M2 visual-skin | `src/styles/index.css` | Brand skin over the structure-only shell CSS. |
| M2 theme-picker | `src/settings/AppearanceMenu.tsx` | The sidebar footer theme menu over ViewRight's preset registry. |

If a RightKit owner later publishes a mechanism for one of these, the section is the starting point for adopting it.
