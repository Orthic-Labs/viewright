# Mac Release Handoff

Updated: 2026-08-24

Purpose: give a Mac-specific agent the smallest complete packet for validating and maintaining the signed, notarized, user-testable macOS release path.

## Current State

- Snapshot of 2026-08-24 (the source is now 0.1.167 per `package.json:3`; see `state.md` for later Mac builds). The local artifact at that time was ViewRight 0.1.99 universal DMG at
  `/Volumes/D/claude/viewright/ViewRight_0.1.99_universal.dmg`, SHA-256
  `d084dd6e54bfe86a8338c669053ab5574b75498e5e71c1b73cc1f180d2a72492`. Apple accepted app & DMG
  notarization; both staples validate, Gatekeeper accepts them as Notarized Developer ID, hardening
  scan is clean, & RightKit seal is `viewright-0.1.99-381f7f22`. No upload was performed.
- Local `pnpm build:mac` signs, notarizes, staples, and verifies the DMG using `Developer ID Application: Adrian D'souza (6KLGD3LLKF)` and the `apple-dev-notary` notarytool keychain profile.
- There is no desktop installer workflow in this repository (no `.github/` directory; `docs/SIGNING.md` says the repo no longer ships one). Mac artifacts are built locally with `pnpm build:mac`.
- Remaining Mac work is release dogfood and publication hygiene, not Developer ID signing/notarization setup.
- `docs/SIGNING.md` is the source of truth for Apple Developer ID, notarization env vars, verification commands, and CI secret shape.

## Files To Read First

