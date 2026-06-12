# ViewRight QA Evidence — 2026-06-12 Audit Remediation

Commit baseline verified before remediation: `dccefc9 fix(viewright): make macOS menu bar actually compile (SubmenuBuilder API)`.

Working tree note: this pass intentionally did not touch the pre-existing uncommitted `site/` redesign/font changes.

## Automated Gates

All commands were run from `D:\Claude\viewright` unless noted.

| Check | Result | Evidence |
|---|---:|---|
| TypeScript | PASS | `pnpm exec tsc --noEmit` exited 0 |
| Vitest | PASS | `pnpm exec vitest run` → 56 files, 272 tests passed |
| Vite production build | PASS | `pnpm exec vite build` exited 0 and emitted `dist/` |
| Rust tests | PASS | from `src-tauri`: `cargo test` → 54 tests passed |
| Rust format | PASS | from `src-tauri`: `cargo fmt --all --check` exited 0 |
| Rust clippy gate | PASS | from `src-tauri`: `cargo clippy -- -D warnings` exited 0 |
| Site preflight | PASS | `pnpm run preflight:site` → no QA artifacts or local references |
| Diff whitespace | PASS | `git diff --check` clean except pre-existing `site/assets/site.css` CRLF notice |

## Installer Artifact

Built with:

```powershell
pnpm build:exe
```

Result:

| Artifact | Size | Last write time | SHA-256 |
|---|---:|---|---|
| `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe` | 6,608,838 bytes | 2026-06-12 03:23:00 local | `9AD9207E3EDDFDCD6B482DEE57889A3B7E175143B5A97BD6191FDE09A52E2864` |

The same file exists under `src-tauri\target\release\bundle\nsis\ViewRight_0.1.0_x64-setup.exe`.

Follow-up current-tree installer after commit `8b505bf`:

| Artifact | Size | Last write time | SHA-256 |
|---|---:|---|---|
| `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe` | 6,610,640 bytes | 2026-06-12 04:15:49 local | `A997F9BFED80286125B7CAB0BF9541D5D520DA3CF2C0E5D7EA03E081CCAC1F24` |

Final audit-remediation installer after checkpoint `7a18368`:

| Artifact | Size | Last write time | SHA-256 |
|---|---:|---|---|
| `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe` | 6,610,769 bytes | 2026-06-12 04:56:30 local | `A9E7582412BE9687BCFBEC0C690C40D8542C4DDD8503D3E6A70BD5F2697D1BC2` |

Final-artifact installed smoke after docs checkpoint `28f37b3`:

| Surface | Result | Evidence |
|---|---:|---|
| Silent install | PASS | Final installer `/S` exited 0 |
| Installed binary | PASS | `%LOCALAPPDATA%\ViewRight\viewright.exe`, 9,487,360 bytes, SHA-256 `347B844B0AEC86A52C0E3A7A53E557A193C87221714CA8A585DB3458E866AD3B` |
| Launch/close | PASS | Installed exe launched and `CloseMainWindow()` closed it cleanly |
| Profile hygiene | PASS | `%APPDATA%\ViewRight` was backed up before the launch smoke and restored afterward |
| Evidence log | PASS | `.cache/dogfood/final-installer-20260612-045908/final-installer-smoke.txt` |

## Browser/Loopback Smoke

Started Vite on `http://127.0.0.1:5187/` and verified these URLs returned HTTP 200:

- `/?qa=1&doc=md`
- `/?qa=1&doc=html`
- `/src/main.tsx`

Playwright-driven hidden browser interaction was not run because Playwright is not installed in this repo/runtime, and no new dependency was added for this evidence pass.

## Browser Interaction Pass

Follow-up run from the current `main` tip after the macOS menu checkpoint (`02d8c54`). Started Vite on
`http://127.0.0.1:5188/?qa=1` using the built-in browser QA mocks and drove it with the Codex in-app
Browser.

