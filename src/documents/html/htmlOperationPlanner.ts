import { decodeHtmlEntities, parseHtmlFragmentForBody, parseHtmlTree } from "./sourceMap";
import { buildHtmlEditableBody } from "./htmlMutationEngine";
import type {
  HtmlMutationPlan,
  HtmlSourcePatch,
  HtmlSourceRange,
  HtmlRevision,
} from "./htmlMutationEngine";
import type { HtmlParseNode, HtmlSafeBlockMatch } from "./sourceMap";
import {
  htmlTextStyleCss,
  parseHtmlTextStyle,
  type HtmlTextStyleAttrs,
  type HtmlTextStyleProperty,
} from "./htmlTextStyle";

/**
 * Operation-aware source-surgery planners (HTML-EDITING-ARCHITECTURE-FINAL.md §14).
 *
 * Each planner turns an explicit operation + a validated source-backed target into
 * the narrowest atomic patch set: tag-name replacement over reserialisation,
 * attribute-value replacement, zero-width insertions, never whole-fragment
 * regeneration when narrower surgery is safe. The mutation boundary is the
 * maximum permitted blast radius, not the intended one.
 *
 * Planners are pure: they resolve against current canonical source and return a
 * plan (or a typed rejection). `commitHtmlMutation` remains the only committer.
 */

export type HtmlOperationName =
  | "replaceText"
  | "renameBlock"
  | "setAttribute"
  | "setLink"
  | "removeLink"
  | "wrap"
  | "unwrap"
  | "insertSibling"
  | "listInsertItem"
  | "listDeleteItem"
  | "tableInsertRow"
  | "tableDeleteRow"
  | "tableInsertColumn"
  | "tableDeleteColumn"
  | "imageInsert"
  | "imageReplace"
  | "rawReplace"
  | "deleteNode"
  | "moveSiblingUp"
  | "moveSiblingDown";

/**
 * A block-editor structural/attribute operation the toolbar proposes. Link/image
 * ops carry the reported href/src of the INLINE element the double-click landed
 * on (untrusted locator); the planner re-resolves it against canonical source.
 */
export type RichBlockOp =
  | { kind: "wrap" }
  | { kind: "unwrap" }
  | { kind: "deleteNode" }
  | { kind: "moveUp" }
  | { kind: "moveDown" }
  | { kind: "insertSibling"; tag: string; position: "before" | "after" }
  | { kind: "setLink"; href: string }
  | { kind: "removeLink" }
  | { kind: "imageInsert"; src: string; position: "start" | "end" }
  | { kind: "imageReplace"; src: string }
  | { kind: "setAttribute"; name: string; value: string }
  | { kind: "removeAttribute"; name: string };

export class HtmlOperationError extends Error {
  constructor(
    readonly code: "target-unresolved" | "unsupported" | "ambiguous" | "incompatible",
    message: string,
  ) {
    super(message);
    this.name = "HtmlOperationError";
  }
}

/** Authored element location derived from parse5 source locations. */
export interface HtmlElementLocation {
  tagName: string;
  range: HtmlSourceRange;
  startTag: HtmlSourceRange;
  endTag: HtmlSourceRange | null;
  /** Attribute name -> range of the attribute VALUE (quotes excluded) when parse5 exposes it. */
  attrValues: Record<string, HtmlSourceRange>;
  /** Whole attribute ranges `name="value"` in source order. */
  attrs: Array<{ name: string; range: HtmlSourceRange }>;
}

const RENAMEABLE_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "div",
  "section",
  "article",
  "blockquote",
  "pre",
  "figure",
  "figcaption",
  "li",
  "td",
  "th",
]);

/** One authored element plus its authored ancestor chain (nearest last). */
interface LocatedNode {
  location: HtmlElementLocation;
  ancestors: readonly HtmlElementLocation[];
}

/**
 * Every authored element in the document, in source order, each carrying its
 * authored ancestor chain — built with ONE tree walk and memoised per source.
 *
 * Callers used to re-walk the whole tree per node (`locateElement` inside
 * `descendantElements`, `containingAncestor` per row), which made table column
 * planning quadratic: a 400-row table cost seconds of main-thread time. Every
 * lookup below is now a scan over this single precomputed list.
 */
let locationCache: {
  source: string;
  nodes: LocatedNode[];
  byRange: Map<string, LocatedNode>;
} | null = null;

function rangeKey(range: HtmlSourceRange): string {
  return `${range.start}:${range.end}`;
}

function allLocations(source: string): { nodes: LocatedNode[]; byRange: Map<string, LocatedNode> } {
  if (locationCache && locationCache.source === source)
    return { nodes: locationCache.nodes, byRange: locationCache.byRange };
  let doc: HtmlParseNode;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return { nodes: [], byRange: new Map() };
  }
  const nodes: LocatedNode[] = [];
  const byRange = new Map<string, LocatedNode>();
  const walk = (node: HtmlParseNode, ancestors: HtmlElementLocation[]): void => {
    const loc = node.sourceCodeLocation;
    let nextAncestors = ancestors;
    if (
      node.tagName &&
      loc &&
      typeof loc.startOffset === "number" &&
      typeof loc.endOffset === "number"
    ) {
      const location = locationFromNode(source, node);
      if (location) {
        const entry: LocatedNode = { location, ancestors: [...ancestors] };
        nodes.push(entry);
        // Exact source ranges are unique per authored node; first wins on any tie.
        if (!byRange.has(rangeKey(location.range))) byRange.set(rangeKey(location.range), entry);
        nextAncestors = [...ancestors, location];
      }
    }
    for (const child of node.childNodes ?? []) walk(child, nextAncestors);
  };
  for (const child of doc.childNodes ?? []) walk(child, []);
  nodes.sort((a, b) => a.location.range.start - b.location.range.start);
  locationCache = { source, nodes, byRange };
  return { nodes, byRange };
}

/**
 * Locate the authored element whose source range exactly matches `range`.
 * Exact-match only: ambiguity fails closed.
 */
export function locateElement(source: string, range: HtmlSourceRange): HtmlElementLocation | null {
  return allLocations(source).byRange.get(rangeKey(range))?.location ?? null;
}

/** Build an `HtmlElementLocation` from one parse5 element node. */
function locationFromNode(source: string, found: HtmlParseNode): HtmlElementLocation | null {
  const loc = found.sourceCodeLocation;
  if (!loc) return null;
  const startTag = loc.startTag
    ? { start: loc.startTag.startOffset, end: loc.startTag.endOffset }
    : null;
  const endTag = loc.endTag ? { start: loc.endTag.startOffset, end: loc.endTag.endOffset } : null;
  const attrValues: Record<string, HtmlSourceRange> = {};
  const attrs: Array<{ name: string; range: HtmlSourceRange }> = [];
  for (const attr of found.attrs ?? []) {
    const name = String(attr.name);
    const attrLoc = loc.attrs?.[name];
    if (attrLoc && typeof attrLoc.startOffset === "number") {
      const whole = { start: attrLoc.startOffset, end: attrLoc.endOffset };
      attrs.push({ name, range: whole });
      // Narrow to the quoted/unquoted value part (mirrors getAttributeValueRange).
      const raw = source.slice(whole.start, whole.end);
      const eq = raw.indexOf("=");
      if (eq >= 0) {
        let vStart = whole.start + eq + 1;
        while (vStart < whole.end && /\s/.test(source[vStart] ?? "")) vStart++;
        const quote = source[vStart];
        if (quote === '"' || quote === "'") {
          const vEnd = source.indexOf(quote, vStart + 1);
          if (vEnd !== -1 && vEnd < whole.end) attrValues[name] = { start: vStart + 1, end: vEnd };
        } else {
          let vEnd = vStart;
          while (vEnd < whole.end && !/\s/.test(source[vEnd] ?? "") && source[vEnd] !== ">") vEnd++;
          attrValues[name] = { start: vStart, end: vEnd };
        }
      }
    }
  }
  if (!startTag) return null;
  return {
    tagName: String(found.tagName).toLowerCase(),
    range: { start: loc.startOffset, end: loc.endOffset },
    startTag,
    endTag,
    attrValues,
    attrs,
  };
}

