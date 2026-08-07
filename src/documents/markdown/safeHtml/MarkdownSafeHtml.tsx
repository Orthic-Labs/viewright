import DOMPurify from "dompurify";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { readRelativeAsset } from "../../../state/tauriBridge";
import { MarkdownRenderTrackerContext } from "../export/MarkdownRenderTracker";

export const MarkdownSafeHtmlContext = createContext({
  enabled: false,
  documentPath: undefined as string | undefined,
});

const ALLOWED_TAGS = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "code",
  "del",
  "details",
  "div",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "kbd",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];
const FORBID_TAGS = [
  "script",
  "style",
  "form",
  "input",
  "button",
  "select",
  "option",
  "textarea",
  "iframe",
  "object",
  "embed",
  "applet",
  "audio",
  "video",
  "source",
  "track",
  "svg",
  "math",
  "meta",
  "link",
  "base",
];
const FORBID_ATTR = ["style", "srcdoc", "action", "formaction"];

function isLocalImagePath(value: string): boolean {
  const url = value.trim();
  return (
    Boolean(url) &&
    !url.startsWith("/") &&
    !url.startsWith("//") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(url) &&
    !url.includes("\\")
  );
}

function sanitize(raw: string): string {
  DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
    const name = data.attrName.toLowerCase();
    const value = data.attrValue.trim();
    if (name.startsWith("on") || FORBID_ATTR.includes(name)) data.keepAttr = false;
    if (
      (name === "href" || name === "src") &&
      (/^(?:javascript|vbscript):/i.test(value) || value.startsWith("//"))
    ) {
      data.keepAttr = false;
    }
    if (node.nodeName.toLowerCase() === "img" && name === "src") {
      if (!isLocalImagePath(value)) data.keepAttr = false;
      else {
        node.setAttribute("data-vr-local-src", value);
        data.keepAttr = false;
      }
    }
  });
  try {
    const clean = DOMPurify.sanitize(raw, {
      ALLOWED_TAGS,
      FORBID_TAGS,
      FORBID_ATTR,
      ALLOW_DATA_ATTR: true,
    });
    const template = document.createElement("template");
    template.innerHTML = clean;
    // An image without a brokered local path must not survive as an empty
    // placeholder; remote, absolute & protocol-relative sources are blocked.
    template.content
      .querySelectorAll("img:not([data-vr-local-src])")
      .forEach((image) => image.remove());
    return template.innerHTML;
  } finally {
    DOMPurify.removeAllHooks();
  }
}

export function MarkdownSafeHtml({ raw }: { raw: string }): ReactNode {
  const { enabled, documentPath } = useContext(MarkdownSafeHtmlContext);
  const tracker = useContext(MarkdownRenderTrackerContext);
  const rootRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => (enabled ? sanitize(raw) : ""), [enabled, raw]);

  useEffect(() => {
    if (!enabled || !html || !documentPath || !rootRef.current) return;
    let cancelled = false;
    const finishes: Array<() => void> = [];
    const images = Array.from(
      rootRef.current.querySelectorAll<HTMLImageElement>("img[data-vr-local-src]"),
    );
    for (const image of images) {
      const path = image.dataset.vrLocalSrc;
      if (!path) continue;
      const finish = tracker?.begin(`Safe HTML image: ${path}`);
      if (finish) finishes.push(finish);
      void readRelativeAsset(documentPath, path)
        .then((asset) => {
          if (!cancelled && asset) image.src = `data:${asset.mime};base64,${asset.base64}`;
        })
        .catch((error) => tracker?.fail(`Safe HTML image: ${path}`, error))
        .finally(() => finish?.());
    }
    return () => {
      cancelled = true;
      finishes.forEach((finish) => finish());
    };
  }, [documentPath, enabled, html, tracker]);

  if (!enabled || !html) return null;
  // Sanitized by the fixed allowlist above; raw Markdown source is never modified.
  // biome-ignore lint/security/noDangerouslySetInnerHtml: DOMPurify fixed allowlist.
  return <div ref={rootRef} data-vr-safe-html dangerouslySetInnerHTML={{ __html: html }} />;
}