- `docs/SIGNING.md`
- `docs/ARCHITECTURE.md`
- `docs/FEATURES.md`
- `package.json`
- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`
- `src-tauri/src/lib.rs`
- `src-tauri/src/commands/external.rs`
- `src-tauri/src/context_menu.rs`
- `src-tauri/src/commands/dialogs.rs`
- `src-tauri/src/commands/document_io.rs`
- `src-tauri/src/path_broker.rs`
- `src/app/useGlobalShortcuts.ts`
- `src/app/App.tsx`
- `src/styles/index.css`

## Mac-Specific Difference Checklist

Use this as the audit map. The Windows app working is not proof that these work on macOS.

### Toolchain And Dependencies

- Node/pnpm versions match `package.json` and lockfile expectations.
- Rust stable toolchain is installed for the target Mac architecture.
- Tauri CLI can build the app without Windows-only assumptions.
- Vendored DOCX packages under `vendor/docx-editor/` resolve on a case-sensitive filesystem.
- pdf.js decoder WASM assets are bundled and load from `/pdfjs/` in the packaged app.
- No build script assumes PowerShell, `cmd.exe`, Windows paths, or `.exe` artifacts for Mac steps.
- Native dependencies used by Tauri/WebKit are available on the runner/local Mac.
- `pnpm install --frozen-lockfile` succeeds from a clean checkout.

### Window Chrome, Traffic Lights, And Titlebar

- macOS traffic lights are visible, correctly positioned, and not covered by custom header/sidebar chrome.
- The draggable titlebar region does not block clicks on tabs, sidebar controls, toolbar buttons, or traffic lights.
- Fullscreen/green traffic-light behavior is acceptable.
- Window close/minimize/zoom behavior follows Mac expectations.
- If the app uses custom titlebar spacing, verify it on Retina and non-Retina displays.
- Native menu bar exists and contains expected app/menu items; Windows-only menu labels should not leak through.
- Closing the last window vs quitting the app follows the intended Tauri/macOS lifecycle.

### Keyboard And Menu Conventions

- Cmd replaces Ctrl for common commands: Open, Save, Find, New, Close Tab, Reopen Closed Tab, Command Palette, tab switching.
- Cmd+Q quits with dirty-work protection.
- Cmd+W closes the active tab/window with dirty-work protection.
- Cmd+`,` opens Settings if wired.
- Option/Alt shortcuts do not conflict with text input or macOS menu behavior.
- Text input fields receive normal Mac editing shortcuts.
- Global paste/open-from-clipboard does not fire while focused inside CodeMirror, DOCX, inputs, or textareas.

### Finder And File Associations

- Finder "Open With" works for TXT, Markdown, HTML, PDF, DOCX, PNG/JPG/WebP.
- Double-click after user chooses ViewRight routes the file to the app.
- Opening a second file while the app is running routes into the existing instance.
- Drag/drop from Finder opens broker-granted files.
- "Reveal in Finder" or equivalent shell action works if exposed.
- File icons, bundle name, app id, and document type labels are correct.
- Quarantine/Gatekeeper first-launch prompts are acceptable after notarization.

### Clipboard And NSPasteboard

- Copied Finder files open through the broker.
- Copied screenshots/images become supported temporary image files.
- Copied plain text opens as a new untitled draft only when focus is not in an editor.
- Pasting images into Markdown/HTML source still embeds or handles them as intended.
- Clipboard behavior does not require Windows CF_HDROP/CF_DIB assumptions.

### Dictation And Text Input

- Apple dictation from Edit -> Start Dictation inserts text into a focused plain text draft.
- Apple dictation inserts text into Markdown/HTML/source CodeMirror editors when the editor has focus.
- Apple dictation inserts text into DOCX editable content if the ProseMirror/editor surface has focus.
- Apple dictation does not unexpectedly trigger "Open from clipboard" or app-level paste shortcuts while an editor is focused.
- Apple dictation failure modes are recorded separately for non-editable previews, sidebars, modal shells, and the image canvas.
- Image text overlay dictation is tested explicitly: select an existing text object, enter its text-editing state, start dictation, and confirm whether Fabric's hidden textarea receives dictated text.
- If dictation fails only for canvas/image text, capture whether normal keyboard typing still works in that same focused text object.
- If dictation fails everywhere, verify whether WKWebView has text-input focus and whether the native Edit menu item is enabled but not delivering text.

### WebView And HTML Preview

- WKWebView behavior for sandboxed `srcdoc` matches the security model.
- Interactive HTML can load remote CDN scripts/fonts/network where browser-parity preview requires it.
- Safe HTML remains scriptless.
- Local relative assets and links stay folder-confined through the broker.
- Cmd-click/middle-click local links open background tabs if supported.
- Target-blank/new-window routes to ViewRight tabs or the system browser as intended.
- Context menus do not rely on WebView2-only APIs.
- DevTools access has an explicit Mac answer; F12/WebView2 DevTools is not portable.
- Inactive iframe keep-alive via `visibility:hidden` works in WKWebView.
- Minimized-window idle behavior is Mac-specific: Windows uses WebView2 `TrySuspend()` after a minimized/hidden idle delay, but WKWebView does not expose a direct equivalent through ViewRight's current Tauri/Wry surface. Verify macOS's native hidden-window throttling and do not claim the Windows suspend path exists on Mac unless a separate WKWebView strategy is implemented.

### Filesystem, Paths, And Watchers

- APFS case sensitivity does not break imports or vendored package paths.
- Symlink containment checks work on APFS.
- External edit watchers work on Desktop, Downloads, iCloud Drive, and external volumes.
- Atomic save/backup behavior works on APFS.
- Non-UTF-8 text detection/save behavior still works.
- Path display/copy actions do not assume backslashes or drive letters.

### Format-Specific Mac Checks

- Markdown: preview/source, GFM tables, code highlighting, KaTeX, Mermaid, anchors, outline.
- TXT/code: edit, save, reopen, word wrap, spellcheck.
- HTML: interactive/safe/source drawer, linked sub-pages, loopback URLs.
- PDF: decoder WASM, scanned/JBIG2, JPEG2000, color-managed pages, password, outline, thumbnails, rotation.
- DOCX: real Word-authored file opens, edits, saves, and reopens in Word/LibreOffice.
- Images: decode support for PNG/JPG/WebP/GIF/BMP/SVG/ICO/AVIF, editing, export, sibling paging.

### CI And Release Artifacts

- Apple Silicon and Intel jobs both build.
- Artifact names clearly distinguish architecture and signed/notarized status.
- The workflow imports Developer ID certificates into a temporary keychain only.
- App Store Connect API key material is passed through secrets only.
- The updater private key is separate from Apple code signing credentials.
- DMG stapling succeeds.
- CI does not publish unsigned Mac artifacts as public releases by accident.

## Primary Task

Validate the macOS release path for signed and notarized Apple Silicon and Intel artifacts without changing product scope.

Expected output:

1. exact current build status on a Mac
2. exact signing/notarization verification status
3. minimal repo changes needed, if any
4. required GitHub secrets
5. local verification commands and results
6. any Mac runtime blockers found during dogfood

## Build Commands

Run the full local release/audit gate first:

```bash
pnpm install --frozen-lockfile
pnpm verify
```

Then build the signed/notarized local Mac artifact:

```bash
pnpm build:mac
```

On this local release machine, `pnpm build:mac` uses the saved `apple-dev-notary` keychain profile. On a fresh machine or CI runner, provide signing credentials through secrets/env vars:

```bash
export APPLE_API_ISSUER="<issuer-id>"
export APPLE_API_KEY="<key-id>"
export APPLE_API_KEY_PATH="/path/to/AuthKey_<KeyID>.p8"
export TAURI_SIGNING_PRIVATE_KEY_PATH="$HOME/.viewright/updater.key"
pnpm build:mac
```

## Signing Verification

```bash
codesign --verify --deep --strict --verbose=2 "ViewRight.app"
spctl --assess --type execute --verbose "ViewRight.app"
xcrun stapler validate "ViewRight_0.1.3_universal.dmg"
```

Expected public-release result: `spctl` accepts the app as Developer ID signed, and the DMG staple validates.

## Runtime Dogfood Checklist

Run against the built `.app` or installed DMG, not only a dev server.

- Launch, quit, relaunch.
- Open from Finder with TXT, Markdown, HTML, PDF, DOCX, PNG/JPG.
- Drag/drop the same formats from Finder.
- Verify second file open routes into the existing app instance.
- Verify session restore after relaunch.
- Verify Cmd shortcuts: find, save, open, tab switch, command palette.
- Verify right-click/context menus do not expose broken Windows-only actions.
- Verify clipboard behavior through NSPasteboard: copied files, text, and screenshots/images.
- Verify Apple dictation in TXT, Markdown source, HTML source, DOCX, and image text overlays.
- Verify HTML interactive preview:
  - sandboxed `srcdoc`
  - remote CDN scripts/fonts
  - local relative assets
  - loopback links
  - external links opening in the system browser while ViewRight remains on the document
  - source drawer
- Verify PDF decoder WASM loads from `/pdfjs/` inside the packaged app:
  - scanned/JBIG2
  - JPEG2000
  - color-managed pages
  - password PDF
  - outline/bookmarks
- Verify DOCX opens and saves at least one real Word-authored file.
- Verify image viewing/editing and sibling folder paging.
- Verify Finder file associations after user opt-in.
- Verify Gatekeeper first-launch behavior.

## Known Risk Areas

- DMG bundling may require a real logged-in GUI session because the layout step uses Finder/AppleScript.
- WKWebView may differ from WebView2 for `srcdoc`, CSP inheritance, context menus, and inactive iframe keep-alive.
- WKWebView does not currently have a ViewRight-wired equivalent to Windows WebView2 `TrySuspend()`; macOS hidden/minimized power behavior must be measured separately.
- NSPasteboard needs platform-specific validation; Windows clipboard behavior is not proof.
- File watching and external-edit conflict behavior should be tested on APFS, iCloud Drive folders, Downloads, Desktop, and external volumes.
- DOCX fidelity is experimental; do not turn a successful smoke test into a broad Word-compatibility claim.
- Mac benchmark/performance numbers do not exist yet; do not reuse Windows benchmark claims.

## Do Not Do

- Do not publish or market a specific macOS artifact without current signed/notarized verification evidence for that artifact.
- Do not change ViewRight pricing or feature scope.
- Do not add PDF annotation, OCR, AI, or new platform features as part of Mac release work.
- Do not remove the Windows release path while wiring Mac signing.
- Do not commit Apple certificates, `.p8` keys, updater private keys, or notarization secrets.