/** All authored descendant elements (with source locations) inside `rootRange`. */
export function descendantElements(
  source: string,
  rootRange: HtmlSourceRange,
): HtmlElementLocation[] {
  return allLocations(source)
    .nodes.filter(
      (n) => n.location.range.start >= rootRange.start && n.location.range.end <= rootRange.end,
    )
    .map((n) => n.location);
}

/**
 * Resolve the inline element a block-edit click landed on. The bridge already
 * reports the clicked element's `href`/`src` (untrusted); match it against the
 * authored descendants of the resolved block. Exactly one match resolves; zero or
 * multiple is ambiguous and fails closed (§3.5). Attribute values are compared
 * decoded, since `getAttribute` returns entities decoded while the source slice
 * holds the raw authored bytes.
 */
export function resolveInlineAnchor(
  source: string,
  blockRange: HtmlSourceRange,
  reported: { href?: string; src?: string },
): { kind: "link" | "image"; element: HtmlElementLocation } | null {
  if (reported.href !== undefined) {
    const matches = descendantElements(source, blockRange).filter(
      (el) =>
        el.tagName === "a" &&
        el.attrValues.href !== undefined &&
        decodeHtmlEntities(source.slice(el.attrValues.href.start, el.attrValues.href.end)) ===
          reported.href,
    );
    return matches.length === 1 ? { kind: "link", element: matches[0] } : null;
  }
  if (reported.src !== undefined) {
    const matches = descendantElements(source, blockRange).filter(
      (el) =>
        el.tagName === "img" &&
        el.attrValues.src !== undefined &&
        decodeHtmlEntities(source.slice(el.attrValues.src.start, el.attrValues.src.end)) ===
          reported.src,
    );
    return matches.length === 1 ? { kind: "image", element: matches[0] } : null;
  }
  return null;
}

/**
 * Authored descendants inside `rootRange` whose NEAREST ancestor matching
 * `ownerTag` is `rootRange` itself. Structural surgery must never reach into a
 * nested structure of the same kind (a table inside a cell, a list inside an
 * item): those descendants belong to the inner owner, not this one.
 */
function ownedDescendants(
  source: string,
  rootRange: HtmlSourceRange,
  tags: readonly string[],
  ownerTag: string,
): HtmlElementLocation[] {
  const tagSet = new Set(tags);
  return allLocations(source)
    .nodes.filter((n) => {
      const { range } = n.location;
      if (range.start < rootRange.start || range.end > rootRange.end) return false;
      if (!tagSet.has(n.location.tagName)) return false;
      const nearestOwner = [...n.ancestors].reverse().find((a) => a.tagName === ownerTag);
      return (
        nearestOwner !== undefined &&
        nearestOwner.range.start === rootRange.start &&
        nearestOwner.range.end === rootRange.end
      );
    })
    .map((n) => n.location);
}

function patch(range: HtmlSourceRange, expectedText: string, text: string): HtmlSourcePatch {
  return { range, expectedText, text };
}

// ── Block rename (attribute-preserving tag-name surgery) ─────────────────────

/**
 * Rename `<p ...>…</p>` → `<h2 …>…</h2>` by patching ONLY the two tag-name
 * characters in the open/close tags; attributes, quote style and inner bytes
 * are untouched. Rejects void or list-internal targets that cannot rename safely.
 */
