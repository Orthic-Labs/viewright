import { buildHtmlShellInfo, parseHtmlTree } from "./sourceMap";

// ── Allowlist for H1 fully eligible body ────────────────────────────────────

export const ALLOWED_BODY_TAGS = new Set([
  "article",
  "section",
  "div", // simple div only — see isSimpleDiv check
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "br",
  "hr",
  "strong",
  "em",
  "b",
  "i",
  "s",
  "u",
  "code",
  "pre",
  "a",
  "img",
  "ul",
  "ol",
  "li",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
]);

const HEAD_SHELL_TAGS = new Set(["title", "meta", "link", "style", "script", "base", "noscript"]);

// Body tags that are always source-only in H1 (never Visual)
const BODY_FORBIDDEN_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "svg",
  "canvas",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "label",
  "fieldset",
  "legend",
  "datalist",
  "output",
  "option",
  "optgroup",
  "template",
  "object",
  "embed",
  "video",
  "audio",
  "source",
  "track",
  "map",
  "area",
  "math",
  "picture",
]);

// Unknown: any tag not in known HTML vocabulary. We treat known as union of allowed + forbidden + shell.
// For H1 we conservatively consider only the tags we explicitly know; everything else is unknown -> ineligible.
const KNOWN_HTML_TAGS = new Set([
  ...ALLOWED_BODY_TAGS,
  ...HEAD_SHELL_TAGS,
  ...BODY_FORBIDDEN_TAGS,
  "html",
  "head",
  "body",
  // also common but not allowed in H1 body -> will be treated as forbidden/unknown and thus source-only
  "main",
  "nav",
  "header",
  "footer",
  "aside",
  "figure",
  "figcaption",
  "details",
  "summary",
  "dialog",
]);

function isCustomElement(tag: string): boolean {
  return tag.includes("-");
}

function isUnknownTag(tag: string): boolean {
  return !KNOWN_HTML_TAGS.has(tag);
}

function isSimpleDiv(node: any): boolean {
  // Simple div = supported flow descendants only, no disallowed/custom/unknown, no form/template/embed descendants,
  // and its own source range is non-overlapping / patchable (parse5 gives us that implicitly).
  // We recursively check children; any forbidden descendant makes div complex.
  const children: any[] = node.childNodes ?? [];
  for (const child of children) {
    if (!child.tagName) continue; // text/comment fine
    const t = String(child.tagName).toLowerCase();
    if (!ALLOWED_BODY_TAGS.has(t)) return false;
    if (t === "div" && !isSimpleDiv(child)) return false;
    // Also check deeper: any descendant that is forbidden/custom/unknown or nested complex div
    if (isVisualForbiddenTag(t)) return false;
    if (isCustomElement(t) || isUnknownTag(t)) return false;
    // Recursively validate div descendants
    if (t === "div") {
      if (!isSimpleDiv(child)) return false;
    } else {
      // For other allowed tags, still need to check their subtree doesn't contain forbidden
      if (!isSubtreeEligible(child)) return false;
    }
  }
  return true;
}

function isVisualForbiddenTag(tag: string): boolean {
  return BODY_FORBIDDEN_TAGS.has(tag);
}

function isSubtreeEligible(node: any): boolean {
  const children: any[] = node.childNodes ?? [];
  for (const child of children) {
    if (!child.tagName) continue;
    const t = String(child.tagName).toLowerCase();
    if (isCustomElement(t)) return false;
    if (isUnknownTag(t)) return false;
    if (isVisualForbiddenTag(t)) return false;
    if (t === "div" && !isSimpleDiv(child)) return false;
    // Also handle allowed tags that contain nested forbidden/custom/unknown in their subtree
    if (!isSubtreeEligible(child)) return false;
  }
  return true;
}

export interface VisualEligibility {
  eligible: boolean;
  reason?: string;
  /** H1 documents have no locked islands; H2 documents remain Visual-editable with inert islands. */
  fullyEligible?: boolean;
  // For partial H2 mixed documents this would include lockedRanges, but H1 is all-or-nothing.
  shell?: ReturnType<typeof buildHtmlShellInfo>;
}

