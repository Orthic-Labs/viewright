# ViewRight Dogfood Runbook

This is the split of dogfood work for the current installer candidate. The goal is to separate:

- what Codex can run unattended with Windows desktop automation / MCP access
- what genuinely requires Adrian because it needs subjective product judgment, another machine, account/device context, or business/distribution decisions I cannot make for him

Current installer candidate:

`D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe`

Latest automated evidence:

`docs/qa-evidence/2026-06-12-audit-remediation.md`

Final audit-remediation installer from that pass: 6,610,769 bytes, SHA-256
`A9E7582412BE9687BCFBEC0C690C40D8542C4DDD8503D3E6A70BD5F2697D1BC2`.

Related broad matrix:

`docs/QA_MATRIX.md`

## Rules For This Pass

- Test the installed app, not only `pnpm tauri dev`, when judging release readiness.
- Record failures with a screenshot, exact file type, and repro steps.
- Keep dogfood fixtures outside the repo unless they are intentionally synthetic.
- Do not treat PDF or DOCX as "signed off" from unit tests. They need real files.
- Do not call a subjective issue "fine" just because automation can click through it.

## Codex Can Do With Windows MCP / Automation

These are suitable for an unattended run when the system is free.

### 1. Installer Lifecycle

- [x] Confirm the installer exists and has a fresh timestamp. See `docs/qa-evidence/2026-06-12-audit-remediation.md`.
- [x] Install ViewRight from `ViewRight_0.1.0_x64-setup.exe`.
- [x] Launch ViewRight from the Start menu shortcut.
- [x] Confirm the app opens without a blank first paint.
- [x] Close and relaunch the app.
- [x] Uninstall and reinstall once.

The checklist above reflects the 2026-06-12 Windows installer smoke pass. Re-run it for each fresh
release candidate because installer state and file associations are machine-local.

Evidence to collect:

- installer timestamp
- installed app version if visible
- screenshot after first launch
- note whether uninstall/reinstall leaves stale state that affects launch

### 2. Basic Open / Save Smoke

Use synthetic files generated in a temporary dogfood folder.

- [ ] Open `.txt` through ViewRight's Open flow.
- [ ] Edit text, save, close, reopen, confirm contents persisted.
- [ ] Open `.md`, switch Preview/Source, edit source, save, reopen.
- [ ] Open `.html`, use Interactive mode, open source drawer, edit, save, reopen.
- [ ] Open image file, zoom, rotate/flip if available, save/export if supported for that format.

Evidence to collect:

- before/after file contents for text formats
- screenshots for Markdown preview and HTML interactive/source drawer

### 3. Open Tab Context Menu

- [ ] Right-click an open document tab in expanded sidebar.
- [ ] Right-click an open document tab in collapsed rail.
- [ ] Confirm menu positioning does not overflow the window.
- [ ] Test `Open`.
- [ ] Test `Close`.
- [ ] Test `Pin` / `Unpin`.
- [ ] Test `Copy Path`.
- [ ] Test `Copy Relative Path`.
- [ ] Test `Copy File Name`.
- [ ] Test `Copy Folder Path`.
- [ ] Test `Copy Breadcrumbs Path`.
- [ ] Test `Reveal in File Explorer`.
- [ ] Test a web/URL tab and confirm it offers `Copy URL`, not local-only path actions.

Evidence to collect:

- clipboard values pasted into a temp text file
- screenshot of the context menu
- screenshot or note confirming Explorer reveal selects the right file

### 4. Recents And Path Authorization

- [ ] Open local files through ViewRight first.
- [ ] Close them.
- [ ] Reopen from Recents.
- [ ] Restart the app.
- [ ] Reopen from Recents again.
- [ ] Confirm no "path is not authorized; open it through ViewRight first" error for files that were originally opened through ViewRight.
- [ ] Confirm an unauthorized path cannot be manually forced through renderer-only state.

Evidence to collect:

- screenshot of Recents
- pass/fail note for each reopen path
- any console/log text if authorization fails

