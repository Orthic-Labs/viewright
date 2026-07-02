import { readRelativeAsset } from "../../state/tauriBridge";

// Cap how many sibling assets one preview will inline, so a pathological page can't fan out into
// thousands of backend reads.
const MAX_INLINE = 250;

/** The app's current color scheme (from <html data-theme>), so an iframe's empty document canvas
 *  matches the app instead of defaulting to white on mount. */
export function appColorScheme(): "dark" | "light" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** Boot document for a freshly-mounted preview iframe: a blank page painted the app's `--ink` so the
 *  iframe's default-white compositor surface doesn't flash before the real srcDoc commits. SSR-safe.
 *  Shared by the interactive (HtmlDocument) and Safe (HtmlViewer) preview panes. */
export function previewBootHtml(): string {
  const ink =
    typeof window === "undefined" ? "#f7f4ee" : getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#f7f4ee";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;min-height:100vh;background:${ink}"></body></html>`;
}

/** A URL we can resolve to a local sibling file: relative, with no scheme (http:/data:/mailto:…),
 *  not protocol-relative (`//`), root-absolute (`/`), a fragment (`#`) or a bare query (`?`). */
export function isLocalRelative(url: string | null | undefined): boolean {
  if (!url) return false;
  const u = url.trim();
  if (!u) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return false; // has a scheme
  if (u.startsWith("//") || u.startsWith("/") || u.startsWith("#") || u.startsWith("?")) return false;
  return true;
}

/** Directory portion of a relative path: "assets/site.css" → "assets"; "site.css" → "". */
export function dirOf(rel: string): string {
  const clean = rel.split(/[?#]/)[0];
  const i = clean.lastIndexOf("/");
  return i === -1 ? "" : clean.slice(0, i);
}

/** Join a base dir with a relative ref (the Rust side canonicalizes + containment-checks). */
export function joinRel(dir: string, rel: string): string {
  const r = rel.split(/[?#]/)[0]; // drop any ?query / #frag before hitting the filesystem
  return dir ? `${dir}/${r}` : r;
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

interface Budget {
  n: number;
}

function escapeSvgText(text: string): string {
  return text.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return c;
    }
  });
}

function brokenImageDataUri(src: string, alt: string | null): string {
  const label = (alt || src.split(/[\\/]/).pop() || "missing image").slice(0, 48);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="96" viewBox="0 0 320 96" role="img" aria-label="Missing image">
  <rect width="319" height="95" x=".5" y=".5" fill="#f8f8f8" stroke="#cfcfcf"/>
  <path d="M22 58l20-22 16 17 11-12 31 33H22z" fill="#d7d7d7"/>
  <circle cx="72" cy="31" r="8" fill="#d7d7d7"/>
  <text x="116" y="42" fill="#555" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="15" font-weight="700">Image not found</text>
  <text x="116" y="64" fill="#777" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12">${escapeSvgText(label)}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Rewrite `url(...)` references inside a CSS string to inlined `data:` URIs. `baseDir` is the CSS
// file's own directory (so its relative urls resolve correctly against the document folder).
async function inlineCssUrls(css: string, baseDir: string, docPath: string, budget: Budget, rootPath?: string): Promise<string> {
  const urlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  const seen = new Map<string, string>(); // raw ref → data URI (dedupe repeated refs)
  for (const m of [...css.matchAll(urlRe)]) {
    if (budget.n >= MAX_INLINE) break;
    const raw = m[2].trim();
    if (seen.has(raw) || !isLocalRelative(raw)) continue;
    budget.n += 1;
    const asset = await readRelativeAsset(docPath, joinRel(baseDir, raw), rootPath);
    if (asset) seen.set(raw, `data:${asset.mime};base64,${asset.base64}`);
  }
  if (seen.size === 0) return css;
  return css.replace(urlRe, (whole, _q, ref) => {
    const data = seen.get(String(ref).trim());
    return data ? `url("${data}")` : whole;
  });
}

/**
 * Make an opened HTML document mostly self-contained for the sandboxed preview: inline local
 * `<img src>` and `url()` assets as `data:` URIs and fold external local stylesheets into `<style>`
 * (resolving their own `url()`s). Remote images/styles/fonts/scripts and network are left alone and
 * allowed by the interactive preview CSP (browser parity); Rust still refuses local reads outside the
 * granted root, and the opaque-origin sandbox keeps remote code from reaching the app or OS.
 *
 * Returns the raw HTML unchanged when there is no docPath (browser/dev) or nothing to inline.
 */
export async function buildPreviewHtml(rawHtml: string, docPath?: string, rootPath?: string): Promise<string> {
  if (!docPath || typeof DOMParser === "undefined") return rawHtml;
  const budget: Budget = { n: 0 };
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");

  for (const img of Array.from(doc.querySelectorAll("img[src]"))) {
    if (budget.n >= MAX_INLINE) break;
    const src = img.getAttribute("src");
    if (!src || !isLocalRelative(src)) continue;
    budget.n += 1;
    const asset = await readRelativeAsset(docPath, src, rootPath);
    if (asset) img.setAttribute("src", `data:${asset.mime};base64,${asset.base64}`);
    else {
      img.setAttribute("src", brokenImageDataUri(src, img.getAttribute("alt")));
      img.setAttribute("data-vr-missing-src", src);
    }
  }

  for (const media of Array.from(doc.querySelectorAll("audio[src], video[src], source[src]"))) {
    if (budget.n >= MAX_INLINE) break;
    const src = media.getAttribute("src");
    if (!src || !isLocalRelative(src)) continue;
    budget.n += 1;
    const asset = await readRelativeAsset(docPath, joinRel("", src), rootPath);
    if (asset) media.setAttribute("src", `data:${asset.mime};base64,${asset.base64}`);
  }

  for (const link of Array.from(doc.querySelectorAll('link[rel~="stylesheet"][href]'))) {
    if (budget.n >= MAX_INLINE) break;
    const href = link.getAttribute("href");
    if (!href) continue;
    if (!isLocalRelative(href)) {
      continue;
    }
    budget.n += 1;
    const asset = await readRelativeAsset(docPath, href, rootPath);
    if (!asset) {
      link.remove();
      continue;
    }
    let css = decodeBase64Utf8(asset.base64);
    css = await inlineCssUrls(css, dirOf(href), docPath, budget, rootPath);
    const style = doc.createElement("style");
    style.setAttribute("data-vr-inlined", "");
    style.textContent = css;
    link.replaceWith(style);
  }

  // Resolve url()s inside the page's own inline <style> blocks too (skip the ones we just created).
  for (const st of Array.from(doc.querySelectorAll("style"))) {
    if (st.hasAttribute("data-vr-inlined") || !st.textContent) continue;
    st.textContent = await inlineCssUrls(st.textContent, "", docPath, budget, rootPath);
  }

  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