function findHtmlElements(source: string): { doc: any; bodyEl: any | null } | { error: string } {
  try {
    const doc = parseHtmlTree(source);
    const htmlEl =
      (doc.childNodes ?? []).find(
        (n: any) => n.tagName && String(n.tagName).toLowerCase() === "html",
      ) ?? null;
    if (!htmlEl) return { doc, bodyEl: null };
    const bodyEl =
      (htmlEl.childNodes ?? []).find(
        (n: any) => n.tagName && String(n.tagName).toLowerCase() === "body",
      ) ?? null;
    return { doc, bodyEl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export function getVisualEligibility(source: string): VisualEligibility {
  const shell = buildHtmlShellInfo(source);
  const res = findHtmlElements(source);
  if ("error" in res) {
    return { eligible: false, reason: `Malformed HTML: ${res.error}`, shell };
  }
  const { doc, bodyEl } = res;
  let fullyEligible = true;
  let firstMixedReason: string | undefined;
  // If no body element (synthetic), we still walk the entire document's descendants as if body.
  // parse5 synthesizes body even when source has no explicit <body>; check if bodyEl has location.
  const bodyLoc: any = bodyEl?.sourceCodeLocation ?? null;
  const hasExplicitBody = bodyLoc && bodyLoc.startTag;
  // Determine nodes to check: if explicit body, check body children; else check whole source's top-level elements
  // (synthesized body case: parse5 puts fragment nodes inside bodyEl, whose locations may be null for synthesized body,
  // but its childNodes hold the real source nodes).
  let nodesToCheck: any[] = [];
  if (bodyEl) {
    nodesToCheck = bodyEl.childNodes ?? [];
  } else if (doc) {
    // No body at all — check doc's html children then fallback to doc childNodes
    const htmlEl2 = (doc.childNodes ?? []).find(
      (n: any) => n.tagName && String(n.tagName).toLowerCase() === "html",
    );
    if (htmlEl2) {
      const b = (htmlEl2.childNodes ?? []).find(
        (n: any) => n.tagName && String(n.tagName).toLowerCase() === "body",
      );
      nodesToCheck = b ? (b.childNodes ?? []) : [];
    }
  }

  for (const node of nodesToCheck) {
    if (node.nodeName === "#text" || node.nodeName === "#comment") continue;
    if (!node.tagName) continue;
    const tag = String(node.tagName).toLowerCase();
    if (isCustomElement(tag)) {
      fullyEligible = false;
      firstMixedReason ??= `Custom element <${tag}> is locked in Visual mode`;
      continue;
    }
    if (isUnknownTag(tag)) {
      fullyEligible = false;
      firstMixedReason ??= `Unknown element <${tag}> is locked in Visual mode`;
      continue;
    }
    if (isVisualForbiddenTag(tag)) {
      fullyEligible = false;
      firstMixedReason ??= `Body <${tag}> is locked in Visual mode`;
      continue;
    }
    if (tag === "div" && !isSimpleDiv(node)) {
      fullyEligible = false;
      firstMixedReason ??= "Complex <div> contains a locked Visual island";
      continue;
    }
    if (!ALLOWED_BODY_TAGS.has(tag)) {
      fullyEligible = false;
      firstMixedReason ??= `Element <${tag}> is locked in Visual mode`;
      continue;
    }
    if (!isSubtreeEligible(node)) {
      // Find first forbidden descendant for precise reason
      const bad = findFirstForbiddenDescendant(node);
      fullyEligible = false;
      firstMixedReason ??= bad ?? "Contains a locked Visual island";
    }
  }

  // Also check top-level body itself hasn't got forbidden attrs? e.g., body on* handlers are inert in Visual, but not a blocker.
  // Malformed: if parse5 couldn't provide sourceCodeLocation for any element that should have one, treat as not confidently mappable.
  // For H1 we require at least bodyInner to be well-formed; if source is empty, it's eligible (empty body).
  if (!hasExplicitBody && source.trim() !== "" && nodesToCheck.length === 0) {
    // Check if source contains any tag that parse5 couldn't locate — e.g., malformed unclosed tags that parse5 error-recovered.
    // We conservatively check: if source contains '<' but parse found no body children, it's likely malformed fragment that parse5 wrapped.
    // Instead of rejecting, allow if fragment parses via parseFragment.
    // Use fragment parse to validate.
    try {
      const frag: any = parseHtmlTree(source);
      const htmlEl2 = (frag.childNodes ?? []).find(
        (n: any) => n.tagName && String(n.tagName).toLowerCase() === "html",
      );
      const body2 = htmlEl2
        ? (htmlEl2.childNodes ?? []).find(
            (n: any) => n.tagName && String(n.tagName).toLowerCase() === "body",
          )
        : null;
      const children2: any[] = body2 ? (body2.childNodes ?? []) : [];
      if (children2.length === 0 && source.includes("<")) {
        // Still suspicious, but we may have a valid shell-only doc (head only) — that's eligible (head is shell)
        // If trimmed body inner is empty, it's eligible.
        const inner = source.slice(shell.bodyInner.start, shell.bodyInner.end).trim();
        if (inner === "") return { eligible: true, fullyEligible: true, shell };
      }
    } catch {
      // ignore
    }
  }

  return { eligible: true, fullyEligible, reason: firstMixedReason, shell };
}

function findFirstForbiddenDescendant(node: any): string | null {
  const stack: any[] = [...(node.childNodes ?? [])];
  while (stack.length) {
    const n = stack.shift();
    if (!n?.tagName) continue;
    const t = String(n.tagName).toLowerCase();
    if (isCustomElement(t))
      return `Custom element <${t}> inside <${String(node.tagName).toLowerCase()}> is source-only`;
    if (isUnknownTag(t))
      return `Unknown element <${t}> inside <${String(node.tagName).toLowerCase()}> is source-only`;
    if (isVisualForbiddenTag(t))
      return `Body <${t}> inside <${String(node.tagName).toLowerCase()}> is source-only`;
    if (t === "div" && !isSimpleDiv(n))
      return `Complex <div> inside <${String(node.tagName).toLowerCase()}> is source-only`;
    if (!ALLOWED_BODY_TAGS.has(t))
      return `Element <${t}> inside <${String(node.tagName).toLowerCase()}> is not allowed`;
    // push children
    stack.unshift(...(n.childNodes ?? []));
  }
  return null;
}

export function isHtmlVisualEligible(source: string): boolean {
  return getVisualEligibility(source).eligible;
}

// Legacy alias used by some call sites
export const checkHtmlVisualEligibility = getVisualEligibility;

// Export for tests: allow to query allowed set
export const HTML_VISUAL_ALLOWED_TAGS = new Set(ALLOWED_BODY_TAGS);
export const HTML_VISUAL_FORBIDDEN_TAGS = new Set(BODY_FORBIDDEN_TAGS);
