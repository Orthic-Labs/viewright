# Markdown Security Invariants

Runtime invariants for Markdown/MDX rendering, as stated for the code in `rightkit/packages/markdown-editor/`. Unit tests were removed on 2026-11-03 (`docs/contracts/README.md:2`); no test enforces these rules now. Checks are the installed-build journeys in `docs/qa/journeys/`. Rules for Markdown and MDX are in `docs/contracts/markdown-and-mdx.md`.

## Safe HTML (raw HTML inside Markdown)

Owner: `rightkit/packages/markdown-editor/src/documents/markdown/security/sanitizeMarkdownHtml.ts`; consumer `rightkit/packages/markdown-editor/src/documents/markdown/safeHtml/MarkdownSafeHtml.tsx`. Setting `markdownSafeHtml` defaults to false; when off, raw HTML renders nothing.

| ID | Invariant | Enforced by |
| --- | --- | --- |
| SEC-001a | script, iframe, object, embed, form controls, media, svg, math, meta, link, base, template are removed | sanitizer element allow-list |
| SEC-001b | `on*` attributes, `style`, `srcdoc`, `srcset`, `action`, `formaction` and all `data-*` attributes are removed | sanitizer attribute rules |
| SEC-001c | `href` allows only http, https, mailto, tel, hash or plain relative paths; javascript:, vbscript:, data:, file:, `//` and control-char-smuggled schemes are dropped | `isSafeUri` |
| SEC-001d | Only allowlisted tags survive (structural/typographic, tables, details, images); links get `rel="noopener noreferrer"` and no `target` | sanitizer tag allow-list |
| SEC-001e | Images: only plain relative local paths survive, converted to `data-vr-local-src` and loaded through `readRelativeAsset`; remote, absolute, data: and forged `data-vr-local-src` images are removed | sanitizer image hook |
| SEC-001f | Sanitized output is display-only; raw Markdown source is never rewritten | component renders from `raw` and never writes back |

The sanitizer uses a private DOMPurify instance, so its hooks cannot leak into other DOMPurify users.

## Other injected HTML

- `rightkit/packages/markdown-editor/src/documents/markdown/CodeBlock.tsx`: Shiki output passed through default `DOMPurify.sanitize`.
- `rightkit/packages/markdown-editor/src/documents/markdown/Math.tsx`: KaTeX output passed through `DOMPurify.sanitize`.
- `rightkit/packages/markdown-editor/src/documents/markdown/MermaidBlock.tsx`: SVG and label HTML sanitized with its own stricter profile.

## Not enforced / not claimed

- No CSP statement beyond the Tauri app CSP (see `docs/contracts/html-and-web-preview.md`).
- Safe HTML anchor click routing is not verified.
- Sanitizer-removal count and Copy sanitized HTML are not implemented.
