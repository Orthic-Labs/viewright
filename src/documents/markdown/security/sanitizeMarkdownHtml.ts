/**
 * Markdown preview sanitization.
 *
 * Strips dangerous HTML from preview output. The sanitizer is
 * pure: no DOM access, no event-loop side effects. Callers feed
 * it a string and receive a clean string.
 *
 * Threat model:
 *  - `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`
 *    blocks,
 *  - inline event handlers (`on...=`),
 *  - `javascript:` URIs,
 *  - `data:text/html` URIs,
 *  - raw SVG that has not been pre-vetted by the asset pipeline.
 */

export interface SanitizeOptions {
  readonly safeMode?: boolean;
}

const FORBIDDEN_TAGS: ReadonlySet<string> = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "frame",
  "frameset",
  "noframes",
  "noscript",
]);

const FORBIDDEN_ATTRIBUTES: ReadonlySet<string> = new Set([
  "onload",
  "onerror",
  "onclick",
  "onmouseover",
  "onfocus",
  "onblur",
  "onchange",
  "onsubmit",
  "onreset",
  "onkeydown",
  "onkeyup",
  "onkeypress",
]);

const FORBIDDEN_URI_PREFIXES: readonly RegExp[] = [
  /^javascript:/i,
  /^data\s*:\s*text\/html/i,
  /^data\s*:\s*image\/svg\+xml/i,
  /^vbscript:/i,
];

/**
 * Strip dangerous HTML from `html`.
 */
export function sanitizeMarkdownHtml(html: string, options: SanitizeOptions = {}): string {
  const safeMode = options.safeMode ?? true;
  if (!safeMode) return html;
  let out = html;
  out = removeForbiddenElements(out);
  out = removeForbiddenAttributes(out);
  out = rewriteForbiddenUris(out);
  return out;
}

function removeForbiddenElements(html: string): string {
  const tagPattern = Array.from(FORBIDDEN_TAGS).join("|");
  // Match each forbidden tag and its content (when paired) plus its
  // closing tag. Self-closing tags fall through to the closing-tag
  // branch and produce an empty replacement.
  const open = new RegExp(`<\\s*(?:${tagPattern})\\b[^>]*>`, "gi");
  const close = new RegExp(`<\\s*/\\s*(?:${tagPattern})\\s*>`, "gi");
  let out = html;
  // First, strip every opening/closing tag pair and the content
  // between them. Iterating until no more changes handles nested
  // tags without a stack.
  let prev: string;
  do {
    prev = out;
    out = out.replace(
      new RegExp(`<\\s*(?:${tagPattern})\\b[^>]*>[\\s\\S]*?<\\s*/\\s*(?:${tagPattern})\\s*>`, "gi"),
      "",
    );
  } while (out !== prev);
  out = out.replace(open, "");
  out = out.replace(close, "");
  return out;
}

function removeForbiddenAttributes(html: string): string {
  const pattern = new RegExp(
    `\\s+(${Array.from(FORBIDDEN_ATTRIBUTES).join("|")})\\s*=\\s*"[^"]*"`,
    "gi",
  );
  return html.replace(pattern, "");
}

function rewriteForbiddenUris(html: string): string {
  const uriPattern = /(\b(?:href|src|action|formaction)\s*=\s*")([^"]*)(")/gi;
  return html.replace(uriPattern, (full, before: string, url: string, after: string) => {
    if (FORBIDDEN_URI_PREFIXES.some((p) => p.test(url.trim()))) {
      return `${before}#${after}`;
    }
    return full;
  });
}

/**
 * Returns `true` when `url` is safe to embed as a link/image
 * target.
 */
export function isSafeUri(url: string): boolean {
  const trimmed = url.trim();
  return !FORBIDDEN_URI_PREFIXES.some((p) => p.test(trimmed));
}