export function renameBlockPlan(
  source: string,
  target: HtmlSourceRange,
  newTag: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const tag = newTag.trim().toLowerCase();
  if (!RENAMEABLE_TAGS.has(tag))
    throw new HtmlOperationError("unsupported", `Cannot rename a block to <${newTag}>.`);
  const el = locateElement(source, target);
  if (!el)
    throw new HtmlOperationError("target-unresolved", "Block target does not resolve in source.");
  if (!el.endTag)
    throw new HtmlOperationError("target-unresolved", "Block has no authored end tag.");
  if (el.tagName === tag)
    throw new HtmlOperationError("incompatible", "Block is already that tag.");
  // Avoid renaming into an incompatible content model inside a list/table cell.
  if (el.tagName === "li" && !["li", "p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tag))
    throw new HtmlOperationError("incompatible", `Cannot make a list item a <${tag}>.`);

  // `<p …>` — the tag name starts after the `<`; `</p>` — after the `</`. Expected slices are the
  // ACTUAL source bytes (parse5 normalizes the tag name to lowercase, so an authored <P> would
  // otherwise fail the exact-slice guard with a misleading stale error).
  const openRange = {
    start: el.startTag.start + 1,
    end: el.startTag.start + 1 + el.tagName.length,
  };
  const closeRange = { start: el.endTag.start + 2, end: el.endTag.start + 2 + el.tagName.length };
  const openPatch = patch(openRange, source.slice(openRange.start, openRange.end), tag);
  const closePatch = patch(closeRange, source.slice(closeRange.start, closeRange.end), tag);
  return {
    operation: "renameBlock",
    expectedRevision,
    mutationBoundary: { ...target },
    impactBoundary: { ...target },
    patches: [openPatch, closePatch],
  };
}

// ── Attribute surgery ─────────────────────────────────────────────────────────

/**
 * A syntactically valid HTML attribute name. Anything else is refused rather than
 * interpolated: an unvalidated name is a markup-injection hole, because the name is
 * written into the start tag verbatim (`x" onload="alert(1)=` would close the tag's
 * quoting and author an event handler into the user's file).
 */
const ATTR_NAME = /^[A-Za-z_:][\w.:-]*$/;

/** Replace an attribute VALUE (quotes untouched) or insert the attribute into the start tag. */
export function setAttributePlan(
  source: string,
  target: HtmlSourceRange,
  attrName: string,
  newValue: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, target);
  if (!el)
    throw new HtmlOperationError(
      "target-unresolved",
      "Attribute target does not resolve in source.",
    );
  const name = attrName.toLowerCase();
  if (!ATTR_NAME.test(name))
    throw new HtmlOperationError(
      "unsupported",
      `${JSON.stringify(attrName)} is not a valid attribute name.`,
    );
  const existing = el.attrValues[name];
  const patches: HtmlSourcePatch[] = [];
  if (existing) {
    // The value range sits INSIDE the quotes, so a raw value containing the closing
    // quote escapes the attribute and authors new ones. Escape against the quote
    // character actually used; for an unquoted value any quote or space breaks out,
    // so rewrite the whole `name=value` span with deterministic double quoting.
    const quote = source[existing.start - 1];
    if (quote === '"') {
      patches.push(
        patch(
          existing,
          source.slice(existing.start, existing.end),
          newValue.replace(/"/g, "&quot;"),
        ),
      );
    } else if (quote === "'") {
      patches.push(
        patch(
          existing,
          source.slice(existing.start, existing.end),
          newValue.replace(/'/g, "&#39;"),
        ),
      );
    } else {
      const whole = el.attrs.find((a) => a.name === name)?.range;
      if (!whole)
        throw new HtmlOperationError(
          "target-unresolved",
          "Unquoted attribute has no resolvable span.",
        );
      patches.push(
        patch(
          whole,
          source.slice(whole.start, whole.end),
          `${name}="${newValue.replace(/"/g, "&quot;")}"`,
        ),
      );
    }
  } else {
    // Insert ` name="value"` right before the start tag's closing `>`.
    const openRaw = source.slice(el.startTag.start, el.startTag.end);
    const closeIndex = openRaw.lastIndexOf(">");
    if (closeIndex < 0)
      throw new HtmlOperationError("target-unresolved", "Start tag has no closing >.");
    const insertAt = el.startTag.start + closeIndex;
    // Deterministic attribute quoting: always double-quoted, `"` escaped as &quot;.
    const escaped = newValue.replace(/"/g, "&quot;");
    patches.push(patch({ start: insertAt, end: insertAt }, "", ` ${name}="${escaped}"`));
  }
  return {
    operation: "setAttribute",
    expectedRevision,
    mutationBoundary: { ...target },
    impactBoundary: { ...target },
    patches,
  };
}

/** Remove one authored attribute while preserving every other start-tag byte exactly. */
export function removeAttributePlan(
  source: string,
  target: HtmlSourceRange,
  attrName: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, target);
  if (!el)
    throw new HtmlOperationError(
      "target-unresolved",
      "Attribute target does not resolve in source.",
    );
  const name = attrName.trim().toLowerCase();
  if (!ATTR_NAME.test(name))
    throw new HtmlOperationError(
      "unsupported",
      `${JSON.stringify(attrName)} is not a valid attribute name.`,
    );
  const authored = el.attrs.find((attribute) => attribute.name.toLowerCase() === name);
  if (!authored)
    throw new HtmlOperationError("target-unresolved", `Attribute ${name} no longer exists.`);
  // Include surrounding whitespace when possible so removing the attribute cannot leave a doubled
  // gap in the authored start tag; the untouched quote/style of every sibling remains byte-identical.
  let start = authored.range.start;
  let end = authored.range.end;
  while (start > el.startTag.start && /\s/.test(source[start - 1] ?? "")) start--;
  if (start === authored.range.start) {
    while (end < el.startTag.end && /\s/.test(source[end] ?? "")) end++;
  }
  const range = { start, end };
  return {
    operation: "removeAttribute",
    expectedRevision,
    mutationBoundary: { ...target },
    impactBoundary: { ...target },
    patches: [patch(range, source.slice(range.start, range.end), "")],
  };
}

/** Edit or create the `href` on an anchor (attribute-value surgery). */
export function setLinkPlan(
  source: string,
  anchorRange: HtmlSourceRange,
  href: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  return setAttributePlan(source, anchorRange, "href", href, expectedRevision);
}

/** Unwrap an anchor: remove its start/end tags, preserving the inner bytes. */
export function removeLinkPlan(
  source: string,
  anchorRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, anchorRange);
  if (!el || el.tagName !== "a")
    throw new HtmlOperationError("target-unresolved", "Link target does not resolve in source.");
  if (!el.endTag)
    throw new HtmlOperationError("target-unresolved", "Link has no authored end tag.");
  return {
    operation: "removeLink",
    expectedRevision,
    mutationBoundary: { ...anchorRange },
    impactBoundary: { ...anchorRange },
    patches: [
      patch(el.startTag, source.slice(el.startTag.start, el.startTag.end), ""),
      patch(el.endTag, source.slice(el.endTag.start, el.endTag.end), ""),
    ],
  };
}

/** Replace an `<img>` src value (attribute surgery on a void element). */
export function imageReplacePlan(
  source: string,
  imageRange: HtmlSourceRange,
  src: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, imageRange);
  if (!el || el.tagName !== "img")
    throw new HtmlOperationError("target-unresolved", "Image target does not resolve in source.");
  if (!el.attrValues.src)
    throw new HtmlOperationError("target-unresolved", "Image has no src attribute to replace.");
  return {
    operation: "imageReplace",
    expectedRevision,
    mutationBoundary: { ...imageRange },
    impactBoundary: { ...imageRange },
    patches: [
      patch(el.attrValues.src, source.slice(el.attrValues.src.start, el.attrValues.src.end), src),
    ],
  };
}

// ── Wrap / unwrap ────────────────────────────────────────────────────────────

/**
 * Validate that a wrap range coincides with authored node boundaries: the range
 * must start and end on an authored element boundary and span one or more whole
 * sibling elements sharing a parent. A range that starts inside a tag or splits
 * an element is refused.
 */
function assertWrapRangeIsSiblingBoundary(source: string, range: HtmlSourceRange): void {
  const nodes = allLocations(source).nodes;
  const startNode = nodes.find((n) => n.location.range.start === range.start);
  const endNode = nodes.find((n) => n.location.range.end === range.end);
  if (!startNode || !endNode)
    throw new HtmlOperationError(
      "ambiguous",
      "Wrap range must start and end on authored element boundaries.",
    );
  if (startNode.location.range.start > endNode.location.range.start)
    throw new HtmlOperationError(
      "ambiguous",
      "Wrap range is reversed relative to authored elements.",
    );
  const parentOf = (n: LocatedNode): HtmlElementLocation | null =>
    n.ancestors[n.ancestors.length - 1] ?? null;
  const startParent = parentOf(startNode);
  const endParent = parentOf(endNode);
  const sameParent =
    (startParent === null && endParent === null) ||
    (startParent !== null &&
      endParent !== null &&
      startParent.range.start === endParent.range.start &&
      startParent.range.end === endParent.range.end);
  if (!sameParent)
    throw new HtmlOperationError(
      "ambiguous",
      "Wrap range must span sibling elements sharing a parent.",
    );
}

/** Wrap a range in `<tag>…</tag>` with two zero-width insertions. */
export function wrapPlan(
  source: string,
  range: HtmlSourceRange,
  tag: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const t = tag.trim().toLowerCase();
  if (!RENAMEABLE_TAGS.has(t) && !["ul", "ol", "table"].includes(t))
    throw new HtmlOperationError("unsupported", `Cannot wrap with <${tag}>.`);
  if (range.start >= range.end)
    throw new HtmlOperationError("target-unresolved", "Wrap range is empty.");
  assertWrapRangeIsSiblingBoundary(source, range);
  return {
    operation: "wrap",
    expectedRevision,
    mutationBoundary: { ...range },
    impactBoundary: { ...range },
    patches: [
      patch({ start: range.start, end: range.start }, "", `<${t}>`),
      patch({ start: range.end, end: range.end }, "", `</${t}>`),
    ],
  };
}

/** Unwrap a container element: remove its start/end tags, preserving inner bytes. */
export function unwrapPlan(
  source: string,
  elementRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, elementRange);
  if (!el)
    throw new HtmlOperationError("target-unresolved", "Unwrap target does not resolve in source.");
  if (!el.endTag)
    throw new HtmlOperationError("target-unresolved", "Container has no authored end tag.");
  return {
    operation: "unwrap",
    expectedRevision,
    mutationBoundary: { ...elementRange },
    impactBoundary: { ...elementRange },
    patches: [
      patch(el.startTag, source.slice(el.startTag.start, el.startTag.end), ""),
      patch(el.endTag, source.slice(el.endTag.start, el.endTag.end), ""),
    ],
  };
}

/** Delete one authored element entirely (single-patch removal). */
export function deleteNodePlan(
  source: string,
  elementRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, elementRange);
  if (!el)
    throw new HtmlOperationError("target-unresolved", "Delete target does not resolve in source.");
  // Removing an element merges the whitespace text nodes that surrounded it into one, so the
  // parsed node multiset just outside the element's own span legitimately changes. Declare the
  // impact as the authored parent (clamped to the editable body, since a top-level block's parent
  // is <body> whose authored range spans the shell) so that sibling reshuffle is inside the region
  // the structural check owns — mirroring insertSiblingPlan.
  const parent = parentRangeOf(source, elementRange);
  const editable = buildHtmlEditableBody(source);
  const impact = parent
    ? { start: Math.max(parent.start, editable.start), end: Math.min(parent.end, editable.end) }
    : { ...elementRange };
  return {
    operation: "deleteNode",
    expectedRevision,
    mutationBoundary: { ...elementRange },
    impactBoundary: impact,
    patches: [patch(elementRange, source.slice(elementRange.start, elementRange.end), "")],
  };
}

/** The authored immediate parent of `range`, when one exists in the location cache. */
function parentRangeOf(source: string, range: HtmlSourceRange): HtmlSourceRange | null {
  const entry = allLocations(source).byRange.get(rangeKey(range));
  const parent = entry?.ancestors[entry.ancestors.length - 1];
  return parent ? { start: parent.range.start, end: parent.range.end } : null;
}