### 5. File Association And OS Entry Points

- [ ] Double-click `.txt` in Explorer and confirm it opens in ViewRight.
- [ ] Double-click `.md`.
- [ ] Double-click `.html`.
- [ ] Double-click `.pdf`.
- [ ] Double-click `.docx`.
- [ ] Drag/drop each supported type into the app.
- [ ] Use "Open with ViewRight" where Windows exposes it.

Evidence to collect:

- one screenshot per format after opening
- note if Windows file association is missing or stale after reinstall

### 6. Source Editor Behavior

- [ ] In `.txt`, confirm there is no unwanted code-style gutter if the current product decision is no line numbers for plain text.
- [ ] In Markdown Source, confirm the line gutter is subtle and theme-aware.
- [ ] In HTML source drawer, confirm syntax colors are legible in light theme.
- [ ] Run Find in source mode and verify first result scrolls into view.
- [ ] Delete characters from Find query and confirm stale highlights clear.
- [ ] Toggle word wrap and spellcheck without losing caret/scroll unexpectedly.
- [ ] Save with `Ctrl+S`.

Evidence to collect:

- screenshots for TXT, MD source, HTML source
- short notes on caret, scroll, selection, and readability

### 7. Markdown Reader / Editor Smoke

Use `samples/showcase.md` and `samples/feature-tour.md` for a fast committed-fixture pass, then repeat
against real local documents from the QA matrix before making release claims.

- [ ] Open a Markdown file with headings, lists, tables, links, code fences, images.
- [ ] Confirm Preview renders without layout breakage.
- [ ] Confirm Source toolbar commands still insert valid Markdown.
- [ ] Confirm Outline opens on the left and closes when clicking outside if that is the current intended behavior.
- [ ] Confirm Preview/Source toggle preserves document identity and dirty state.
- [ ] Search in Preview.
- [ ] Search in Source.

Evidence to collect:

- screenshot of Preview
- screenshot of Source
- note any outline dismissal issue

### 8. HTML Interactive / Source Drawer

- [ ] Open static HTML with inline CSS.
- [ ] Confirm default mode is Interactive.
- [ ] Toggle Safe/Interactive.
- [ ] Open source drawer.
- [ ] Edit source and confirm live preview updates.
- [ ] Save current page.
- [ ] Navigate to a local linked sub-page and edit/save it if available.
- [ ] Confirm source drawer resizing works.
- [ ] Confirm Find routes to preview when drawer is closed and source when drawer is open.

Evidence to collect:

- screenshots of interactive page and source drawer
- saved file diff or before/after snippet

### 9. Security / Broker Smoke

- [ ] Open a file from an authorized folder.
- [ ] Close it and confirm old stream URLs no longer resolve if a test harness exists.
- [ ] Try external links: `https:`, `mailto:`, blocked schemes such as `file:` or `javascript:`.
- [ ] Confirm local HTML scripts run only in the intended sandboxed Interactive mode.
- [ ] Confirm Safe mode does not execute scripts.

Evidence to collect:

- screenshot of blocked-link prompt or safe failure
- notes for allowed vs blocked schemes

### 10. Automated Regression Commands

Run from `D:\Claude\viewright`.

- [ ] `pnpm exec tsc --noEmit`
- [ ] `pnpm exec vitest run`
- [ ] `cargo check`
- [ ] `pnpm build:exe`

Evidence to collect:

- command output summary
- exact failing test names if any
- final installer path and timestamp

### 11. Real Local Document Corpus

Use documents already present on this laptop. Local files are allowed for dogfood.

- [ ] Search for representative `.txt`, `.md`, `.html`, `.pdf`, `.docx`, and image files.
- [ ] Prefer files from real project folders over synthetic fixtures.
- [ ] Open each in ViewRight.
- [ ] For editable text formats, make a reversible test edit only on a copy unless explicitly safe.
- [ ] For read-only comparison formats, do not modify originals.
- [ ] Record files that fail to open, render poorly, or feel slow.