| Surface | Result | Evidence |
|---|---:|---|
| Markdown preview + FindBar | PASS | `/?qa=1&doc=md` opened `source-notes.md`; `Ctrl+F` opened the shared FindBar; searching `ViewRight` showed `1 / 1` and enabled previous/next controls |
| Settings / session restore | PASS | Settings opened as a dialog; Privacy showed `Session restore on/off`; toggling off and back on moved the selected ring/class between the two controls |
| Locked brand defaults | PASS | Theme settings exposed primary accent `#0066F1`; app loaded without missing-font console errors |
| HTML interactive/source surface | PASS | `/?qa=1&doc=html` opened Interactive mode with scripts toggle, back/forward/reload, viewport controls, iframe, and source drawer; toggling source exposed the HTML source actions and `data-mode="qa"` source text while the iframe stayed mounted |
| Image viewer polish | PASS | `/?qa=1&doc=image` opened the image toolbar with fit/100%/zoom +/-/percentage presets plus crop/adjust/text/size/rotate/flip/reset controls; zoom interaction kept the toolbar stable |
| Browser console | PASS | No warning/error entries reported by the in-app Browser console after the Markdown, Settings, HTML, and image checks |

This is still loopback browser evidence, not installed-desktop evidence. It narrows the runtime gap for
app-shell, settings, HTML, and image-polish flows, but it does not prove native file associations,
installer lifecycle, real PDF fidelity/performance, DOCX round-trip fidelity, or macOS behavior.

## Native Release-Exe File-Backed Smoke

Follow-up run from current `main` after the loopback Browser checkpoint (`a761941`). Used the rebuilt
release executable at `D:\Claude\viewright\src-tauri\target\release\viewright.exe` and disposable file
fixtures under `D:\Claude\viewright\.cache\dogfood\native-2026-06-12b`.

The run found a real cold-start bug: launching a `.txt` file into the native process opened an app error
instead of the file. Before error normalization, the modal displayed `[object Object]`; after normalizing
structured frontend errors it displayed the backend message, `unsupported file type`, which pointed to
the Rust classifier. The classifier now maps `.txt` and `.text` to `txt`, and cold-start pending paths are
captured at app startup before plugin setup.

| Surface | Result | Evidence |
|---|---:|---|
| Native TXT cold launch | PASS after fix | `notes-copy.txt` opened as TXT; screenshot: `.cache/dogfood/native-2026-06-12b/txt-cold-launch-fixed.png` |
| Native multi-format launch | PASS | Started with TXT, then second-instance-launched Markdown, HTML, PDF, PNG, and DOCX fixtures into the same release exe |
| Persistence | PASS | SQLite showed all six disposable fixture paths in both `recent_files` and `session_tabs`; PDF retained `view_meta` with page/scale/fit-width/rotation |
| Shutdown | PASS | Main window closed cleanly via `CloseMainWindow()`; no forced process kill was needed |

The app database files under `%APPDATA%\ViewRight` were backed up before this smoke run and restored
after evidence capture, so the disposable fixture recents/session rows were not left in the local app
profile.

Verification for this native fix:

| Check | Result | Evidence |
|---|---:|---|
| Rust format | PASS | `cargo fmt --all --check` exited 0 |
| Rust check | PASS | `cargo check` exited 0 |
| Rust tests | PASS | `cargo test` → 56 tests passed |
| TypeScript | PASS | `pnpm exec tsc --noEmit` exited 0 |
| Focused Vitest | PASS | `pnpm exec vitest run src/app/App.test.tsx src/app/useHtmlSession.test.ts src/documents/html/HtmlDocument.test.tsx` → 37 tests passed |
| Vite production build | PASS | `pnpm exec vite build` exited 0 and emitted `dist/` |
| Release exe build | PASS | `cargo build --release` rebuilt `src-tauri\target\release\viewright.exe` |

This is native release-exe evidence, not installer lifecycle or Explorer file-association proof. It does
not replace the remaining installed-app dogfood items below.

## Installed-App Lifecycle Smoke

Follow-up run using the current-tree NSIS installer from commit `8b505bf`.