/** Direct authored element children of `parentRange`, in source order. */
function siblingElements(source: string, parentRange: HtmlSourceRange): HtmlElementLocation[] {
  return allLocations(source)
    .nodes.filter((n) => {
      const parent = n.ancestors[n.ancestors.length - 1];
      return (
        parent !== undefined &&
        parent.range.start === parentRange.start &&
        parent.range.end === parentRange.end
      );
    })
    .map((n) => n.location);
}

/**
 * Move an authored element one position earlier/later among its element siblings
 * (Gutenberg-without-drag reorder). Each sibling owns a "unit" — its own source
 * range PLUS the inter-block whitespace/indentation immediately preceding it (up
 * to the previous sibling's end, or the parent's opening tag for the first
 * child). Moving one slot swaps the two adjacent units' text wholesale, so each
 * block keeps travelling with its own authored indentation instead of leaving it
 * behind — a hand-formatted three-line body reorders cleanly, not just bare tags
 * jammed together. Two non-overlapping patches, still a swap not a splice.
 * Rejects when no sibling exists in that direction — never widens to reach one.
 * Mirrors `insertSiblingPlan`'s parent-clamped impact.
 */
export function moveSiblingPlan(
  source: string,
  elementRange: HtmlSourceRange,
  direction: "up" | "down",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, elementRange);
  if (!el)
    throw new HtmlOperationError("target-unresolved", "Move target does not resolve in source.");
  const entry = allLocations(source).byRange.get(rangeKey(elementRange));
  const parentLoc = entry?.ancestors[entry.ancestors.length - 1];
  if (!parentLoc)
    throw new HtmlOperationError("target-unresolved", "Move target has no authored parent.");
  const siblings = siblingElements(source, parentLoc.range);
  const index = siblings.findIndex(
    (s) => s.range.start === elementRange.start && s.range.end === elementRange.end,
  );
  if (index === -1)
    throw new HtmlOperationError("target-unresolved", "Move target is not an authored child.");
  const neighbourIndex = direction === "up" ? index - 1 : index + 1;
  if (neighbourIndex < 0 || neighbourIndex >= siblings.length)
    throw new HtmlOperationError(
      "incompatible",
      `No sibling element ${direction === "up" ? "before" : "after"} this one.`,
    );
  const lower = Math.min(index, neighbourIndex);
  const upper = Math.max(index, neighbourIndex);
  const gapStart = (i: number): number =>
    i > 0 ? siblings[i - 1].range.end : parentLoc.startTag.end;
  const unitLower: HtmlSourceRange = { start: gapStart(lower), end: siblings[lower].range.end };
  const unitUpper: HtmlSourceRange = { start: gapStart(upper), end: siblings[upper].range.end };
  const textLower = source.slice(unitLower.start, unitLower.end);
  const textUpper = source.slice(unitUpper.start, unitUpper.end);
  const editable = buildHtmlEditableBody(source);
  const impact = {
    start: Math.max(parentLoc.range.start, editable.start),
    end: Math.min(parentLoc.range.end, editable.end),
  };
  return {
    operation: direction === "up" ? "moveSiblingUp" : "moveSiblingDown",
    expectedRevision,
    mutationBoundary: { ...impact },
    impactBoundary: { ...impact },
    patches: [patch(unitLower, textLower, textUpper), patch(unitUpper, textUpper, textLower)],
  };
}

/** Insert a new sibling element before/after the anchor (zero-width insertion). */
export function insertSiblingPlan(
  source: string,
  anchorRange: HtmlSourceRange,
  tag: string,
  position: "before" | "after",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const anchor = locateElement(source, anchorRange);
  if (!anchor)
    throw new HtmlOperationError("target-unresolved", "Anchor element does not resolve in source.");
  const t = tag.trim().toLowerCase();
  // "table" mirrors wrapPlan's allowlist (structural table ops already exist once one is
  // authored); "hr" is the one void element the block inserter offers (divider) and is
  // self-closing — it has no end tag to pair, unlike every other insertable tag here.
  if (!RENAMEABLE_TAGS.has(t) && !["ul", "ol", "table", "hr"].includes(t))
    throw new HtmlOperationError("unsupported", `Cannot insert a <${tag}> sibling.`);
  const insertion = position === "after" ? anchor.range.end : anchor.range.start;
  const parent = parentRangeOf(source, anchorRange);
  // The immediate parent of a top-level block is <body>, whose authored range includes the
  // shell tags and is therefore wider than the editable body inner. Clamp to the editable body.
  const editable = buildHtmlEditableBody(source);
  const impact = parent
    ? {
        start: Math.max(parent.start, editable.start),
        end: Math.min(parent.end, editable.end),
      }
    : { ...anchorRange };
  return {
    operation: "insertSibling",
    expectedRevision,
    mutationBoundary: { ...anchorRange },
    impactBoundary: impact,
    patches: [patch({ start: insertion, end: insertion }, "", t === "hr" ? `<hr>` : `<${t}></${t}>`)],
  };
}

/** Insert an `<img>` at the start or end of an authored element's inner content. */
export function imageInsertPlan(
  source: string,
  anchorRange: HtmlSourceRange,
  src: string,
  position: "start" | "end",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, anchorRange);
  if (!el)
    throw new HtmlOperationError(
      "target-unresolved",
      "Image container does not resolve in source.",
    );
  if (!el.endTag)
    throw new HtmlOperationError("target-unresolved", "Image container has no authored end tag.");
  const escaped = src.replace(/"/g, "&quot;");
  const insertion = position === "start" ? el.startTag.end : el.endTag.start;
  return {
    operation: "imageInsert",
    expectedRevision,
    mutationBoundary: { ...anchorRange },
    impactBoundary: { ...anchorRange },
    patches: [patch({ start: insertion, end: insertion }, "", `<img src="${escaped}">`)],
  };
}

/**
 * Replace one exact source range with raw text (the raw-island / raw-edit path).
 * Raw editing may author malformed HTML, so the CALLER opts in with
 * `allowNewErrorsInsideImpact` (and, where appropriate, relaxed structural
 * validation) at commit time; the planner itself only expresses the exact splice.
 */
export function rawReplacePlan(
  source: string,
  range: HtmlSourceRange,
  replacement: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  return {
    operation: "rawReplace",
    expectedRevision,
    mutationBoundary: { ...range },
    impactBoundary: { ...range },
    patches: [patch(range, source.slice(range.start, range.end), replacement)],
  };
}

// ── Inline text replace (narrow surgery for block-editor Done commits) ───────

/** One authored node inside a fragment, with own range, decoded text, & source-backed children. */
interface InlineSegment {
  /** Range within the fragment string's OWN coordinate space (not yet offset). */
  range: HtmlSourceRange;
  /** Recursive, decoded plain-text content — a conservative sibling-alignment signal. */
  text: string;
  /** Lowercase tag name, or null for a text/comment segment. */
  tagName: string | null;
  /** Content-only range for an authored non-void element. */
  innerRange: HtmlSourceRange | null;
  children: InlineSegment[];
  element: HtmlElementLocation | null;
}

function plainTextOf(node: HtmlParseNode): string {
  if (node.nodeName === "#text") return decodeHtmlEntities(String(node.value ?? ""));
  if (node.nodeName === "#comment") return "";
  let out = "";
  for (const child of node.childNodes ?? []) out += plainTextOf(child);
  return out;
}

/**
 * Segment a fragment into its ORDERED top-level children, each carrying its own
 * source range (relative to the fragment) and decoded plain-text identity. Returns
 * null when any top-level node lacks concrete source-code location (parser-implied
 * content) — narrow mapping is not safe there, so the caller must fall back.
 */
