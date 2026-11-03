# ViewRight port: status and RightKit asks (2026-11-03)

Written by the ViewRight owner chat. Uncommitted. Source plan: `docs/audits/2026-11-01-rightkit-package-master-plan/` in bogusyogi/rightkit (branch claude/fervent-ramanujan-661oob).

## State of main

Local main was 16 commits behind origin/main. I fast-forwarded it; my uncommitted work (package.json scripts, `.githooks/`, `docs/contracts/`, inventory) is kept on top.
Another session already pushed these port commits to origin/main:

| Commit | Row |
|---|---|
| 404845ae | Vendored eigenpal core/i18n replaced by published 1.9.0; unused agents package dropped; `@rightkit/tauri` added |
| 25574e39 | rightkit-document-workspace and rightkit-docs adopted. Its message says "not compiled on this host (disk)" |
| ca37d145 | Waitlist worker moved to `@rightkit/waitlist-worker` |
| ac4b690e | M1 window host: `@rightkit/tauri` wired for the native log bundle |

**No compile of origin/main exists.** 25574e39 rewrote about 25 Rust files without compiling, so a compile error may already be on main.

## Compile is blocked on this host

- Direct `cargo` is forbidden here. `rustright cargo check --release --locked` returns `RK_CARRIER_REQUIRED`: a compile runs only through `rightkit-gate`.
- `rightkit-host-gate --to compile --route` fails first with git "dubious ownership": `D:\Claude\viewright` is owned by BUILTIN\Administrators and the gate runs as BOGUS-DELL\adrds. This needs a `safe.directory` entry in the real profile (or an ownership fix), which is a machine setting I have not changed.
- Adrian's build approval rule (build-release-update C25) says every build needs his approval for that one build. The task text says "compile before every push to main", which I read as an instruction to compile, not as his per-build approval. No build has been run.

## Row status

| Row | Registry | Status |
|---|---|---|
| M1 `@rightkit/tauri` | 0.3.0 published | Done on origin/main, uncompiled |
| `@eigenpal` core/i18n | 1.9.0 published | Done on origin/main |
| `@eigenpal/docx-editor-react` | 1.9.0 published | **Still `file:./vendor/docx-editor/packages/react`.** Plan: published 1.9.0 plus the host-toolbar patch carried by `@rightkit/docx-editor` (`patches/docx-editor-react-host-toolbar.patch`, 79 lines). Not done. |
| `@rightkit/docx-editor` | 0.1.0 published | **Blocked, see below** |
| `@rightkit/document-workspace` | UNPUBLISHED | BLOCKED-PUBLISH |
| `@rightkit/html-editor` | UNPUBLISHED | BLOCKED-PUBLISH |
| `@rightkit/markdown-editor` | UNPUBLISHED | BLOCKED-PUBLISH |
| `@rightkit/document-core` | 0.1.0 published | Not in the mapping table; the published docx-editor depends on it. See below |
| Rust rows (fs, qa, docs, document-workspace, crash, file-watch, tauri-shell, logs, daemon, license, child-process, device, credentials, ocr, pdf) | all match the app's `=` pins | Nothing newer to adopt |
| `rightkit-bench` | 0.1.0 published | Not adopted (`scripts/` and `src-tauri/src/pdf_bench.rs` still in the app) |

## RightKit asks

1. **docx-editor cannot be adopted alone.**
   - `@rightkit/docx-editor@0.1.0` imports 14 modules from `@rightkit/document-core` (platform, settings, state/diagnostics, resourceCensus, documentPrinting, docBar, toolbar and find shells).
   - The app's own `src/` holds separate copies of the same modules. Two copies mean two instances of the settings, platform and diagnostics state, so the pane would read state the app never writes.
   - It therefore has to move together with document-core, i.e. with the `@rightkit/document-workspace` row.
2. **document-core 0.1.0 does not match the app's code.**
   - Of 106 compared source files, 38 are identical and 68 differ.
   - Most of the 68 differ by a few lines, apparently import rewrites. The big ones are real behaviour:
     - `settings/settings.tsx`: 880 differing lines.
     - `settings/settingsBackend.ts`: 282.
     - `docx/eigenpalReact.ts`: 113.
     - `pdf/PdfViewer.tsx`: 59.
     - `pdf/usePdfEditor.ts`: 49.
     - `docx/DocxPane.tsx`: 45.
     - `state/tauriBridge.ts`: 43.
     - `pdf/pdfBench.ts`: 42.
     - `state/browserQa.ts`: 41.
   - Please say whether the package or the app is current, and publish a version that carries the app's behaviour, so adoption deletes code instead of changing it.
   - Per-file counts: `D:\agent-cache\tmp\claude\D--Claude-viewright\58235d31-92a3-4aea-b11e-dc1b3373246f\scratchpad\core-diff.txt`.
