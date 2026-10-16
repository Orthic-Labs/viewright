import createDOMPurify from "dompurify";

/** Marker attribute carrying a brokered local image path; only this module may set it. */
export const LOCAL_IMAGE_ATTR = "data-vr-local-src";

export const ALLOWED_TAGS = [
  "a", "abbr", "b", "blockquote", "br", "code", "del", "details", "div", "em", "figcaption",
  "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "kbd", "li", "mark", "ol", "p",
  "pre", "s", "small", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "th",
  "thead", "tr", "u", "ul",
];
export const FORBID_TAGS = [
  "script", "style", "form", "input", "button", "select", "option", "textarea", "iframe",
  "object", "embed", "applet", "audio", "video", "source", "track", "svg", "math", "meta",
  "link", "base", "template", "frame", "frameset", "noscript",
];
export const FORBID_ATTR = ["style", "srcdoc", "action", "formaction", "xlink:href", "srcset"];
const ALLOWED_ATTR = [
  "href", "src", "alt", "title", "width", "height", "colspan", "rowspan", "align", "open",
  "class", "id", "lang", "dir", "name", "rel", "target", "start", "type", "scope",
];

/** Navigable link targets: web, mail, phone, hash, or a plain relative path. */
export function isSafeUri(value: string): boolean {
  // Strip control chars/whitespace browsers ignore inside schemes ("java\tscript:").
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional scheme-smuggling strip.
  const url = value.replace(/[\u0000- \u007f-\u009f]/g, "");
  if (!url) return false;
  if (url.startsWith("//")) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  if (!scheme) return !url.includes("\\");
  return ["http", "https", "mailto", "tel"].includes(scheme[1].toLowerCase());
}

/** Plain relative file path, brokered later through readRelativeAsset. */
export function isLocalImagePath(value: string): boolean {
  const url = value.trim();
  return (
    Boolean(url) &&
    !url.startsWith("/") &&
    !url.startsWith("//") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(url) &&
    // biome-ignore lint/suspicious/noControlCharactersInRegex: reject smuggled control chars.
    !/[\u0000-\u001f\u007f\\]/.test(url)
  );
}

let purifier: ReturnType<typeof createDOMPurify> | null = null;

function getPurifier() {
  if (purifier) return purifier;
  const instance = createDOMPurify(window);
  instance.addHook("uponSanitizeAttribute", (node, data) => {
    const name = data.attrName.toLowerCase();
    const value = data.attrValue;
    if (name.startsWith("on") || FORBID_ATTR.includes(name) || name.startsWith("data-")) {
      data.keepAttr = false;
      return;
    }
    if (name === "href" && !isSafeUri(value)) data.keepAttr = false;
    if (name === "src") {
      // Only <img> may carry src, and only a local relative path survives this pass.
      if (node.nodeName.toLowerCase() !== "img" || !isLocalImagePath(value)) data.keepAttr = false;
    }
  });
  instance.addHook("afterSanitizeAttributes", (node) => {
    if (node.nodeName.toLowerCase() === "a") {
      node.setAttribute("rel", "noopener noreferrer");
      node.removeAttribute("target");
    }
  });
  purifier = instance;
  return instance;
}

/**
 * Sanitize author HTML embedded in Markdown for the Safe HTML preview. Output never
 * replaces source. Local images keep their path in `data-vr-local-src` (no `src`);
 * every other image is removed.
 */
export function sanitizeMarkdownHtml(raw: string): string {
  const clean = getPurifier().sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  const template = document.createElement("template");
  template.innerHTML = clean;
  for (const image of Array.from(template.content.querySelectorAll("img"))) {
    const src = image.getAttribute("src");
    if (src && isLocalImagePath(src)) {
      image.setAttribute(LOCAL_IMAGE_ATTR, src.trim());
      image.removeAttribute("src");
    } else {
      image.remove();
    }
  }
  return template.innerHTML;
}