function segmentsOf(nodes: readonly HtmlParseNode[], html: string): InlineSegment[] | null {
  const segments: InlineSegment[] = [];
  for (const node of nodes) {
    const loc = node.sourceCodeLocation;
    if (!loc || typeof loc.startOffset !== "number" || typeof loc.endOffset !== "number")
      return null;
    const children = segmentsOf(node.childNodes ?? [], html);
    if (!children) return null;
    segments.push({
      range: { start: loc.startOffset, end: loc.endOffset },
      text: plainTextOf(node),
      tagName: node.tagName ? String(node.tagName).toLowerCase() : null,
      innerRange:
        typeof loc.startTag?.endOffset === "number" && typeof loc.endTag?.startOffset === "number"
          ? { start: loc.startTag.endOffset, end: loc.endTag.startOffset }
          : null,
      children,
      element: node.tagName ? locationFromNode(html, node) : null,
    });
  }
  return segments;
}

function topLevelSegments(html: string): InlineSegment[] | null {
  let tree: HtmlParseNode;
  try {
    tree = parseHtmlFragmentForBody(html);
  } catch {
    return null;
  }
  return segmentsOf(tree.childNodes ?? [], html);
}

const STYLE_PROPERTIES: Array<[HtmlTextStyleProperty, string]> = [
  ["fontFamily", "font-family"],
  ["fontSize", "font-size"],
  ["color", "color"],
  ["backgroundColor", "background-color"],
];

function styleDeclarationRanges(style: string) {
  const result = new Map<
    string,
    { whole: HtmlSourceRange; value: HtmlSourceRange; valueText: string }
  >();
  let start = 0;
  while (start < style.length) {
    const semicolon = style.indexOf(";", start);
    const end = semicolon < 0 ? style.length : semicolon + 1;
    const segmentEnd = semicolon < 0 ? style.length : semicolon;
    const colon = style.indexOf(":", start);
    if (colon >= start && colon < segmentEnd) {
      const name = style.slice(start, colon).trim().toLowerCase();
      let valueStart = colon + 1;
      let valueEnd = segmentEnd;
      while (valueStart < valueEnd && /\s/.test(style[valueStart] ?? "")) valueStart++;
      while (valueEnd > valueStart && /\s/.test(style[valueEnd - 1] ?? "")) valueEnd--;
      if (name)
        result.set(name, {
          whole: { start, end },
          value: { start: valueStart, end: valueEnd },
          valueText: style.slice(valueStart, valueEnd),
        });
    }
    if (end <= start) break;
    start = end;
  }
  return result;
}

function patchTextStyle(
  source: string,
  before: InlineSegment,
  after: InlineSegment,
  sourceOffset: number,
  afterHtml: string,
): HtmlSourcePatch[] {
  const beforeElement = before.element;
  const afterElement = after.element;
  if (!beforeElement || !afterElement) return [];
  const beforeStyleRange = beforeElement.attrValues.style;
  const afterStyleRange = afterElement.attrValues.style;
  // Attr-bearing spans stay as source-preserved wrappers in PM; generated text-style marks live
  // beneath them. Missing style on that lossy wrapper is not a user request to clear authored CSS.
  if (
    beforeStyleRange &&
    !afterStyleRange &&
    beforeElement.attrs.some((attribute) => attribute.name !== "style")
  )
    return [];
  const beforeStyle = beforeStyleRange
    ? source.slice(sourceOffset + beforeStyleRange.start, sourceOffset + beforeStyleRange.end)
    : "";
  const afterStyle = afterStyleRange
    ? afterHtml.slice(afterStyleRange.start, afterStyleRange.end)
    : "";
  const beforeAttrs = parseHtmlTextStyle(beforeStyle);
  const afterAttrs = parseHtmlTextStyle(afterStyle);
  if (STYLE_PROPERTIES.every(([property]) => beforeAttrs[property] === afterAttrs[property]))
    return [];
  const afterCss = htmlTextStyleCss(afterAttrs);
  if (!beforeStyleRange) {
    if (!afterCss) return [];
    let insertion = sourceOffset + beforeElement.startTag.end - 1;
    if (source[insertion - 1] === "/") insertion--;
    return [patch({ start: insertion, end: insertion }, "", ` style="${afterCss}"`)];
  }
  const declarations = styleDeclarationRanges(beforeStyle);
  const supportedNames = new Set(STYLE_PROPERTIES.map(([, css]) => css));
  const unsupported = [...declarations.entries()].some(([name]) => !supportedNames.has(name));
  if (!afterCss && !unsupported) {
    const whole = beforeElement.attrs.find((attribute) => attribute.name === "style")?.range;
    if (whole) {
      const range = {
        start: sourceOffset + whole.start,
        end: sourceOffset + whole.end,
      };
      return [patch(range, source.slice(range.start, range.end), "")];
    }
  }
  const patches: HtmlSourcePatch[] = [];
  const additions: Partial<HtmlTextStyleAttrs> = {};
  for (const [property, cssName] of STYLE_PROPERTIES) {
    const declaration = declarations.get(cssName);
    const nextValue = afterAttrs[property];
    if (declaration && nextValue === null) {
      const range = {
        start: sourceOffset + beforeStyleRange.start + declaration.whole.start,
        end: sourceOffset + beforeStyleRange.start + declaration.whole.end,
      };
      patches.push(patch(range, source.slice(range.start, range.end), ""));
    } else if (declaration && nextValue !== null && declaration.valueText !== nextValue) {
      const range = {
        start: sourceOffset + beforeStyleRange.start + declaration.value.start,
        end: sourceOffset + beforeStyleRange.start + declaration.value.end,
      };
      patches.push(patch(range, source.slice(range.start, range.end), nextValue));
    } else if (!declaration && nextValue !== null) additions[property] = nextValue;
  }
  const additionCss = htmlTextStyleCss(additions);
  if (additionCss) {
    const insertion = sourceOffset + beforeStyleRange.end;
    const prefix = beforeStyle.trim() && !beforeStyle.trimEnd().endsWith(";") ? ";" : "";
    patches.push(patch({ start: insertion, end: insertion }, "", `${prefix}${additionCss}`));
  }
  return patches;
}

function sliceSegments(html: string, segments: readonly InlineSegment[]): string {
  if (segments.length === 0) return "";
  return html.slice(segments[0].range.start, segments[segments.length - 1].range.end);
}