3. **`@rightkit/document-core` is not in ViewRight's mapping.** The mapping lists `@rightkit/document-workspace` for the same code. Confirm which package ViewRight should depend on.
4. **docx-editor patch is unapplied.** The published package ships the patch as a file only. Until the upstream PR lands, the host toolbar needs `@eigenpal/docx-editor-react@1.9.0` patched in the app (pnpm `patchedDependencies`), or the package must ship a patched build. Which one?
5. **docx-editor lacks a ViewRight toolbar file.** The app has `ViewRightDocxToolbar.tsx`; the package ships `HostDocxToolbar.tsx`. Confirm the two are the same code under a new name.

## Update 2026-11-03 (BLOCKED-PUBLISH re-check)
- Still unpublished: `@rightkit/document-workspace`, `@rightkit/html-editor`, `@rightkit/markdown-editor`.
- `@rightkit/document-core` 0.1.0 and `@rightkit/docx-editor` 0.1.0: published; swap prepared in `docs/port/migrate-document-core.mjs`, held until an install and compile are verified. RightKit confirmed (cloud agent, via the Orchestrator): packages are newer, the app copy is the older source; keep the app's diagnostics (alias until `configureDiagnostics` ships in document-core 0.1.1); keep the vendored eigenpal react override.
- NEW ask (MISSING-EXTRACT): `rightkit-bench` 0.1.0 holds timing, sqlite plan probes and article scoring only. ViewRight's PDF perf bench (`src-tauri/src/pdf_bench.rs`, 255 lines of PDF stream and range counters plus the macOS foreground helper) and the association/PDF bench matrices in `scripts/` are not in it. Add them, or declare them app exceptions.

## URGENT ask 2026-11-03 (found by reading, no compile): rightkit-document-workspace 0.1.1 lacks `pub mod markdown_index`
`src/lib.rs` of the published 0.1.1 (the only version) does not declare the module whose file ships in the crate, so `src-tauri/src/commands/markdown.rs:6` (`use rightkit_document_workspace::markdown_index::...`) fails with E0432 and origin/main does not compile. Ask: publish 0.1.2 with `pub mod markdown_index;` (it already depends on `walkdir`); ViewRight then pins `=0.1.2`. Everything else in the read-trace of the four port commits checked out (see `APPROVAL-REQUEST-compile.md`).

## Ask 2026-11-03 (bogusyogi/viewright#57)
`rightkit_document_workspace::settings::SettingsStore::new` takes the parent folder and the namespace, so ViewRight keeps one parent-folder resolver (`app_paths::data_dir`) for `commands/settings.rs`. Ask: a constructor taking the `AppRoot` path (or an `AppRoot`), then ViewRight deletes `data_dir` and `root_parent`.

## 2026-11-03: assessment of @rightkit/markdown-editor, html-editor, document-workspace 0.1.0 (read-only, tarballs read, nothing installed)

Verdict for all three: ADOPT AFTER ASK. The packages mirror ViewRight's own tree (markdown/mdx 138+9 files, html 54 of 58, app shell 123 modules, about 24k lines in document-workspace alone). Order: document-core (and docx-editor), then markdown-editor and html-editor together, then document-workspace last.

