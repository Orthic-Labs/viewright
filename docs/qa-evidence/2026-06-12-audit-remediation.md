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

## Remediation Verified

- Save As for an existing file now releases the replaced broker grant.
- Untitled first-save does not attempt to revoke a fake `untitled:` path.
- Current documentation no longer claims cross-document search is unbuilt; it documents the shipped mounted/warm-tab scope.
- Current documentation no longer lists the old PDF `window.prompt` password gap.
- Keep-alive docs/comments now consistently describe `visibility:hidden`, not `display:none`.
- Native cold-start `.txt` launch now opens and persists through the same broker/session path as other
  file-backed formats.
- Frontend error messages now render structured Tauri errors as readable text instead of `[object Object]`.

## Still Requires Installed-App Dogfood

These are not proven by this evidence file:

- Installing the NSIS bundle, launching from Start, closing/relaunching, uninstall/reinstall.
- Windows file associations and Explorer double-click open paths.
- Real PDF side-by-side fidelity/performance checks.
- Real DOCX round-trip checks against Word/LibreOffice/default handler.
- Image external-edit/save-as dogfood.
- Subjective product feel and release-readiness judgment.
- macOS CI/runtime proof for macOS-only menu/titlebar/font behavior.
