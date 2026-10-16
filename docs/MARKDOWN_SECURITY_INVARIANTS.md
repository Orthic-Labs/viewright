# Markdown Security Invariants

Runtime invariants for Markdown/MDX rendering, as enforced by code today. The tests below were
written in an edit-only lane and have not been run; the owner-chat run must confirm them.

## Safe HTML (raw HTML inside Markdown)

Owner: `src/documents/markdown/security/sanitizeMarkdownHtml.ts`; consumer
`src/documents/markdown/safeHtml/MarkdownSafeHtml.tsx`. Setting `markdownSafeHtml` defaults to
false; when off, raw HTML renders nothing.

| ID | Invariant | Test (`security/sanitizeMarkdownHtml.test.ts`) |
| --- | --- | --- |
| SEC-001a | script, iframe, object, embed, form controls, media, svg, math, meta, link, base, template are removed | strips script, iframe, form and svg elements |
| SEC-001b | `on*` attributes, `style`, `srcdoc`, `srcset`, `action`, `formaction` and all `data-*` attributes are removed | strips event handlers and inline style |
| SEC-001c | `href` allows only http, https, mailto, tel, hash or plain relative paths; javascript:, vbscript:, data:, file:, `//` and control-char-smuggled schemes are dropped | strips javascript:, vbscript:, data: and smuggled hrefs; isSafeUri classifies schemes |
| SEC-001d | Only allowlisted tags survive (structural/typographic, tables, details, images); links get `rel="noopener noreferrer"` and no `target` | keeps allowed markup and safe links |
| SEC-001e | Images: only plain relative local paths survive, converted to `data-vr-local-src` and loaded through `readRelativeAsset`; remote, absolute, data: and forged `data-vr-local-src` images are removed | brokers local images and removes remote or forged ones |
| SEC-001f | Sanitized output is display-only; raw Markdown source is never rewritten | structural (component renders from `raw`, never writes back); no test |

The sanitizer uses a private DOMPurify instance, so its hooks cannot leak into other DOMPurify
users.

## Other injected HTML (outside this module, unchanged)

- `CodeBlock.tsx`: Shiki output passed through default `DOMPurify.sanitize`.
- `Math.tsx`: KaTeX output passed through `DOMPurify.sanitize`.
- `MermaidBlock.tsx`: SVG and label HTML sanitized with its own stricter profile.

These have no dedicated tests in this lane.

## Not enforced / not claimed

- No CSP statement beyond the Tauri app CSP (see `HTML_SECURITY_INVARIANTS.md`).
- Safe HTML anchor click routing (Packet 11 section 21.8) is not verified here.
- Sanitizer-removal count and Copy sanitized HTML (section 21.9) are not implemented.