function patchSegments(
  source: string,
  before: readonly InlineSegment[],
  after: readonly InlineSegment[],
  ownerBefore: HtmlSourceRange,
  sourceOffset: number,
  afterHtml: string,
): HtmlSourcePatch[] | null {
  // Exact tag correspondence is safe even when decoded text is equal: output markup may have
  // changed below it (e.g. text -> <strong>text</strong>), while its authored wrapper must stay.
  if (
    before.length === after.length &&
    before.every((b, index) => b.tagName === after[index].tagName)
  ) {
    const patches: HtmlSourcePatch[] = [];
    for (let i = 0; i < before.length; i++) {
      const next = patchSegment(source, before[i], after[i], sourceOffset, afterHtml);
      if (!next) return null;
      patches.push(...next);
    }
    return patches;
  }

  // Formatting can split a text sibling (<strong>Hello</strong>) without changing several
  // authored inline siblings. Align a unique ordered correspondence, scoring exact tag+text above
  // a tag that is unique on both sides (its text may legitimately have changed in this Done).
  // Repeated indistinguishable anchors yield multiple pairings & fail closed rather than guessing.
  const tagCounts = (segments: readonly InlineSegment[]) => {
    const counts = new Map<string, number>();
    for (const segment of segments)
      if (segment.tagName) counts.set(segment.tagName, (counts.get(segment.tagName) ?? 0) + 1);
    return counts;
  };
  const beforeTags = tagCounts(before);
  const afterTags = tagCounts(after);
  const score = (b: InlineSegment, a: InlineSegment) => {
    if (!b.tagName || b.tagName !== a.tagName) return 0;
    if (b.text === a.text) return 2;
    return beforeTags.get(b.tagName) === 1 && afterTags.get(a.tagName) === 1 ? 1 : 0;
  };
  const suffix = Array.from({ length: before.length + 1 }, () =>
    Array<number>(after.length + 1).fill(0),
  );
  for (let i = before.length - 1; i >= 0; i--)
    for (let j = after.length - 1; j >= 0; j--)
      suffix[i][j] = score(before[i], after[j])
        ? score(before[i], after[j]) + suffix[i + 1][j + 1]
        : Math.max(suffix[i + 1][j], suffix[i][j + 1]);
  const prefix = Array.from({ length: before.length + 1 }, () =>
    Array<number>(after.length + 1).fill(0),
  );
  for (let i = 1; i <= before.length; i++)
    for (let j = 1; j <= after.length; j++)
      prefix[i][j] = score(before[i - 1], after[j - 1])
        ? score(before[i - 1], after[j - 1]) + prefix[i - 1][j - 1]
        : Math.max(prefix[i - 1][j], prefix[i][j - 1]);
  const correspondenceScore = suffix[0][0];
  const candidates: Array<[number, number]> = [];
  for (let i = 0; i < before.length; i++)
    for (let j = 0; j < after.length; j++)
      if (
        score(before[i], after[j]) &&
        prefix[i][j] + score(before[i], after[j]) + suffix[i + 1][j + 1] === correspondenceScore
      )
        candidates.push([i, j]);
  const seenBefore = new Set<number>();
  const seenAfter = new Set<number>();
  for (const [i, j] of candidates) {
    if (seenBefore.has(i) || seenAfter.has(j)) return null;
    seenBefore.add(i);
    seenAfter.add(j);
  }
  const pairs = candidates.sort((left, right) => left[0] - right[0]);
  if (pairs.some((pair, index) => index > 0 && pairs[index - 1][1] >= pair[1])) return null;

  const patches: HtmlSourcePatch[] = [];
  const patchGap = (
    beforeStart: number,
    beforeEnd: number,
    afterStart: number,
    afterEnd: number,
    insertion: number,
  ): boolean => {
    const beforeGap = before.slice(beforeStart, beforeEnd);
    const afterGap = after.slice(afterStart, afterEnd);
    // A naked insertion/deletion at this level is a genuine structural edit. We cannot prove its
    // intended owner from a lossy visual fragment, so leave the caller on its explicit fallback.
    if (beforeGap.length === 0 || afterGap.length === 0)
      return beforeGap.length === 0 && afterGap.length === 0;
    const range = beforeGap.length
      ? {
          start: sourceOffset + beforeGap[0].range.start,
          end: sourceOffset + beforeGap[beforeGap.length - 1].range.end,
        }
      : { start: sourceOffset + insertion, end: sourceOffset + insertion };
    patches.push(
      patch(range, source.slice(range.start, range.end), sliceSegments(afterHtml, afterGap)),
    );
    return true;
  };
  let prevBefore = 0;
  let prevAfter = 0;
  for (const [matchedBefore, matchedAfter] of pairs) {
    const insertion = before[matchedBefore]?.range.start ?? ownerBefore.end;
    if (!patchGap(prevBefore, matchedBefore, prevAfter, matchedAfter, insertion)) return null;
    const stable = patchSegment(
      source,
      before[matchedBefore],
      after[matchedAfter],
      sourceOffset,
      afterHtml,
    );
    if (!stable) return null;
    patches.push(...stable);
    prevBefore = matchedBefore + 1;
    prevAfter = matchedAfter + 1;
  }
  const tailInsertion = before.length ? before[before.length - 1].range.end : ownerBefore.end;
  if (!patchGap(prevBefore, before.length, prevAfter, after.length, tailInsertion)) return null;
  return patches;
}

function patchSegment(
  source: string,
  before: InlineSegment,
  after: InlineSegment,
  sourceOffset: number,
  afterHtml: string,
): HtmlSourcePatch[] | null {
  if (before.tagName !== after.tagName) return null;
  if (before.tagName && after.tagName && before.innerRange && after.innerRange) {
    // Reconcile content even if decoded text is equal: serialisers can add/remove marks without
    // changing characters. Source tags stay completely untouched.
    const stylePatches = patchTextStyle(source, before, after, sourceOffset, afterHtml);
    const innerPatches = patchSegments(
      source,
      before.children,
      after.children,
      before.innerRange,
      sourceOffset,
      afterHtml,
    );
    return innerPatches ? [...stylePatches, ...innerPatches] : null;
  }
  if (before.text === after.text) return [];
  const range = { start: sourceOffset + before.range.start, end: sourceOffset + before.range.end };
  return [
    patch(
      range,
      source.slice(range.start, range.end),
      afterHtml.slice(after.range.start, after.range.end),
    ),
  ];
}

/**
 * Plan the narrowest patch set for a block-editor "Done" commit: segment the
 * ORIGINAL inner HTML and freshly reserialized inner HTML into source-backed ordered
 * children. Corresponding authored wrappers keep exact start/end-tag bytes while
 * descendant text or markup changes patch their inner content. Unchanged siblings keep
 * exact attributes, quoting, entities, & spacing even when visual output omits them.
 *
 * Returns null when the top-level shape cannot be matched 1:1 (a genuine
 * structural edit — inserted/removed/reordered top-level nodes, or content that
 * failed to parse with concrete locations): the caller must escalate to
 * whole-range fragment regeneration, since narrow mapping is not sound there.
 */
export function planInlineTextReplace(
  source: string,
  innerRange: HtmlSourceRange,
  newInnerHtml: string,
): HtmlSourcePatch[] | null {
  const originalInner = source.slice(innerRange.start, innerRange.end);
  const before = topLevelSegments(originalInner);
  const after = topLevelSegments(newInnerHtml);
  if (!before || !after) return null;
  return patchSegments(source, before, after, innerRange, innerRange.start, newInnerHtml);
}

// ── Lists ────────────────────────────────────────────────────────────────────

function isListTag(tag: string): boolean {
  return tag === "ul" || tag === "ol";
}

/** Insert an empty list item before or after the anchor item. */
export function listInsertItemPlan(
  source: string,
  listRange: HtmlSourceRange,
  anchorItemRange: HtmlSourceRange,
  position: "before" | "after",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const list = locateElement(source, listRange);
  if (!list || !isListTag(list.tagName))
    throw new HtmlOperationError("target-unresolved", "List target does not resolve in source.");
  const anchor = locateElement(source, anchorItemRange);
  if (!anchor || anchor.tagName !== "li")
    throw new HtmlOperationError("target-unresolved", "Anchor item does not resolve in source.");
  const insertion = position === "after" ? anchor.range.end : anchor.range.start;
  return {
    operation: "listInsertItem",
    expectedRevision,
    mutationBoundary: { ...listRange },
    impactBoundary: { ...listRange },
    patches: [patch({ start: insertion, end: insertion }, "", "<li></li>")],
  };
}

/** Remove one list item (single-patch element removal). */
export function listDeleteItemPlan(
  source: string,
  listRange: HtmlSourceRange,
  anchorItemRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const list = locateElement(source, listRange);
  if (!list || !isListTag(list.tagName))
    throw new HtmlOperationError("target-unresolved", "List target does not resolve in source.");
  const anchor = locateElement(source, anchorItemRange);
  if (!anchor || anchor.tagName !== "li")
    throw new HtmlOperationError("target-unresolved", "Anchor item does not resolve in source.");
  return {
    operation: "listDeleteItem",
    expectedRevision,
    mutationBoundary: { ...listRange },
    impactBoundary: { ...listRange },
    patches: [patch(anchor.range, source.slice(anchor.range.start, anchor.range.end), "")],
  };
}

// ── Tables ───────────────────────────────────────────────────────────────────

function cellsOfRow(source: string, row: HtmlElementLocation): HtmlElementLocation[] {
  return ownedDescendants(source, row.range, ["td", "th"], "tr");
}

function cellCount(row: HtmlElementLocation, source: string): number {
  return cellsOfRow(source, row).length;
}

/**
 * A table grid slot: the authored cell owning one grid column in one row.
 * `covered` is true when the slot is a rowspan continuation from an earlier row
 * and therefore has NO authored cell of its own in this row.
 */
interface GridSlot {
  cell: HtmlElementLocation;
  gridStart: number;
  gridEnd: number;
  covered: boolean;
}

