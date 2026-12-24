# ViewRight port audit: business logic still in the app, 24 December 2026

**Verdict: the port is not complete.** The completion report says "37 of 37 moved". Three of those still have their old files on `main`, and at least nine more pieces of logic were left or missed.

App `main` at `bc73c6aa`. RightKit `integration/audit-fixes` at `5f28cd5cb`. Six later commits (to `999e966c0`) touch only one finding, number 5. Nothing was compiled or run; every effect below comes from reading the source.

## Bucket 1: RightKit already does it, the app still has its own

| # | App | What is wrong | RightKit owner |
|---|---|---|---|
| 1 | `src-tauri/src/binary_stream.rs:10,29` | The app caps image streaming at 50 MiB. RightKit opens images up to 200 MiB. **An image between 50 and 200 MiB opens and then fails to load.** The 150 MiB cap on line 9 is also a copy. | `rightkit-docs/src/files/mod.rs:11,15`; `rightkit-tauri-shell/src/stream.rs:104` |
| 2 | `src-tauri/windows/hooks.nsi:11-13` | Deletes the Start Menu shortcut and creates a new one **without the Windows app identity**. It does this even on an update or `/NS`, when the shared installer skips the shortcut, and it runs after the step that repairs identities, so nothing puts it back. | `release/templates/nsis-in-place-upgrade.nsi:1121,1133,1137,1358-1362` |
| 3 | `src-tauri/windows/installer.nsi` (985 lines) | Old installer. `tauri.conf.json` uses the shared one. Counted as moved. | `release/templates/nsis-in-place-upgrade.nsi` |
| 4 | `src-tauri/src/app_lifecycle.rs` (39 lines) | Old file, no longer compiled. Counted as moved. | `rightkit-tauri-shell` |
| 5 | `public/boot.js` (28 lines) | Old hand copy of the boot script, which `vite.config.ts:48` now generates. Counted as moved. RightKit has since changed its script, so the two differ. | `document-core/src/settings/bootScript.ts` |
| 6 | `shared/document_formats.tsv` (91 lines) | Byte-identical copy of RightKit's table. No app code reads it; `build.rs:16` watches it and `right-release.config.mjs:62` seals it. Missing from the staying list. | `rightkit-docs/data/document_formats.tsv` |

## Bucket 2: not in RightKit

| # | App | Logic | Proposed owner |
|---|---|---|---|
| 1 | `src-tauri/build.rs:29-187`, `capabilities/default.json` | Hand-kept list of 157 command names. It is behind the shell: `rightkit_update_relaunch` is not granted, so **"Install & relaunch" cannot relaunch** and the user is told to restart. The restart button that follows calls the same command and is refused too. `rightkit_update_set_busy` is also missing, though nothing calls it today. | `rightkit-tauri-shell`: export the list |
| 2 | `patches/pdfjs-dist@6.4.299.patch` | Fixes to pdf.js, including a Mac memory fix. ViewRight's install applies them to `@rightkit/pdf-ui` too, but any other app using that package goes without. Missing from the staying list. | `@rightkit/pdf-ui` |
| 3 | `ShortcutHelp.tsx:6-57`, `paletteCommands.ts:56-76`, `SidebarRail.tsx:55`, `DocActionBar.tsx` hints, `StartPage.tsx:66`, `native_menu.rs:46-115` | Key chords typed again in the app. The help list already misses F5/Ctrl+R, Ctrl+V, Ctrl+G and Ctrl+Alt+P. RightKit binds the keys but exports no table. | `@rightkit/document-workspace` (`useGlobalShortcuts`) |
| 4 | `src-tauri/src/native_menu.rs:31-37` | RightKit web code calls `set_native_menu_state`, which only ViewRight defines, and swallows the error. A second app's menu state would fail silently. | `rightkit-tauri-shell` menu, called from `document-core/src/app/shell/nativeMenu.ts:50,57` |
| 5 | `src-tauri/windows/hooks.nsi:18-25` | Per-format file icons in the registry, then a shell refresh. | `@rightkit/release` template |
| 6 | `TypographySection.tsx:89-94`, `EditorSection.tsx:14-19` | Line-height range and source-size presets. RightKit clamps neither saved value. | `@rightkit/document-core` settings |

## Borderline: I would leave these, your call

