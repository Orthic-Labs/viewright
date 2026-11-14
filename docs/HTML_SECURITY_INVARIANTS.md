# HTML Security Invariants

These are product/runtime invariants, not audit suggestions. Do not change them as a
"CSP hardening" cleanup without first replacing the runtime design and proving it in
a packaged WebView2 build.

## Interactive HTML

Interactive HTML uses an opaque-origin `srcdoc` iframe:

- `HtmlDocument` must keep `sandbox="allow-scripts"` and must not add `allow-same-origin`.
- The parent cannot read the iframe DOM; all app integration is through the session-scoped
  postMessage protocol.
- Child-to-parent bridge messages must use `postMessage(..., "*")`. The iframe has an opaque
  origin, so a pinned app origin can silently break the bridge. The parent-side guard is
  `event.source` plus the per-preview `sessionId`.
- Interactive inline-edit entry stamps structural source identity before authored scripts run.
  Bridge entry requires `event.isTrusted`; parent treats path/fingerprint/geometry/style as untrusted,
  reparses current canonical source, + requires exact range/checksum agreement before opening its
  app-owned editor. No iframe message mutates source, history, disk, or preview. Done revalidates
  current source again. Runtime-created, script-moved, forged, stale, or ambiguous targets refuse
  inline editing.
- The Tauri app CSP must keep `'unsafe-inline'` in production and dev `script-src`.
- **The Tauri app CSP `script-src` AND `connect-src` must allow `http:` and `https:` (browser
  parity — INTENTIONAL, 2026-06-06).** A sandboxed `srcdoc` iframe INHERITS the embedder (app)
  CSP and intersects it with its own injected meta CSP. With the app `script-src` at
  `'self' 'unsafe-inline'` only, remote CDN libraries (GSAP / ScrollTrigger / Lenis / three.js)
  are silently blocked in PACKAGED builds even though the interactive meta CSP allows them — the
  visible regression is CDN-driven pages rendering static (no scroll animation). The interactive
  meta CSP (`htmlInteractive.ts`) and the app CSP must BOTH allow `http:`/`https:` for
  `script-src`/`connect-src`. This matches a browser's posture; the security wall is the
  opaque-origin sandbox (above), NOT a locked-down `script-src`. Do not re-lock it as "hardening."
- `app.security.dangerousDisableAssetCspModification` must include both `"style-src"` and
  `"script-src"`.
- Do not switch the interactive iframe from `srcdoc` to `blob:` to "fix" CSP. That path has
  already broken packaged interactive HTML.
- **Native context menu (Windows, 2026-06-06):** the interactive `srcdoc` preview does NOT
  preventDefault right-click — it lets WebView2's native menu show (engine "Inspect element"
  correctly targets the opaque-origin iframe) and grafts a "View source" item via
  `ContextMenuRequested` (`src-tauri/src/context_menu.rs`), scoped to `about:srcdoc` (and the
  empty "More tools" submenu is dropped for `about:srcdoc` + loopback URL previews). Safe HTML
  keeps VR's custom menu (it preventDefaults). Do not re-suppress the native menu.

This is intentionally different from a generic web CSP posture. In packaged WebView2, a
sandboxed `srcdoc` iframe inherits the embedder CSP. If Tauri injects a nonce/hash into
`script-src`, CSP3 causes `'unsafe-inline'` to be ignored, and the interactive bridge remains
in the DOM but does not execute. The visible regression is: buttons/links stop being brokered,
`window.open` is not patched, Ctrl+wheel zoom does not post to the parent, and links can fall
through to native `about:blank` navigation.

Regression history:

- `432bcb7 fix: resolve audit drift and security findings` removed the `script-src` exception
  and `'unsafe-inline'`; packaged interactive HTML regressed.
- `386b9b9 fix: mermaid clip, KaTeX/footnote/anchor rendering, harden interactive HTML`
  pinned child-to-parent postMessage target origin; opaque-origin iframes require `"*"`.
- `e6fbbe4 fix: release-build CSP blocked CDN scripts in srcdoc preview` — the app CSP
  `script-src`/`connect-src` were `'self' 'unsafe-inline'` only; the inherited CSP silently
  blocked CDN libs in packaged builds (animations went static). Fixed by allowing `http:`/`https:`.

Required guardrails:

- `src/documents/html/tauriCsp.test.ts` must continue asserting the production/dev `script-src`
  keeps `'unsafe-inline'` AND that `script-src`/`connect-src` allow `http:`/`https:`, plus the
  `dangerousDisableAssetCspModification` requirement.
- `src/documents/html/htmlInteractive.test.ts` asserts the interactive meta CSP allows remote
  scripts/network, keeps remote CDN `<script src>` tags, + requires mapped edit payloads.
- `src/documents/html/HtmlDocument.test.tsx` asserts the opaque-origin sandbox invariant
  (`allow-scripts`, never `allow-same-origin`) — the actual security wall.
- Before landing any CSP, sandbox, `srcdoc`/`blob`, or bridge-origin change, run packaged
  WebView2 QA that proves an interactive HTML fixture can intercept a link, navigate a local
  relative page through the parent, and Ctrl+wheel zoom through the bridge.

## Safe HTML

Safe HTML is a different trust mode:

- `HtmlViewer` must keep `sandbox="allow-same-origin"` and must not add `allow-scripts`.
- Markup is DOMPurify-sanitized, scripts/forms/iframes/embeds are stripped, and a strict
  no-network CSP meta tag is injected into the preview document.
- Safe `srcdoc` CSP must declare `script-src 'none'` explicitly. WebKit bug 218086 otherwise logs
  each parent-owned event listener as blocked even though `default-src 'none'` already blocks scripts.
- Strip speculative resource hints from Safe output; local assets are resolved before commit, so
  preload/prefetch only creates CSP, grant-token, and unused-resource console noise.
- DevTools shortcuts originate inside HTML preview frames. ViewRight's parent document consumes every
  inspect accelerator without opening its whole-app inspector, and parent-document context menus never
  expose native Inspect Element.
- Because the iframe is same-origin and scriptless, the parent may read/operate on the iframe
  DOM for find, brokered link handling, and Ctrl/Cmd+wheel zoom. That does not make the page
  script-capable.

If a future audit flags the interactive `script-src` exception as too loose, the correct issue
is "design an alternate interactive HTML runtime and prove it," not "delete the exception."

## Live URL preview (LivePreviewPane)

The URL preview (`web` tabs, Open URL) is a separate surface from disk HTML. It frames any http or https address, including localhost dev servers (`normalizeLivePreviewUrl` in `src/documents/web/webUrl.ts`):

- The iframe `src` is a CROSS-ORIGIN web address (a loopback dev server or any other http or https host), sandbox
  `allow-scripts allow-same-origin allow-forms allow-popups`. `allow-same-origin` is safe here
  precisely because the framed content is a *different* origin (it can't reach `frameElement` to
  strip its own sandbox); it's required so the dev server keeps cookies/storage/fetch + HMR.
- Containment is the scheme check (`normalizeLivePreviewUrl` accepts http and https only; it no longer restricts the host to localhost, 127.0.0.1 or ::1) plus the self-origin block (`isViewRightAppOrigin`), not the sandbox flags. A framed remote page is a network request to that host.
- `allow-popups` is present so `target="_blank"` links raise a new-window request;
  `context_menu::install` (the shell's `windows::route_new_windows_with`) intercepts http(s) ones (`SetHandled`) and reopens them
  as a VR web tab (`viewright:open-url` → `openLiveUrl`) instead of a detached WebView2 window.