| Surface | Result | Evidence |
|---|---:|---|
| Silent install | PASS | `ViewRight_0.1.0_x64-setup.exe /S` exited 0 |
| Installed binary | PASS | `%LOCALAPPDATA%\ViewRight\viewright.exe`, 9,486,336 bytes, SHA-256 `D6C5116187AEBE8D28E763EBFE5E6FBAAC2D959F5F52704D80D0B5A95F0CCEE0` |
| Start Menu shortcut | PASS | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\ViewRight.lnk` points to the installed exe; screenshot after launch: `.cache/dogfood/installer-2026-06-12/start-menu-launch.png` |
| Installed six-format open | PASS | Installed exe opened disposable TXT/Markdown/HTML/PDF/PNG/DOCX fixtures; screenshot with DOCX active: `.cache/dogfood/installer-2026-06-12/installed-six-format.png`; Markdown isolated retry screenshot: `.cache/dogfood/installer-2026-06-12/installed-markdown-isolated.png` |
| Persistence | PASS with timing note | SQLite showed TXT/HTML/PDF/PNG/DOCX in `recent_files` and `session_tabs` after rapid launch; Markdown was not recorded in the rapid batch but persisted when launched alone immediately afterward |
| Open With registration | PASS | HKCU/HKCR ViewRight ProgIDs and `shell\open\command` entries exist for text, Markdown, HTML, PDF, image, and Word/DOCX document classes |
| Default double-click ownership | EXPECTED LIMITATION | Windows `UserChoice` retained existing default apps (`BraveHTML`, `Word.Document.12`, Photos/Notepad-style AppX handlers, etc.); Explorer double-click will not use ViewRight until the user explicitly chooses it as the default/Open With handler |
| Silent uninstall | PASS | `uninstall.exe /S` exited 0 and removed the installed exe, Start shortcut, and uninstall registry entry |
| Silent reinstall | PASS | Installer `/S` restored the installed exe, Start shortcut, and uninstall registry entry |
| Post-reinstall launch/close | PASS | Start shortcut launched the installed app and `CloseMainWindow()` closed it cleanly |

The app profile database files under `%APPDATA%\ViewRight` were backed up before fixture smoke and
restored after evidence capture, so disposable recents/session entries were not left in the local profile.

## Real-Corpus Installed-App Smoke

Follow-up installed-app run copied local real documents into
`.cache\dogfood\installer-2026-06-12\real-corpus\` and opened the copies, not the originals.

| Surface | Result | Evidence |
|---|---:|---|
| Real scanned PDF | PASS | `real-pcr.pdf` opened as a 2-page PDF with page controls and rendered scanned content; screenshot: `.cache/dogfood/installer-2026-06-12/real-pcr-pdf.png` |
| Real scan-page image | PASS | `real-scan-page.jpg` opened in the image viewer with fit/100%/zoom controls visible; screenshot: `.cache/dogfood/installer-2026-06-12/real-scan-image.png` |
| Real DOCX copy | FAIL | `real-wechat-docx-copy.docx` opened the DOCX shell but rendered a blank page; screenshots: `.cache/dogfood/installer-2026-06-12/real-corpus-docx-active.png`, `.cache/dogfood/installer-2026-06-12/real-corpus-docx-after-pagedown.png` |
| DOCX structure check | FAIL supports blocker | The DOCX contains 70 `w:t` text runs, including `装箱单（Packing List）`, seller/company/address fields, one table, black run colors, and no obvious altChunk/drawing-only body |

This promotes DOCX real-file fidelity from "needs dogfood" to a proven release blocker. Synthetic DOCX
fixtures are not enough: at least one real DOCX with extractable text currently renders blank in the
installed app.

## DOCX Blank-Render Fallback

Follow-up from checkpoint `dc0794d` mitigated the blank real-DOCX failure. The failing
`real-wechat-docx-copy.docx` was diagnosed through the vendored pipeline: the DOCX package parser,
ProseMirror document, and flow-block conversion all contained the expected Chinese/English text. The
failure is therefore in editable page rendering/paint, not text extraction.

ViewRight now keeps the DOCX editor mounted but overlays read-only extracted text when parsed text exists
and the renderer produces a blank page, with a conservative guard for CJK documents affected by this real
fixture. Release-exe dogfood against the same failing copy showed the fallback instead of an empty page;
screenshot: `.cache/dogfood/installer-2026-06-12/real-docx-cjk-fallback.png`.

Verification for the fallback:

| Check | Result | Evidence |
|---|---:|---|
| TypeScript | PASS | `pnpm exec tsc --noEmit` exited 0 |
| Focused DOCX Vitest | PASS | `pnpm exec vitest run src/documents/docx/DocxPane.test.tsx src/documents/docx/docxFind.test.ts src/documents/docx/vendor-upgrade-guard.test.ts` → 3 files, 11 tests passed |
| Full Vitest | PASS | `pnpm exec vitest run` → 57 files, 276 tests passed |
| Vite production build | PASS | `pnpm exec vite build` exited 0 and emitted `dist/` |
| Release exe build | PASS | `cargo build --release` rebuilt `src-tauri\target\release\viewright.exe` |

This closes the "real DOCX is mistaken for empty" P0, but it is not a WYSIWYG render fix and does not
prove edit/save round-trip fidelity against Word or LibreOffice.

## PDF Side-By-Side Rotation Fix

Follow-up from checkpoint `a33dd19` compared the same scanned PDF in ViewRight and Adobe Acrobat:
`.cache/dogfood/installer-2026-06-12/real-corpus/real-pcr.pdf`.

| Surface | Result | Evidence |
|---|---:|---|
| Adobe Acrobat first-page render | PASS reference | Header rendered upright; screenshot: `.cache/dogfood/installer-2026-06-12/real-pcr-adobe.png` |
| ViewRight previous first-page render | FAIL before fix | Earlier ViewRight screenshot showed the same page upside-down: `.cache/dogfood/installer-2026-06-12/real-pcr-pdf.png` |
| PDF structure check | FAIL supports blocker | `pypdf` reported `/Rotate 180` on both pages; ViewRight was passing `rotation: 0` to pdf.js and overriding the intrinsic page rotation |
| ViewRight rotation fix | PASS | `viewportRotation(page.rotate, userRotation)` now feeds main page rendering and thumbnails, so ViewRight user rotation is additive rather than replacing PDF metadata |

Verification for the PDF/image follow-up:

| Check | Result | Evidence |
|---|---:|---|
| PDF focused Vitest | PASS | `pnpm exec vitest run src/documents/pdf/pdfShared.test.ts src/documents/pdf/PdfViewer.test.tsx` → 2 files, 5 tests passed |
| Image shell workflow Vitest | PASS | `pnpm exec vitest run src/app/App.test.tsx` → 16 tests passed, including image Save As, dirty image Save, and `paint` external-edit wiring |
| TypeScript | PASS | `pnpm exec tsc --noEmit` exited 0 |
| Vite production build | PASS | `pnpm exec vite build` exited 0 and emitted `dist/` |
| Release exe build | PASS | `cargo build --release` rebuilt `src-tauri\target\release\viewright.exe` |

This closes the concrete scanned-PDF intrinsic-rotation failure found by the side-by-side pass. Broader
PDF corpus dogfood is still needed for long text PDFs, mixed orientation, search alignment, scroll feel,
and fit-width/fit-page comfort.

## Launch-Prep PDF, DOCX, Text/Code, and Updater Pass

Follow-up from checkpoint `4a73e70` added two launch-facing app changes and dogfooded them in the
installed app:

| Surface | Result | Evidence |
|---|---:|---|
| Text/code extensions | PASS | Installed app opened disposable `.json`, `.ts`, `.ps1`, and `.log` files as `txt`; SQLite recorded all four in `recent_files` / `session_tabs` with format `txt`. |
| Windows associations | PASS | Installed registry showed `.json`, `.ts`, `.ps1`, and `.log` under `ViewRight Text and Code Document`; existing `.pdf` and `.docx` ProgIDs remained registered. |
| App updater plumbing | PASS | Tauri updater/process plugins compile and About now tries signed in-app update check/install/relaunch, falling back to GitHub latest-release check when the updater manifest is absent. |
| PDF real corpus | PASS | Real `real-pcr.pdf` opened and stored PDF view metadata; the existing real 26-page incorporation PDF remains readable. |
| PDF large page count | PASS | Generated `incorporation-130-page-stress.pdf` from the real incorporation PDF; installed app opened it as PDF and persisted view metadata. testfile.org direct download endpoints returned 403 in this environment. |
| DOCX real Word open | PASS | Microsoft Word COM opened both the Word-authored QA DOCX and real CJK `real-wechat-docx-copy.docx`; the real file exposed 1,232 chars, 1 table, and 62 paragraphs. |
| DOCX ViewRight display | PASS with known fallback | Installed ViewRight opened real CJK DOCX and showed extracted text fallback instead of blank content. |
| DOCX Word round-trip | PASS | Word created a DOCX, ViewRight inserted/saved sentinel `VR_SAVED_ROUNDTRIP_2026_06_12`, and Word reopened the saved file with the sentinel present. |

Build artifacts:

| Artifact | SHA-256 |
|---|---|
| `ViewRight_0.1.0_x64-setup.exe` | `DDFB18CEB196AE32DF60C4F615C997DC62A648BFF965302A15AD2F77D27FB04B` |
| Installed `%LOCALAPPDATA%\ViewRight\viewright.exe` | `ABDE5CBE750EC7530449F409D945FEECB1E9C17BC307A9FDE3541F0FD0BD4BE6` |

The updater private key used for this build is intentionally outside the repo:
`%APPDATA%\ViewRight\updater.key`. Keep it secret; CI/release builds need it as
`TAURI_SIGNING_PRIVATE_KEY_PATH` or equivalent.

## Remediation Verified

- Save As for an existing file now releases the replaced broker grant.
- Untitled first-save does not attempt to revoke a fake `untitled:` path.
- Current documentation no longer claims cross-document search is unbuilt; it documents the shipped mounted-open-tab scope.
- Current documentation no longer lists the old PDF `window.prompt` password gap.
- Keep-alive docs/comments now consistently describe `visibility:hidden`, not `display:none`.
- Native cold-start `.txt` launch now opens and persists through the same broker/session path as other
  file-backed formats.
- Frontend error messages now render structured Tauri errors as readable text instead of `[object Object]`.
- Broad text/code support keeps explicit `.env` opens, while HTML relative-link grants reject `.env` and
  common dot-config secrets.
- Current-tree installer installs, uninstalls, reinstalls, launches from Start, and registers ViewRight
  Open With handlers for supported document classes.
- Final audit-remediation installer installs silently, launches, closes cleanly, and leaves the local
  app profile restored after the smoke run.
- Real DOCX files that parse text but render blank now show a read-only extracted-text fallback instead
  of an apparently empty document.
- PDF rendering now preserves each page's intrinsic `/Rotate` metadata while keeping ViewRight's rotate
  controls additive; thumbnails use the same rotation calculation.
- Image Save As / Save / external `paint` routing have shell-level regression coverage.
- Installed-app tab drag-reorder now has before/after edge behavior: upper-half drops before the target,
  lower-half drops after it, the fourth/end position is reachable, and the active-tab vertical accent is
  suppressed while the horizontal drop indicator is visible. Verified after `cddc7f5` with WebView2 CDP
  against the installed app.
- Installed-app launch-prep dogfood covers text/code extensions, registry associations, updater compile
  path, PDF large-page-count stress, and DOCX Word round-trip.

## Still Requires Installed-App Dogfood

These are not proven by this evidence file:

- Installed-app image external-edit/save-as dogfood.
- Subjective product feel and release-readiness judgment.
- macOS CI/runtime proof for macOS-only menu/titlebar/font behavior.
- Explorer double-click as the default app after the user explicitly chooses ViewRight for an extension.
- A full DOCX engine/render fix for real files that trigger the extracted-text fallback.
- Paid-update server/entitlement endpoint for the updater. The app-side updater is wired; the endpoint
  and license/update-key validation are not yet implemented.
