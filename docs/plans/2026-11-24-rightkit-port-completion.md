# ViewRight → RightKit port: completion plan

Date: 2026-11-24 · Baseline: `main` at `8c1e4fe9` (pushed) · Tracking: [viewright#376](https://github.com/bogusyogi/viewright/issues/376) · Packet: `docs/plans/2026-10-20-rightkit-adoption.md`

"100%" means:

- ViewRight keeps only product code.
- Every shared mechanic is consumed from a pinned, published RightKit package.
- `.rightkit/ownership-exceptions.json` holds only the one permanent product exception: content-only HTML inspection.
- Installed QA passes on Windows and macOS.

## Where the Codex port left off

The Codex thread (`01a1fd7f…`, 21–22 Nov) landed about 79 small local commits. All of them are now pushed. Highlights:

- Adopted `useLatest` from RightKit, replacing 52 ref patterns in 28 files.
- Adopted RightKit platform shortcut labels and list navigation for DOCX search.
- Adopted the shared native event subscriptions.
- Scoped DevTools to active Interactive HTML only.
- Removed the Cargo fallback from the journey launcher.
- Kept stale legal receipts for re-acceptance (`59e5810a`).

astra62's adversarial review left two RightKit gaps open:

1. **File reveal**: needs an exact-file operation that leaves the recent token usable and grants no read access.
2. **Legal-gate QA**: must tell an absent gate apart from a control failure, and must verify that a submission fails after one click.

Still blocked:

- Installed and native QA, because the Dell gate refused admission: its receipt is missing.
- Inspecting the live HTML iframe: [rightkit#1672](https://github.com/bogusyogi/rightkit/issues/1672) and viewright#375.

Already gone from source (checked at `8c1e4fe9`):

- `destination_write_lock` and the local `write_atomic`.
- `mac_pdf_view.rs`.
- Renderer licence headers (`getInstallHeaders` and `licenseHeaders`).
- The local global-shortcut dispatcher.
- The generic WebView2 COM view-source menu.
- Direct `Command` use in `report_fatal_startup`, which now uses `rightkit_child_process::OwnedCommand`.
- The direct DB read in `load_persisted_enabled`.

The checkboxes in the AP-VR packet were never ticked. They need reconciling (Phase 4).

## Phase 0: before 2026-11-30 (all 21 exceptions expire)

All 21 records in `.rightkit/ownership-exceptions.json` share the `2026-11-30` date. Act on each one before then.

**Retire now.** The upstream gap is closed and published:

| Exception | Upstream | Action |
|---|---|---|
| `src-tauri/src/license_host.rs` (`ViewRightDevice`) | rightkit#1059 closed: `DeviceIdSource for DeviceService` shipped in `rightkit-device` 0.4.1 | Bump `rightkit-device` from `=0.4.0` to the qualified version with `license-client`. Delete the local adapter and keep the credential account as configuration. |
| `src-tauri/src/app_paths.rs` home dir | rightkit#765 closed: `rightkit-fs` 0.4.12 `user_dirs` | Bump `rightkit-fs` from `=0.4.9` to `0.4.12`. Use `user_dirs::home`, keeping the isolated QA home guard. |
| `src-tauri/src/commands/explorer.rs` known folders | rightkit#765 (same release) | Use `user_dirs::{desktop,documents,downloads}`. Drop the `dirs = "7.0.0"` dependency. |
| `src-tauri/src/logs.rs` early record and safe clear | rightkit#1055 closed | Find which `rightkit-tauri-shell` or `rightkit-logs` release carries the fix. If it's in shell > 0.7.0, do this together with Phase 1. |

**Renew.** For each of the other 17 records, set a new review date and link the still-open upstream issue (see Phase 3). Don't let any record lapse silently.

## Phase 1: shell bump, `rightkit-tauri-shell` 0.7.0 → current

The pin is `=0.7.0`. Version 0.8.2 adds `route_new_windows_with` and changes the typed host dependencies.

- Migrate the host dependencies, then route WebView2 `NewWindowRequested` to tabs through the shell. This retires most of `context_menu.rs` (rightkit#1053).
- Move `@rightkit/tauri-shell` and `@rightkit/tauri` to their matching releases.
- Pick up the logs fix from Phase 0 if it shipped here.
- Done when: content DevTools are still scoped to HTML content, shell DevTools stay denied, and focused native checks pass on Windows and macOS.

## Phase 2: app-only work (no upstream dependency)

- **viewright#385**: move the settings document to `rightkit_settings_*` and the `@rightkit/settings-ui` shell adapter. Keep only the Explorer record in `commands/settings.rs`, then narrow that exception.
- **viewright#375 / rightkit#1672**: live iframe inspection. RightKit owns content-only DevTools on the live registered preview. ViewRight moves Interactive HTML into html-content webviews (`docs/plans/2026-10-17-html-content-webviews.md`). The inspector must stop opening a separate copy (`html_devtools.rs`).

## Phase 3: adopt RightKit gaps as they publish

Each row stays an exception until its owner publishes and qualifies a release. Then: pin the exact version, delete the local mechanic, keep the app configuration, and remove the record in the same commit.

| Local file | Package | Upstream |
|---|---|---|
| `commands/external.rs` reveal (astra62 gap 1) | rightkit-tauri-shell | rightkit#1051 |
| `qa-e2e/tests/common/mod.rs` `accept_legal_gate` (astra62 gap 2) | rightkit-qa | rightkit#1057 |
| `native_menu.rs` | rightkit-tauri-shell MenuSpec | rightkit#1049 |
| `commands/print_preview.rs` | rightkit-tauri-shell WindowSpec | rightkit#1050 |
| `lib.rs` DragDrop arm | rightkit-tauri-shell + @rightkit/tauri | rightkit#995 |
| `webview2_env.rs` | rightkit-tauri-shell ProfileEnv | rightkit#1052 |
| `app_lifecycle.rs` macOS activation | rightkit-tauri-shell | rightkit#1054 |
| `app/tabs/TabStrip.tsx` | @rightkit/react-shell | rightkit#1060 |
| `documents/toolbarPrimitives.tsx` | @rightkit/react-shell | rightkit#1061 |
| `app/sidebar/SidebarPrimitives.tsx` | @rightkit/react-shell Popover | rightkit#1062 |
| `app/sidebar/SidebarRail.tsx` | @rightkit/react-shell | rightkit#1087 |
| `settings/settings.tsx`, `public/boot.js` | @rightkit/settings-ui | rightkit#988 |
| `settings/sections/DiagnosticsSection.tsx` | @rightkit/settings-ui | rightkit#1065 |
| `settings/sections/UpdateLicenseBlock.tsx` | @rightkit/settings-ui | rightkit#1066 |

Do these first: #1051 and #1057. astra62 has already reviewed them, and HeardRight shares both.

## Phase 4: close-out

1. **AP-VR-14**: reconcile every `docs/rightkit-exceptions/M*.md` entry and registry row. Each one ends as one of:
   - retired, with its receipt;
   - product data or action;
   - retained, with evidence and a sunset date.
2. **AP-VR packet**: tick AP-VR-01…13 against source evidence. Many are already done (see above) but still unchecked.
3. **AP-VR-12**: search for residue across Rust, TS/TSX, the Tauri command lists, lockfiles and release artifacts.
4. **Installed QA** on Windows and macOS:
   - Clear the Dell gate receipt first.
   - Run the journeys with the explicit VR binary (no Cargo fallback).
   - Record the exact commands and results.
5. Close viewright#376.

## Order

Phase 0 retirements and renewals, then Phase 1, then Phase 2. Phase 3 runs as rows unblock (#1051 and #1057 first), then Phase 4.
