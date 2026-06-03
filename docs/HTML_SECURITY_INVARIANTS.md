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
- The Tauri app CSP must keep `'unsafe-inline'` in production and dev `script-src`.
- `app.security.dangerousDisableAssetCspModification` must include both `"style-src"` and
  `"script-src"`.
- Do not switch the interactive iframe from `srcdoc` to `blob:` to "fix" CSP. That path has
  already broken packaged interactive HTML.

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

Required guardrails:

- `src/documents/html/interactiveCsp.test.ts` must continue asserting the production/dev
  `script-src` and `dangerousDisableAssetCspModification` requirements.
- Before landing any CSP, sandbox, `srcdoc`/`blob`, or bridge-origin change, run packaged
  WebView2 QA that proves an interactive HTML fixture can intercept a link, navigate a local
  relative page through the parent, and Ctrl+wheel zoom through the bridge.

## Safe HTML

Safe HTML is a different trust mode:

- `HtmlViewer` must keep `sandbox="allow-same-origin"` and must not add `allow-scripts`.
- Markup is DOMPurify-sanitized, scripts/forms/iframes/embeds are stripped, and a strict
  no-network CSP meta tag is injected into the preview document.
- Because the iframe is same-origin and scriptless, the parent may read/operate on the iframe
  DOM for find, brokered link handling, and Ctrl/Cmd+wheel zoom. That does not make the page
  script-capable.

If a future audit flags the interactive `script-src` exception as too loose, the correct issue
is "design an alternate interactive HTML runtime and prove it," not "delete the exception."