Evidence to collect:

- file type and path
- screenshot for each representative format
- notes on render quality, performance, and any data-loss risk

### 12. PDF Side-By-Side Reader Comparison

Use local PDFs and compare ViewRight against the installed default PDF reader or Adobe Reader if available.

- [ ] Open the same PDF in ViewRight and Adobe Reader/default PDF reader.
- [ ] Compare first-page render clarity.
- [ ] Compare text selection alignment.
- [ ] Compare search result accuracy.
- [ ] Compare scroll feel and page jump behavior.
- [ ] Compare zoom fit-width and fit-page behavior.
- [ ] Test at least one long PDF, one scanned/image PDF, one mixed-orientation or image-heavy PDF if available.

Evidence to collect:

- side-by-side screenshots where possible
- notes on any visible render mismatch
- notes on scroll/search/zoom comfort

### 13. DOCX Side-By-Side Fidelity Comparison

Use local DOCX files and compare ViewRight against Word, LibreOffice, or the installed default DOCX handler if available.

- [ ] Open the same DOCX in ViewRight and Word/LibreOffice/default handler.
- [ ] Compare headings, paragraphs, tables, images, lists, and fonts.
- [ ] Make a basic edit on a copy in ViewRight.
- [ ] Save and reopen the copy in Word/LibreOffice/default handler.
- [ ] Record any formatting loss or corruption.

Evidence to collect:

- side-by-side screenshots where possible
- saved copy path
- notes on fidelity gaps and whether they are acceptable for "basic editing"

## Adrian-Only Dogfood

These are only the parts Codex cannot honestly complete from this machine. All local documents on Adrian's laptop are fair game for Codex testing, including opening the same file in Adobe Reader and ViewRight for side-by-side comparison.

### 1. Product Feel Judgment

- [ ] Decide whether the app feels premium enough in normal use.
- [ ] Judge whether source editor colors, gutters, menus, scrollbars, spacing, and text hierarchy feel ViewRight-native rather than bolted on.
- [ ] Decide whether interactions feel calm, fast, and trustworthy.

Reason only Adrian can do it:

This is taste and positioning judgment. Automation can detect overlap or bad contrast, but it cannot decide whether ViewRight feels like the product you want to put your name on.

### 2. DOCX Product-Promise Decision

- [ ] Open a real Word doc you care about.
- [ ] Make a basic edit.
- [ ] Save.
- [ ] Reopen in Word or LibreOffice.
- [ ] Decide what ViewRight can honestly claim for DOCX today.

Reason only Adrian can do it:

Codex can test mechanics and compare outputs, but the claim boundary is a product decision. Only Adrian can decide whether the observed DOCX behavior is good enough for ViewRight's positioning.

### 3. Second Laptop / Clean Machine Test

- [ ] Install on another laptop.
- [ ] Launch from Start menu.
- [ ] Open files through Explorer associations.
- [ ] Check SmartScreen / antivirus reputation prompts.
- [ ] Confirm fonts, scaling, and WebView2 behavior on that machine.

Reason only Adrian can do it:

I only have access to the current machine/session. Clean-machine reputation, DPI, Windows account state, and device-specific behavior cannot be proven from this machine.

### 4. Windows Trust And Distribution Decision

- [ ] Decide whether unsigned installer warnings are acceptable for the intended audience.
- [ ] Decide whether code signing is required before any public distribution.
- [ ] Check how the installer feels from download to first launch.

Reason only Adrian can do it:

This is business and trust-positioning judgment. I can report warnings; you decide whether they damage the launch.

### 5. Brand / Site / Public Claims

- [ ] Confirm public copy matches actual scope.
- [ ] Confirm whether the site should mention DOCX editing, PDF reading, HTML live editing, and source editing in current form.
- [ ] Confirm privacy/terms requirements before collecting emails or distributing broadly.

Reason only Adrian can do it:

These are market-facing commitments. I can audit inconsistencies, but you own the promise.

### 6. Final Personal Workflow Verdict