interface TableGridRow {
  row: HtmlElementLocation;
  cells: Array<{ cell: HtmlElementLocation; gridStart: number; gridEnd: number }>;
}

interface TableGrid {
  rows: TableGridRow[];
  /** slots[rowIndex] maps grid column → owning slot (authored or rowspan-covered). */
  slots: Array<Map<number, GridSlot>>;
  columnCount: number;
}

function readSpanAttr(
  source: string,
  cell: HtmlElementLocation,
  name: "colspan" | "rowspan",
): number {
  const valueRange = cell.attrValues[name];
  if (!valueRange) return 1;
  const n = Number.parseInt(source.slice(valueRange.start, valueRange.end), 10);
  // Clamp to the HTML limit: an authored `colspan="999999999"` would otherwise make
  // the grid allocate ~1e9 slots and hang the renderer on any column operation.
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 1000) : 1;
}

/**
 * Build the HTML table grid: expand each authored cell by its colspan and carry
 * rowspan occupancy down to following rows, so a cell maps to a grid-column
 * RANGE rather than a positional ordinal. Column surgery then resolves the
 * anchor to its grid column and finds the cell occupying that SAME column in
 * every row, instead of assuming cell[i] means column i.
 */
function buildTableGrid(
  source: string,
  tableRange: HtmlSourceRange,
  table: HtmlElementLocation,
): TableGrid {
  const rows = rowsOfTable(source, tableRange, table);
  const slots: Array<Map<number, GridSlot>> = [];
  const gridRows: TableGridRow[] = [];
  let columnCount = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const cells = cellsOfRow(source, row);
    let rowMap = slots[r];
    if (!rowMap) {
      rowMap = new Map<number, GridSlot>();
      slots[r] = rowMap;
    }
    const rowCells: TableGridRow["cells"] = [];
    let col = 0;
    for (const cell of cells) {
      while (rowMap.has(col)) col++; // skip columns covered by a rowspan from above
      const colspan = readSpanAttr(source, cell, "colspan");
      const rowspan = readSpanAttr(source, cell, "rowspan");
      const gridStart = col;
      const gridEnd = col + colspan;
      for (let c = col; c < gridEnd; c++)
        rowMap.set(c, { cell, gridStart, gridEnd, covered: false });
      for (let k = 1; k < rowspan; k++) {
        const targetRow = r + k;
        if (targetRow >= rows.length) break;
        let targetMap = slots[targetRow];
        if (!targetMap) {
          targetMap = new Map<number, GridSlot>();
          slots[targetRow] = targetMap;
        }
        for (let c = col; c < gridEnd; c++)
          targetMap.set(c, { cell, gridStart, gridEnd, covered: true });
      }
      rowCells.push({ cell, gridStart, gridEnd });
      col = gridEnd;
    }
    gridRows.push({ row, cells: rowCells });
    columnCount = Math.max(columnCount, col);
  }
  return { rows: gridRows, slots, columnCount };
}

function anchorGridPosition(
  grid: TableGrid,
  anchorCell: HtmlElementLocation,
): { gridStart: number; gridEnd: number } | null {
  for (const gridRow of grid.rows) {
    const found = gridRow.cells.find((c) => c.cell.range.start === anchorCell.range.start);
    if (found) return { gridStart: found.gridStart, gridEnd: found.gridEnd };
  }
  return null;
}

/**
 * Authored rows whose NEAREST table ancestor is the target table. Column surgery must never reach
 * into a nested table: `descendantElements` walks everything inside the outer range, so without
 * this filter a column insert/delete would also add/remove cells in every nested table.
 */
function rowsOfTable(
  source: string,
  tableRange: HtmlSourceRange,
  _table: HtmlElementLocation,
): HtmlElementLocation[] {
  return ownedDescendants(source, tableRange, ["tr"], "table");
}

/** Insert one row (matching the anchor row's column count) before/after the anchor row. */
export function tableInsertRowPlan(
  source: string,
  tableRange: HtmlSourceRange,
  anchorRowRange: HtmlSourceRange,
  position: "before" | "after",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const table = locateElement(source, tableRange);
  if (!table || table.tagName !== "table")
    throw new HtmlOperationError("target-unresolved", "Table target does not resolve in source.");
  const anchor = locateElement(source, anchorRowRange);
  if (!anchor || anchor.tagName !== "tr")
    throw new HtmlOperationError("target-unresolved", "Anchor row does not resolve in source.");
  const grid = buildTableGrid(source, tableRange, table);
  // Use the grid's full column count (spans expanded), not the anchor row's authored
  // cell count, so the inserted row is never ragged against a spanned table.
  const columns = Math.max(1, grid.columnCount || cellCount(anchor, source));
  const cells = Array.from({ length: columns }, () => "<td></td>").join("");
  const insertion = position === "after" ? anchor.range.end : anchor.range.start;
  return {
    operation: "tableInsertRow",
    expectedRevision,
    mutationBoundary: { ...tableRange },
    impactBoundary: { ...tableRange },
    patches: [patch({ start: insertion, end: insertion }, "", `<tr>${cells}</tr>`)],
  };
}

/**
 * Insert one column: for EVERY authored row, insert a cell at the anchor column
 * index. One insertion per row — the multi-patch plan preserves all other bytes.
 */
export function tableInsertColumnPlan(
  source: string,
  tableRange: HtmlSourceRange,
  anchorCellRange: HtmlSourceRange,
  position: "before" | "after",
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const table = locateElement(source, tableRange);
  if (!table || table.tagName !== "table")
    throw new HtmlOperationError("target-unresolved", "Table target does not resolve in source.");
  const anchorCell = locateElement(source, anchorCellRange);
  if (!anchorCell || (anchorCell.tagName !== "td" && anchorCell.tagName !== "th"))
    throw new HtmlOperationError("target-unresolved", "Anchor cell does not resolve in source.");

  const grid = buildTableGrid(source, tableRange, table);
  if (grid.rows.length === 0)
    throw new HtmlOperationError("target-unresolved", "Table has no authored rows.");
  const anchor = anchorGridPosition(grid, anchorCell);
  if (!anchor)
    throw new HtmlOperationError("target-unresolved", "Anchor cell is not in a row of the table.");

  // Insert after the anchor's full grid span (or before its start), never clamp an
  // out-of-range column to a neighbouring cell.
  const target = position === "after" ? anchor.gridEnd : anchor.gridStart;

  const cellTag = anchorCell.tagName;
  const patches: HtmlSourcePatch[] = [];
  for (const gridRow of grid.rows) {
    const pivot =
      position === "after"
        ? gridRow.cells.find((c) => c.gridEnd === target)
        : gridRow.cells.find((c) => c.gridStart === target);
    if (!pivot)
      throw new HtmlOperationError(
        "ambiguous",
        "Column insert would split a spanned or short row; refusing.",
      );
    const insertion = position === "after" ? pivot.cell.range.end : pivot.cell.range.start;
    patches.push(patch({ start: insertion, end: insertion }, "", `<${cellTag}></${cellTag}>`));
  }
  if (patches.length === 0)
    throw new HtmlOperationError("target-unresolved", "No row could host the new column.");
  return {
    operation: "tableInsertColumn",
    expectedRevision,
    mutationBoundary: { ...tableRange },
    impactBoundary: { ...tableRange },
    patches,
  };
}