| App | What |
|---|---|
| `DocActionBar.tsx:555-697` | View-mode value chosen by each button |
| `SidebarRail.tsx:63-67,98-102` | "Search this folder" and pinned-item click routing |
| `src-tauri/src/lib.rs:325-327` | A hidden start does not start the command service |
| `src-tauri/src/document_host.rs:31` | Home folder treated as isolated when the data folder fails |
| `src-tauri/cli/src/main.rs:50-57` | Lists of which error codes give which exit code |
| `vite.config.ts` server block; release marker names in two files | Build configuration; the second copy of the markers is deliberate |
| `AboutSection.tsx:49`, `copy/notices.ts:51` | Licence title and format list repeated inside wording |
| `DocumentRouterTable.tsx:139-164` | Turns RightKit's pane flags into CSS; the rule itself is already in `useDocumentRouterTableModel` |
| `src-tauri/src/logs.rs:54-59` | Adds `html` to the log redaction keys |
| `DocActionBar.tsx:240-241` | Hides the DOCX Format and Insert menus in Read; `textMenuRules` covers text documents |
| `src-tauri/src/site_root.rs:57-65` | Three extra names on the asset deny list |
| `scripts/check-release-truth.mjs` | Product identity check kept as a release script in the app |

## Where the completion report is wrong

1. **"Moved 37":** bucket 1 numbers 3, 4 and 5 are still on `main`. The report files them under CLEANUP, because that chat was under a delete ban.
2. **The staying list leaves out** the pdf.js patch and the format table.
3. **False or misleading reasons:** `build.rs` is called "Dev-only QA entry", but it is the released app's permission list. `boot.js` is called unreferenced. `binary_stream.rs` and `hooks.nsi` are called "values", which hides bucket 1 numbers 1 and 2.

**What held up:** a reader found all 37 behaviours present in RightKit, and my own check found that the 154 RightKit imports and 243 Rust names the app uses all exist there (a name check, not a compile). Most other "stays" entries are wording, layout, theme, data or wiring.

A reader also reports that five moves changed behaviour (`license_host.rs`, `preview_protocol.rs`, `context_menu.rs`, `UpdateLicenseBlock.tsx`, `publishedSections.tsx`). The port's own `move-*.md` notes record them; I did not re-check them. The `MainReveal` wiring stays open: it is missing wiring, not logic left in the app.

## Method and limits

- **Cross-review:** the MailRight audit chat reviewed this report (`/Volumes/D/scratch/port/viewright/REVIEW-BY-MAILRIGHT.md`). I checked its corrections against source and applied them: the pane rule moved to borderline, the native menu command moved to bucket 2, and the shortcut, restart and pdf.js wording changed.
- **Mac and Dell:** ViewRight at `bc73c6aa` on both (the Dell was 19 commits behind and was fast-forwarded). RightKit integration at `999e966c0` on both.
- **Graph:** the ViewRight graph was refreshed. The RightKit graph was **not used**: it could not be built within the service's 300-second limit (bogusyogi/prana#908). Readers searched the source.
- **Readers:** 11 haiku agents, at most five at once: seven read the app by area, one checked the 37 moves, three worked from RightKit back to the app.
- **Checked by me:** every row in both bucket tables. The borderline table and the behaviour changes come from the readers.
- **Not covered:** the reverse readers only sampled parts of RightKit. QA code is not counted; `qa/go` shares 14 function names with `rightctl` and none of the bodies match.
- **Not run:** compile, type check, tests, the app.

## Resolution (24 December 2026)

Port finished by this repository's own chat. RightKit side: branch `port/vr-finish` (`1c1abed20`), queued for merge. App side: the commit that adds this section. Nothing is compiled, built or type-checked yet, and the app pins wait for the publish, so `main` does not build until the pins move.

| Row | Outcome |
|---|---|
| Bucket 1: all six | Moved: app code deleted |
| Bucket 2: all six | Moved |
| View-mode value chosen by each button | Stays: button-to-value composition; the states and targets come from RightKit rules |
| Collapsed sidebar search and pinned clicks | Moved: `useSidebarRailModel`, `folderSearch` |
| Hidden start and the command service | Moved: `tauri_host::open_service` |
| Home folder isolation | Moved: `DocumentHost` |
| CLI exit codes | Moved: `FileCommands::run_cli` |
| Vite server block and release marker names | Stays: build configuration; the second copy of the markers is deliberate |
| Licence title and format list in wording | Stays: copy |
| Pane styles | Moved: `useDocumentRouterTableModel` |
| `html` log redaction key | Moved: suite keys in the shell |
| Word Format and Insert menus in Read | Moved: `docxMenuRules` |
| Asset deny names | Moved: `tauri_host` asset policy |
| Release check script | Product names stay; its four inline rules moved to `releaseIdentityProblems` |

Two independent reads of the change also found the menu title's Alt hint, the expanded sidebar's folder search and a retyped help key; all three moved. The `MainReveal` wiring is done: `windows::reveal_unshown_after`.

The five behaviour changes from the earlier port are deliberate. One is user-visible: a licence folder that is linked, owned by someone else or cannot be made owner-only is now refused, and the app runs as free until the folder is fixed.

