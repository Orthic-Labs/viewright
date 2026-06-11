---
title: ViewRight - Current Architecture And As-Built
status: current local architecture reference
updated: 2026-06-12
stack: Tauri 2 · React 19 · TypeScript · Vite 8 · Rust
current_local_tip: dccefc9
---

# ViewRight - Current Architecture And As-Built

This is the Markdown architecture/as-built reference for ViewRight. It covers both:

- **Features:** what the app currently does by format and workflow.
- **Technical architecture:** where those features live, what owns file authority, and what must be tested when moving the app from Windows/WebView2 to macOS/WKWebView.

The HTML diagram at `docs/viewright-architecture.html` is a visual companion. This Markdown file is the better cold-start document when planning Mac bring-up or a deep runtime dogfood pass.

Current local tip when this was updated:

```text
dccefc9 fix(viewright): make macOS menu bar actually compile (SubmenuBuilder API)
```

The local working tree had unrelated dirty/untracked site/font files when this doc was updated; check `git status --short` before editing or tagging.

---

## Product Shape

ViewRight is a local-first desktop document workspace for reading and editing common document formats without sending content off-device.

Supported formats:

| Format | Current role | Editable | Core surface |
|---|---:|---:|---|
| `txt` | Notepad replacement | Yes | CodeMirror 6 source editor |
| `md`, `mdx`, `markdown` | Premium markdown reader/editor | Yes | Preview/source toggle, semantic markdown engine |
| `html`, `htm` | Local HTML reader/editor/dev preview | Yes | Interactive preview, Safe preview, source drawer |
| loopback URL | Local web app preview | No | `web` tab, iframe preview, device widths, DevTools |
| `pdf` | PDF reader | No | pdf.js viewer, text layer, find, thumbnails, outline, rotate |
| `docx` | Word document editor | Yes | Vendored Eigenpal editor, ProseMirror bridge, DOCX bytes save |
| images | Image viewer/editor | Yes | Zoom/pan, adjustments/tools, sibling folder paging |

Unsupported binaries are rejected cleanly. Non-UTF-8 text is decoded with an encoding banner and saved back in the detected encoding when possible.

---

## Platform Model

ViewRight should remain **one app on `main`**, not permanent Windows and Mac forks.

Shared product code:

- React shell, sidebar, tabs, command palette, settings, theming.
- Markdown parsing/rendering.
- CodeMirror source editing.
- PDF/DOCX/image/html viewer logic where browser APIs are portable.
- Rust path broker, persistence, document read/write commands where OS APIs are portable.

Platform-specific edges:

- Windows: WebView2 context-menu grafting, WebView2 accelerator handling, CF_HDROP/CF_DIB/CF_UNICODETEXT clipboard paths, NSIS installer hooks, Windows shell icon refresh.
- macOS: app bundle/DMG, signing/notarization, Finder file associations, Cmd-key conventions, NSPasteboard equivalents, WKWebView context-menu/new-window/devtools behavior.

The right long-term shape is shared feature code with thin platform adapters, not divergent branches.

---

## Open And Authority Flow

All real file authority converges in Rust.

Entry points:

- Native Open dialog.
- Drag/drop.
- OS file association / cold launch / second-instance launch.
- Recents and pinned files.
- Open URL for loopback web previews.
- Clipboard open.
- HTML relative links and image-folder sibling paging.

Core backend responsibilities:

- `src-tauri/src/path_broker.rs` owns authorization for paths and stream tokens.
- `src-tauri/src/commands/document_io.rs` reads/writes documents and grants stream tokens for binary formats.
- `src-tauri/src/documents.rs` detects format, decodes text, writes text/bytes, and creates backup-safe writes.
- `src-tauri/src/persistence.rs` owns SQLite recents, pins, and view state.
- `src-tauri/src/watcher.rs` watches authorized files and detects external edits.
- `src/state/bridge.ts` is the frontend IPC boundary.

Important invariant: the renderer should not be able to manufacture arbitrary filesystem access. It receives broker-granted paths/tokens and asks Rust to resolve or authorize anything new.

---

## Tabs, Keep-Alive, And Find Providers

Tabs are managed in `src/app/App.tsx`, `src/app/useDocumentTabs.ts`, `src/app/useDocuments.ts`, and `src/app/useViewState.ts`.

Current behavior:

- Most open tabs stay mounted after activation so switching does not lose scroll or rebuild previews.
- Inactive panes are hidden with `visibility:hidden`, not `display:none`, because WebView2 discards/reloads a `srcdoc` iframe when it comes back from `display:none`.
- DOCX and image tabs still use the active-only mount model because save/menu registration is mount-sensitive.
- The shared Find bar no longer depends on a single mounted active document. `useSearchController` stores providers by path and selects the active tab's provider.

Search provider coverage:

| Surface | Provider | Replace |
|---|---|---:|
| TXT / MD source / HTML source | CodeMirror provider | Yes |
| Markdown preview | rendered DOM provider | No |
| Interactive HTML | iframe postMessage provider | No |
| Safe HTML | same-origin iframe provider | No |
| PDF | pdf.js text-layer provider | No |
| DOCX | ProseMirror decoration provider | Yes |

See `docs/FIND_REPLACE_PLAN.md` for the detailed provider contract.

---

## Markdown

The markdown engine is the product wedge.

Pipeline:

```text
parseMarkdown -> unified/remark AST -> semantic detectors -> confidence gate -> React render tree
```

Built features:

- GFM tables/task lists.
- YAML frontmatter.
- Math via KaTeX.
- Diagrams via Mermaid.
- Code highlighting via Shiki.
- Smart typography.
- Heading anchors with GFM-style slug de-dupe.
- Footnotes and backlinks.
- Floating outline/TOC.
- Source editing via CodeMirror 6.
- Markdown toolbar for common insertions.
- Image paste into source as self-contained data URI markdown.
- Export commands for Markdown to HTML/plain text through the command palette.

Semantic detectors:

- `frontmatter`
- `callout`
- `stepper`
- `comparison`
- `faq`
- `richTable`

Detector rule: high confidence becomes a component, low confidence silently falls back to plain markdown, and explicit `<!-- viewright: KIND -->` hints can force a component.

---

## TXT And Source Editing

TXT is plain CodeMirror source editing. The old rich-text/WYSIWYG TXT experiment was removed.

Current source-editor features:

- CodeMirror 6 for txt/md/mdx/html source.
- Match-case and whole-word search.
- Replace and replace-all in source surfaces.
- Word wrap and spellcheck controls.
- Source font-size controls with deterministic global CSS.
- Draft persistence for unsaved text.
- Image paste into md/html source as data URI embeds.
- Plain TXT closes like Notepad-style local drafts rather than forcing rich-document prompts.

Mac focus:

- Cmd shortcuts must mirror Ctrl shortcuts.
- Native text-field paste should not trigger global "open from clipboard".
- Spellcheck and system text services should be verified in WKWebView.

---

## HTML Documents

Local HTML files are owned by `src/documents/html/*` and have three user-facing surfaces:

1. **Interactive preview**
   - Sandboxed `srcdoc` iframe.
   - `allow-scripts`, never `allow-same-origin`.
   - Browser-parity CSP allows remote CDN scripts/fonts/network so GSAP, Lenis, three.js, and similar pages can run.
   - The security wall is the opaque-origin sandbox, not a locked-down CSP.

2. **Safe preview**
   - DOMPurify/scriptless preview.
   - Local relative links/assets are brokered and folder-contained.
   - Find can read the same-origin iframe DOM.

3. **Source drawer**
   - CodeMirror HTML source editor.
   - Live preview update.
   - Save current page.
   - Local site-session support for linked sub-pages under the entry folder.

HTML navigation and links:

- Normal local HTML link: navigate in-place within the current HTML site session.
- Ctrl/Cmd-click or middle-click local link: open a new ViewRight document tab in the background.
- Right-click native "Open link in new tab" on Windows: routes to the same background-tab behavior.
- Loopback links (`localhost`, `127.0.0.1`, `::1`) open as ViewRight `web` tabs.
- External `http(s)` links open in the system browser.
- Blocked/unresolved relative links show a recovery prompt instead of silently navigating.

HTML dev tooling:

- F12 opens the real Chromium/WebView2 DevTools in release builds on Windows.
- Interactive HTML right-click uses WebView2's native menu, with "View source" grafted onto `about:srcdoc`.
- The in-app Inspect/View source path maps a preview element back to editable source where possible.
- Safe mode keeps the ViewRight custom inspect/source behavior.

Important files:

- `src/documents/html/HtmlDocument.tsx`
- `src/documents/html/useHtmlNavigation.ts`
- `src/documents/html/useHtmlSession.ts`
- `src/documents/html/htmlInteractive.ts`
- `src/documents/html/htmlBridgeScript.ts`
- `src/documents/html/htmlInteractiveProtocol.ts`
- `src/documents/html/HtmlViewer.tsx`
- `src-tauri/src/context_menu.rs`
- `docs/HTML_SECURITY_INVARIANTS.md`

Mac focus:

- Verify WKWebView behavior for `srcdoc` sandboxing, remote CDN scripts, fonts, `fetch`, HMR-like traffic, and inherited CSP.
- Rebuild the context-menu graft or accept a Mac-native equivalent; the current WebView2 code is Windows-only.
- Verify Cmd-click and middle-click background-tab behavior.
- Verify target blank/new-window routing for loopback URLs.
- Verify F12 equivalent or a visible "Open DevTools" path, since WebView2 `open_devtools` is not a portable assumption.
- Verify hiding inactive iframes keeps WKWebView alive; the `visibility:hidden` fix was for WebView2 but should be tested on Mac.

---

## Live URL / Localhost Preview

Loopback URLs open as `web` tabs in `src/documents/web/LivePreviewPane.tsx`.

Built features:

- Accepts normalized loopback `http(s)` URLs only.
- Blocks framing ViewRight's own app origin.
- Sandboxed iframe with scripts, same-origin, forms, and popups for dev-server compatibility.
- Device viewport switcher shared with HTML preview.
- Reload button and global refresh event.
- DevTools button.
- New-window requests from loopback preview are intercepted on Windows so loopback opens as another ViewRight web tab and external URLs open in the system browser.

Mac focus:

- Confirm local dev servers with HMR work inside WKWebView.
- Confirm cookies/storage/fetch behave with the sandbox settings.
- Recreate or replace Windows `NewWindowRequested` routing for WKWebView.

---

## PDF

PDFs are read-only and rendered with pdf.js.

Built features:

- Full-buffer load through a brokered stream URL.
- Virtualized page rendering.
- Positioned text layer.
- Shared Find provider.
- Zoom, fit-width, fit-page, page navigation.
- Password prompt.
- Thumbnails.
- Outline/bookmarks.
- Rotate.
- Last page/zoom/view-state restore.
- Print.
- Native rendering for scanned/image PDFs using pdf.js WASM decoders served at stable `/pdfjs/` paths.

Important files:

- `src/documents/pdf/PdfViewer.tsx`
- `src/documents/pdf/usePdfSearch.ts`
- `vite.config.ts` (`pdfjsWasmAssets`)

Mac focus:

- Confirm `jbig2.wasm`, `openjpeg.wasm`, and `qcms_bg.wasm` are present in the app bundle/DMG and load from `/pdfjs/`.
- Test scanned, JPEG2000, color-managed, password, large, mixed-orientation, outline/bookmarked, and image-heavy PDFs.
- Compare render clarity and text-layer alignment against Preview.app or Acrobat.

---

## DOCX

DOCX editing uses vendored Eigenpal packages tracked under `vendor/docx-editor`.

Built features:

- DOCX opens through brokered binary stream URLs.
- Vendored editor renders and edits Word documents.
- Save writes DOCX bytes back through Rust.
- Save As writes a copy and replaces the active tab.
- File menu is constrained to ViewRight-safe save/print actions.
- Shared Find/Replace provider bridges into the live ProseMirror editor view.

Important cautions:

- Do not delete nested vendor packages or rewrite the vendor layout without checking `package.json` and `pnpm-lock.yaml`.
- Do not add GPL/AGPL DOCX code.
- Real Word-fidelity dogfood is still required for complex documents.

Mac focus:

- Verify bundled vendored packages resolve on a fresh Mac with `pnpm install --frozen-lockfile`.
- Round-trip tables, images, headers/footers, footnotes, comments, tracked changes, fonts, page breaks, and TOCs against Word or LibreOffice on Mac.

---

## Images

Image support covers viewer/editor workflows and folder paging.

Built features:

- Supported extensions: `png`, `jpg`, `jpeg`, `webp`, `gif`, `bmp`, `svg`, `ico`, `avif`.
- Brokered binary stream load.
- Zoom, pan, fit, rotate/flip, crop, adjustments, text objects, export/save flows.
- External edit handoff where supported.
- Folder paging like Windows Photos:
  - `list_sibling_images` requires the current image to be authorized.
  - It reads only same-folder images.
  - It natural-sorts names (`img2` before `img10`).
  - It canonicalizes and rejects symlink escapes.
  - It grants sibling images so paging does not require repeated dialogs.
  - The active tab is replaced in-place, avoiding a tab flood.
  - The next image is decoded before swap to avoid blank/resize flashes.

Mac focus:

- Verify trackpad horizontal swipe and Shift-wheel paging.
- Verify natural sort matches Finder expectations closely enough.
- Verify symlink containment on APFS.
- Verify image formats that rely on browser/WKWebView decoding, especially AVIF/ICO/SVG.

---

## Clipboard

Current clipboard open behavior is Windows-first.

Windows implementation:

- Files: `CF_HDROP` becomes broker-granted paths.
- Bitmap image: `CF_DIB` is wrapped into a temporary `.bmp`, broker-granted, and opened as an image.
- Text: `CF_UNICODETEXT` becomes a new untitled draft.
- Priority order: files, image, text, empty.
- Global Ctrl/Cmd+V opens clipboard content only when focus is not in an editor/text input.
- In md/html source editors, pasted images embed as data URIs instead of opening as tabs.

Important file:

- `src-tauri/src/commands/external.rs`

Mac focus:

- Implement/test NSPasteboard equivalents for copied files, screenshots/images, and plain text.
- Ensure Finder copied files open through the broker.
- Ensure screenshot clipboard images become a supported temp image file.
- Ensure Cmd+V inside CodeMirror remains editor paste, while Cmd+V on empty/viewer surfaces opens clipboard content.

---

## State, Persistence, And Data Loss Guards

Persistence:

- SQLite: recents, pinned files, view state.
- localStorage: settings, open session, drafts, sidebar state, recent URLs.
- Watcher: external edit reload/conflict handling.

Data loss guards:

- Unsaved close prompts for dirty save-backed documents.
- HTML sub-page dirty tracking and close chooser.
- External edit conflict dialog when a dirty file changes on disk.
- Atomic text saves with backup path.
- DOCX/image save registration is active-tab gated.
- Stream tokens are revoked when tabs close.

Mac focus:

- Verify watcher behavior on APFS, iCloud Drive, Downloads, Desktop, and external volumes.
- Verify session restore after app quit/relaunch.
- Verify window-close quit guard with macOS app lifecycle conventions.

---

## Security Invariants

Core invariants:

- File access is brokered in Rust.
- Binary formats use revocable `viewright-stream` tokens.
- External links are allowlisted (`http`, `https`, `mailto`) and otherwise blocked.
- Markdown code, KaTeX, Mermaid, and Safe HTML paths are sanitized or isolated.
- Interactive HTML may execute scripts but lives in an opaque-origin sandbox and cannot reach the app/IPC/filesystem.
- Do not "fix" the app CSP by removing `http:`/`https:` from interactive script/connect sources; that breaks browser-parity HTML previews. See `docs/HTML_SECURITY_INVARIANTS.md`.
- Local HTML relative assets/links must stay folder-confined.
- SQLite inputs are parameterized.

Mac focus:

- Re-audit all platform-specific file/dialog/clipboard entry points after Mac adapters land.
- Verify app sandbox/signing/notarization choices do not accidentally break brokered file access or temp files.

---

## Shortcuts And App Shell

Built shell features:

- Sidebar open list with pins, recents, close, close all, context menu, copy path variants.
- Empty state with Open file, New text, Open URL, From clipboard.
- Command palette.
- Shortcut help overlay.
- Toast + aria-live viewport.
- Skip-to-content link.
- Distraction-free reading mode.
- Middle-click tab close.
- Ctrl/Cmd+Tab, numeric tab switching, reopen closed tab, F3/Shift+F3 find navigation, zoom reset, word-wrap toggle.
- File/Edit/View menu behavior adapts by format.
- Settings panel: Theme, Typography, Editor, Privacy, About.

Mac focus:

- Audit every shortcut for Cmd-first Mac expectations.
- Confirm menu labels, app menu placement, quit behavior, and close-window behavior feel native.
- Confirm native titlebar/frameless-window tradeoffs on macOS.

---

## Appearance

Built features:

- Eight local themes: four dark, four light.
- Auto theme.
- Custom primary and secondary accents.
- Bundled fonts: Source Serif 4, Newsreader, Inter, Geist, JetBrains Mono.
- System font entry.
- Reading and source font size controls.
- Line height and contrast settings.
- AA contrast guard tests for local themes.
- ViewRight icon resources for Windows/macOS/Linux bundles.

Mac focus:

- Verify bundled fonts load from the app bundle.
- Verify light/dark Auto follows macOS appearance.
- Verify retina rendering and window chrome spacing.

---

## Build, CI, And Release Packaging

Local scripts:

```powershell
pnpm install
pnpm dev:tauri
pnpm exec tsc --noEmit
pnpm vitest run
cargo test
cargo clippy -- -D warnings
pnpm build
pnpm build:exe
pnpm build:mac
pnpm build:linux
```

Packaging:

- Windows: NSIS installer via `pnpm build:exe`, Start menu shortcut, file associations.
- macOS: unsigned `.app` and `.dmg` via `pnpm build:mac`.
- Linux: AppImage/deb via `pnpm build:linux`.
- GitHub Actions has on-demand/tag installer builds for Windows, Linux, Apple Silicon macOS, and Intel macOS.
- macOS notarization requires Apple Developer credentials and is not complete yet.

Current last-known full verification from `state.md`:

- `pnpm exec vitest run`: 272/272 across 56 files.
- `cargo test`: 54/54.
- `pnpm exec tsc --noEmit`: clean.
- `pnpm exec vite build`: clean.
- `cargo clippy -- -D warnings`: clean.

Re-run these before cutting a Mac baseline.

---

## Mac Bring-Up Checklist

Use this list when building on the new Mac.

Build and launch:

- `pnpm install --frozen-lockfile`
- `pnpm exec tsc --noEmit`
- `pnpm vitest run`
- `cargo test`
- `pnpm build`
- `pnpm build:mac`
- Launch unsigned app and record Gatekeeper behavior.
- Test DMG install, app launch, quit, relaunch, and uninstall/reinstall.

OS integration:

- Finder Open With / file association for txt, md, html, pdf, docx, and images.
- Drag/drop from Finder.
- Cold launch by double-clicking a file.
- Second-instance/open-file routing into the existing app.
- Reveal in Finder equivalent.
- macOS menu layout, app menu, Quit, Close Window, Hide, Services.

Core formats:

- TXT edit/save/reopen, including UTF-8 and non-UTF-8 files.
- Markdown preview/source, images, anchors, tables, code, math, Mermaid, source toolbar, export.
- HTML interactive/safe/source drawer, remote CDN scripts, relative assets, local sub-page edit/save, source mapping.
- Loopback URL preview with a local dev server and HMR.
- PDF normal, scanned, large, mixed orientation, password, outline, image-heavy.
- DOCX real documents round-tripped against Word/LibreOffice.
- Image viewer/editor plus sibling paging.

Platform-sensitive features:

- Cmd-click and middle-click links open background tabs.
- Right-click/context menus in HTML and web previews.
- DevTools access for disk HTML and loopback preview.
- Clipboard files, screenshots/images, and text through NSPasteboard.
- Cmd+V separation between editor paste and global open-from-clipboard.
- Watcher/conflict behavior on APFS and iCloud-synced folders.
- Visibility-hidden keep-alive behavior for inactive iframes.
- WebKit support for CSS Custom Highlight API or fallback behavior in find providers.
- Local PDF decoder WASM loading from the packaged app.

Release readiness:

- Configure Apple Developer signing/notarization secrets.
- Build Apple Silicon and Intel artifacts.
- Verify app icon, bundle metadata, file associations, and first-launch trust prompts.
- Run the dogfood matrix in `docs/QA_MATRIX.md` on the installed app, not only dev mode.

---

## Known Gaps

- Runtime dogfooding remains the main release blocker, especially PDF edge cases, DOCX round-trip fidelity, and Mac-native behavior.
- Regex search and filesystem/repository-wide search are not built. Cross-document search is available across mounted/warm open tabs.
- Live web / loopback find is intentionally not provided because the app has no DOM authority over external origins.
- PDF annotation, OCR, BYOK AI, MCP server, and native Markdown-to-DOCX export are future work.
- Brand/trademark clearance is still required before public release.