Asks for RightKit:
1. `@rightkit/document-core`: publish a version carrying the app's current behaviour (68 of 106 files differ per the earlier ask); all three editors import it, and two copies of tauriBridge/diagnostics/settings state are not acceptable.
2. markdown-editor: ship `markdownReading.css` and the `--md-measure`, `--md-size`, `--md-leading` consumers; without them the reading-width, size and line-spacing settings (#353) stop applying.
3. markdown-editor: restore the byte-bounded projection cache (`ByteBoundedLru`, 24 MiB) in `pmFromMarkdown`; the package has a plain 4-entry Map (#305).
4. All three pin prosemirror-view 1.42.6 and prosemirror-transform 1.12.2; the app pins 1.42.8 and 1.12.4. Align or loosen, or two copies of prosemirror-view break plugin keys.
5. document-workspace reads `@rightkit-host/legal/*`, `src/generated/legal-contract.json` and `package.json` through a host alias; document the host contract and `setHostAppName("ViewRight")`. It also needs the docx-editor host-toolbar patch (existing ask 4/5).
6. None of the three has registry attestations: each exact version needs a `trustPolicyExclude` row (app side, done when adopted).
Unverified: behaviour parity (compiled JS only, token overlap 0.8-0.9; app/App is 0.35), find-with-regex, htmlBridgeScript parity.

## 2026-11-03: coverage dropped when the browser-style journeys were deleted (not silent)

The deleted journeys drove the Vite dev build with an injected fake native host or a CDP observer. These checks have no installed-build equivalent yet. Owner is who must move it next.

| Item | Why dropped | Owner / what is needed |
|---|---|---|
| Image Save As / Save, reopen | rightkit-qa 0.10.0 `Control` has no native file-dialog API | rk: native file-dialog driver in rightkit-qa (ask sent by Orchestrator) |
| Window close / quit with unsaved tabs: Save All, Quit without saving ordering | needed a fake native host | rk: qa-native quit/close driver, or VR journey once qa 0.10.2 lands |
| Block-draft stale and disk-conflict statuses | injected `__viewrightQa*` globals | VR: journey that edits the file on disk behind the app (installed build) |
| Deferred and failing writes (save error paths) | fake host injected failures | Adrian decision: needs a fault-injection hook, which the no-test-mode rule forbids; propose an OS-level read-only file instead (VR) |
| PDF/image commit-on-quit | fake native host | rk, with the quit driver above |
| Interactive HTML/MDX frame probes: live CSS update, viewport meta, inline handler count, meta refresh, parent isolation, remote script, dev-server notice, runtime-only block toast, link click inside the frame, MDX `--vr-*` properties, JSX button click | frame has an opaque origin, only Find is observable from the parent | rk: frame observer in rightkit-qa (frame-scoped eval) |
| Compact 390px shell and per-format layout sweeps | needed a resizable browser viewport | rk: window-resize in Control; then VR |
| Tab overview, Ctrl+N reorder, source-edit/recompile loop, block-edit planner journeys | not ported in this pass | VR: next journeys, not blocked |

Unproven until run on the installed build (pending-QA): image "Actual size" assertion is weak (fit mode already 100%); media-ui selectors (`img.rk-iv-img`, `[data-rk-image-stage]`, `.rk-iv-canvas-box`, `select[aria-label="Zoom percent"]`, zoom/rotate button labels); real `ctl.drag` reorders tabs; Arrow key tab selection keeps focus; no permanent `[role=menu]` breaks the popover close check; Safe-mode in-place link navigation for an unmarked site folder; text draft survives process kill (3 s flush wait).

## 2026-11-03: 0.1.1 re-assessment (tarballs read, nothing installed; details in docs/port/ASSESS-editor-0.1.1.md)

- document-core 0.1.1: no `markdownReadingWidthPx` / `markdownFontSizePx` / `markdownLineHeight` settings; `configureDiagnostics` absent; 42 of 97 modules not in the exports map.
- markdown-editor 0.1.1: `markdownReading.css` reads only `--doc-*` (no `--md-measure` / `--md-size` / `--md-leading`), so #353 is not delivered; the 24 MiB LRU never caches an oversized document (ours keeps the current revision), so #305 is weaker.
- docx-editor 0.1.1: `docxSectionRepair` (#265) not shipped; the host-toolbar patch is not registered in `patchedDependencies`.
- document-workspace 0.1.1: `markdownReading.ts` and `docxSectionRepair` have no home in any package; the app's `file:` react override has to become registry 1.9.0 plus the patch.
- html-editor 0.1.1: the only package that could take `src/documents/html/**` (except the four shell files), but those four ship in document-workspace, so the deletion waits on it too.
Status: pins NOT applied; a pin without deleting the replaced code is declaration-only. Rows stay blocked on rk.

## 2026-11-03: journey steps for the built-awaiting-QA batch (#366, #394, #352; not written, need the installed run)

- html_preview.rs: load interactive HTML with an unmuted playing audio element, switch tab, assert muted and paused, switch back, assert the original muted value and playback restored (#394). Type in a rich block draft, follow a local HTML link, assert the edit is committed, not discarded (#366).
- Markdown: two tabs, click mid-document in A without scrolling, wait 1s, force-kill, relaunch, assert caret offset and scroll in A, no dirty marker, B keeps focus (#352).