/** Remove one row (single-patch element removal). */
export function tableDeleteRowPlan(
  source: string,
  tableRange: HtmlSourceRange,
  anchorRowRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const table = locateElement(source, tableRange);
  if (!table || table.tagName !== "table")
    throw new HtmlOperationError("target-unresolved", "Table target does not resolve in source.");
  const anchor = locateElement(source, anchorRowRange);
  if (!anchor || anchor.tagName !== "tr")
    throw new HtmlOperationError("target-unresolved", "Anchor row does not resolve in source.");

  const grid = buildTableGrid(source, tableRange, table);
  const rowIndex = grid.rows.findIndex((gridRow) => gridRow.row.range.start === anchor.range.start);
  if (rowIndex === -1)
    throw new HtmlOperationError("target-unresolved", "Anchor row is not in the target table.");

  // Refuse when deleting this row would orphan a rowspan: either a cell authored in
  // this row spans DOWN into rows below, or a cell from an earlier row spans INTO
  // this row (this row's slot map holds a `covered` continuation).
  const rowspansIntoBelow = grid.rows[rowIndex].cells.some(
    (c) => readSpanAttr(source, c.cell, "rowspan") > 1,
  );
  const coveredByAbove = Array.from(grid.slots[rowIndex]?.values() ?? []).some(
    (slot) => slot.covered,
  );
  if (rowspansIntoBelow || coveredByAbove)
    throw new HtmlOperationError("ambiguous", "Row delete would orphan a rowspan; refusing.");

  return {
    operation: "tableDeleteRow",
    expectedRevision,
    mutationBoundary: { ...tableRange },
    impactBoundary: { ...tableRange },
    patches: [patch(anchor.range, source.slice(anchor.range.start, anchor.range.end), "")],
  };
}

/** Remove one column: delete every row's cell at the anchor column index. */
export function tableDeleteColumnPlan(
  source: string,
  tableRange: HtmlSourceRange,
  anchorCellRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const table = locateElement(source, tableRange);
  if (!table || table.tagName !== "table")
    throw new HtmlOperationError("target-unresolved", "Table target does not resolve in source.");
  const anchorCell = locateElement(source, anchorCellRange);
  if (!anchorCell || (anchorCell.tagName !== "td" && anchorCell.tagName !== "th"))
    throw new HtmlOperationError("target-unresolved", "Anchor cell does not resolve in source.");

  const grid = buildTableGrid(source, tableRange, table);
  const anchor = anchorGridPosition(grid, anchorCell);
  if (!anchor)
    throw new HtmlOperationError("target-unresolved", "Anchor cell is not in a row of the table.");
  if (anchor.gridEnd - anchor.gridStart !== 1)
    throw new HtmlOperationError(
      "ambiguous",
      "Cannot delete a column from a colspan cell; refusing.",
    );

  const target = anchor.gridStart;
  const patches: HtmlSourcePatch[] = [];
  for (let r = 0; r < grid.rows.length; r++) {
    const slot = grid.slots[r].get(target);
    if (!slot || slot.covered)
      throw new HtmlOperationError(
        "ambiguous",
        "Column delete would leave a short or rowspan-covered row; refusing.",
      );
    if (slot.gridEnd - slot.gridStart !== 1)
      throw new HtmlOperationError(
        "ambiguous",
        "Column delete would split a colspan cell; refusing.",
      );
    patches.push(
      patch(slot.cell.range, source.slice(slot.cell.range.start, slot.cell.range.end), ""),
    );
  }
  return {
    operation: "tableDeleteColumn",
    expectedRevision,
    mutationBoundary: { ...tableRange },
    impactBoundary: { ...tableRange },
    patches,
  };
}

// ── Structural contexts: tables and lists (Stage 6 properties surface) ───────

export type StructuralSurface = "table" | "list";
export type StructuralAction =
  | "insertRow"
  | "deleteRow"
  | "insertColumn"
  | "deleteColumn"
  | "insertItem"
  | "deleteItem";

export interface TableCellContext {
  table: HtmlElementLocation;
  row: HtmlElementLocation;
  cell: HtmlElementLocation;
}

export interface ListItemContext {
  list: HtmlElementLocation;
  item: HtmlElementLocation;
}

/** The closest authored ancestor element (strictly) containing `range` and matching `predicate`. */
function containingAncestor(
  source: string,
  range: HtmlSourceRange,
  predicate: (tag: string) => boolean,
): HtmlElementLocation | null {
  let best: HtmlElementLocation | null = null;
  let bestSpan = Infinity;
  for (const { location } of allLocations(source).nodes) {
    const { start, end } = location.range;
    const strictlyContains =
      start <= range.start && end >= range.end && (start < range.start || end > range.end);
    if (!strictlyContains || !predicate(location.tagName)) continue;
    const span = end - start;
    if (span < bestSpan) {
      best = location;
      bestSpan = span;
    }
  }
  return best;
}

/** Resolve the table + row that own a given cell (deepest matching ancestor). */
export function resolveTableCellContext(
  source: string,
  cellRange: HtmlSourceRange,
): TableCellContext | null {
  const cell = locateElement(source, cellRange);
  if (!cell || (cell.tagName !== "td" && cell.tagName !== "th")) return null;
  const row = containingAncestor(source, cellRange, (tag) => tag === "tr");
  const table = containingAncestor(source, cellRange, (tag) => tag === "table");
  if (!row || !table) return null;
  if (!(row.range.start >= table.range.start && row.range.end <= table.range.end)) return null;
  return { table, row, cell };
}

/** Resolve the list that owns a given list item. */
export function resolveListItemContext(
  source: string,
  itemRange: HtmlSourceRange,
): ListItemContext | null {
  const item = locateElement(source, itemRange);
  if (!item || item.tagName !== "li") return null;
  const list = containingAncestor(source, itemRange, (tag) => tag === "ul" || tag === "ol");
  if (!list) return null;
  return { list, item };
}

/**
 * Plan one contextual structural operation for the block under edit: row/column
 * add+delete for table cells, item add+delete for list items. Insertions happen
 * below the anchor row / right of the anchor column / below the anchor item;
 * every operation is one atomic transaction with the surrounding structure as
 * its boundary.
 */
export function planStructuralOp(
  source: string,
  surface: StructuralSurface,
  action: StructuralAction,
  anchorRange: HtmlSourceRange,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  if (surface === "table") {
    const ctx = resolveTableCellContext(source, anchorRange);
    if (!ctx)
      throw new HtmlOperationError("target-unresolved", "No table context resolves the cell.");
    switch (action) {
      case "insertRow":
        return tableInsertRowPlan(
          source,
          ctx.table.range,
          ctx.row.range,
          "after",
          expectedRevision,
        );
      case "deleteRow":
        return tableDeleteRowPlan(source, ctx.table.range, ctx.row.range, expectedRevision);
      case "insertColumn":
        return tableInsertColumnPlan(
          source,
          ctx.table.range,
          ctx.cell.range,
          "after",
          expectedRevision,
        );
      case "deleteColumn":
        return tableDeleteColumnPlan(source, ctx.table.range, ctx.cell.range, expectedRevision);
      default:
        throw new HtmlOperationError(
          "incompatible",
          `Action ${action} does not apply to a table surface.`,
        );
    }
  }
  const ctx = resolveListItemContext(source, anchorRange);
  if (!ctx) throw new HtmlOperationError("target-unresolved", "No list context resolves the item.");
  switch (action) {
    case "insertItem":
      return listInsertItemPlan(source, ctx.list.range, ctx.item.range, "after", expectedRevision);
    case "deleteItem":
      return listDeleteItemPlan(source, ctx.list.range, ctx.item.range, expectedRevision);
    default:
      throw new HtmlOperationError(
        "incompatible",
        `Action ${action} does not apply to a list surface.`,
      );
  }
}

// ── Safe-block target resolver (Stage 2 entry point) ─────────────────────────

export type SafeBlockOperation = "renameBlock";

/**
 * Resolve an operation against the current Safe block match (the rendered-pane
 * locator, re-resolved by `resolveSafeBlockTarget`). Rendered events stay hints;
 * the plan is always computed from current canonical source.
 */
export function resolvePlanForSafeMatch(
  source: string,
  match: HtmlSafeBlockMatch,
  operation: SafeBlockOperation,
  args: { newTag?: string; expectedRevision: HtmlRevision },
): HtmlMutationPlan {
  switch (operation) {
    case "renameBlock":
      if (!args.newTag)
        throw new HtmlOperationError("incompatible", "renameBlock needs a target tag.");
      return renameBlockPlan(source, match.range, args.newTag, args.expectedRevision);
    default:
      throw new HtmlOperationError("unsupported", `Unsupported operation ${operation}.`);
  }
}