- [ ] Use ViewRight while doing actual work, not in a sterile QA sequence.
- [ ] Open/close/switch between documents naturally.
- [ ] Let it sit open.
- [ ] Restart the machine or app and see whether the restored state feels right.

Reason only Adrian can do it:

The real question is whether ViewRight earns a place in your daily flow. Synthetic QA cannot fully simulate that.

## Recommended Next Unattended Run

When the system is free, ask Codex to run:

> Run the ViewRight dogfood runbook sections marked "Codex Can Do With Windows MCP / Automation" against the current installer, capture screenshots/evidence, and update `docs/DOGFOOD_RUNBOOK.md` with pass/fail notes.

Minimum good run:

- Installer lifecycle
- Open/save smoke for TXT, MD, HTML
- Tab context menu
- Recents/path authorization
- Source editor behavior
- Regression commands

Full run:

- Everything in the Codex section, plus PDF/DOCX synthetic smoke if fixtures are available.

## Result Log

### Run: 2026-06-12 04:59

Installer: `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe`
Commit: `28f37b3` docs checkpoint / code checkpoint `7a18368`
Machine: Windows local
Mode: installed app

| Area | Result | Evidence | Notes |
|---|:--:|---|---|
| Installer lifecycle | ✅ | `.cache/dogfood/final-installer-20260612-045908/final-installer-smoke.txt`; installer SHA-256 `A9E7582412BE9687BCFBEC0C690C40D8542C4DDD8503D3E6A70BD5F2697D1BC2` | Silent install exited 0. Installed exe existed at `%LOCALAPPDATA%\ViewRight\viewright.exe`, launched, and closed cleanly via `CloseMainWindow()`. |
| Basic open/save | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | Earlier installed-app and real-corpus smoke opened txt/md/html/pdf/png/docx copies. Full edit/save matrix was not rerun in this final-artifact smoke. |
| Tab context menu | ⬜ | | Not run in this final-artifact smoke. |
| Recents/path authorization | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | Earlier six-format native/installed smoke persisted recents and session tabs; full authorization negative test not run. |
| File associations | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | ProgIDs/open commands registered in earlier installed-app pass; Windows `UserChoice` requires the user to choose ViewRight for Explorer double-click defaults. |
| Source editor behavior | ⬜ | | Not run in this final-artifact smoke. |
| Markdown smoke | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | Covered by earlier installed and loopback smoke, not rerun here. |
| HTML interactive/source | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | Covered by earlier installed and loopback smoke, not rerun here. |
| Security/broker smoke | ⚠️ | `docs/qa-evidence/2026-06-12-audit-remediation.md` | Save As grant release and broker behavior covered by regression tests; full installed security smoke not run. |
| Regression commands | ✅ | `state.md`; `docs/qa-evidence/2026-06-12-audit-remediation.md` | `tsc`, full Vitest, Vite build, `cargo check`, `cargo test`, `cargo build --release`, and `pnpm build:exe` passed before the final installer smoke. |

Blockers:

- No new blocker found in the final installer install/launch/close smoke.

Follow-ups:

- Run the full installed-app dogfood matrix before a public release claim, especially DOCX WYSIWYG round-trip, broader PDF comparison, image external-edit/save-as, and Explorer default-app selection after user opt-in.

Copy this block for each run.

```md
### Run: YYYY-MM-DD HH:mm

Installer:
Commit:
Machine:
Mode: installed app / dev app

| Area | Result | Evidence | Notes |
|---|:--:|---|---|
| Installer lifecycle | ⬜ | | |
| Basic open/save | ⬜ | | |
| Tab context menu | ⬜ | | |
| Recents/path authorization | ⬜ | | |
| File associations | ⬜ | | |
| Source editor behavior | ⬜ | | |
| Markdown smoke | ⬜ | | |
| HTML interactive/source | ⬜ | | |
| Security/broker smoke | ⬜ | | |
| Regression commands | ⬜ | | |

Blockers:

Follow-ups:
```
