import { parseHtmlTree } from "./sourceMap";
import type { HtmlMutationPlan, HtmlSourcePatch, HtmlSourceRange, HtmlRevision } from "./htmlMutationEngine";
import type { HtmlSafeBlockMatch } from "./sourceMap";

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
  | "listInsertItem"
  | "listDeleteItem"
  | "tableInsertRow"
  | "tableDeleteRow"
  | "tableInsertColumn"
  | "tableDeleteColumn"
  | "imageReplace"
  | "deleteNode";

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
let locationCache: { source: string; nodes: LocatedNode[]; byRange: Map<string, LocatedNode> } | null =
  null;

function rangeKey(range: HtmlSourceRange): string {
  return `${range.start}:${range.end}`;
}

function allLocations(source: string): { nodes: LocatedNode[]; byRange: Map<string, LocatedNode> } {
  if (locationCache && locationCache.source === source)
    return { nodes: locationCache.nodes, byRange: locationCache.byRange };
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return { nodes: [], byRange: new Map() };
  }
  const nodes: LocatedNode[] = [];
  const byRange = new Map<string, LocatedNode>();
  const walk = (node: any, ancestors: HtmlElementLocation[]): void => {
    if (!node || typeof node !== "object") return;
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
function locationFromNode(source: string, found: any): HtmlElementLocation | null {
  const loc = found.sourceCodeLocation;
  const startTag = loc.startTag
    ? { start: loc.startTag.startOffset, end: loc.startTag.endOffset }
    : null;
  const endTag = loc.endTag
    ? { start: loc.endTag.startOffset, end: loc.endTag.endOffset }
    : null;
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
export function descendantElements(source: string, rootRange: HtmlSourceRange): HtmlElementLocation[] {
  return allLocations(source)
    .nodes.filter(
      (n) => n.location.range.start >= rootRange.start && n.location.range.end <= rootRange.end,
    )
    .map((n) => n.location);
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
  if (!el) throw new HtmlOperationError("target-unresolved", "Block target does not resolve in source.");
  if (!el.endTag) throw new HtmlOperationError("target-unresolved", "Block has no authored end tag.");
  if (el.tagName === tag) throw new HtmlOperationError("incompatible", "Block is already that tag.");
  // Avoid renaming into an incompatible content model inside a list/table cell.
  if (el.tagName === "li" && !["li", "p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tag))
    throw new HtmlOperationError("incompatible", `Cannot make a list item a <${tag}>.`);

  // `<p …>` — the tag name starts after the `<`; `</p>` — after the `</`. Expected slices are the
  // ACTUAL source bytes (parse5 normalizes the tag name to lowercase, so an authored <P> would
  // otherwise fail the exact-slice guard with a misleading stale error).
  const openRange = { start: el.startTag.start + 1, end: el.startTag.start + 1 + el.tagName.length };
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

/** Replace an attribute VALUE (quotes untouched) or insert the attribute into the start tag. */
export function setAttributePlan(
  source: string,
  target: HtmlSourceRange,
  attrName: string,
  newValue: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const el = locateElement(source, target);
  if (!el) throw new HtmlOperationError("target-unresolved", "Attribute target does not resolve in source.");
  const name = attrName.toLowerCase();
  const existing = el.attrValues[name];
  const patches: HtmlSourcePatch[] = [];
  if (existing) {
    patches.push(patch(existing, source.slice(existing.start, existing.end), newValue));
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
    patches: [patch(el.attrValues.src, source.slice(el.attrValues.src.start, el.attrValues.src.end), src)],
  };
}

// ── Wrap / unwrap ────────────────────────────────────────────────────────────

/** Wrap a range in `<tag>…</tag>` with two zero-width insertions. */
export function wrapPlan(
  _source: string,
  range: HtmlSourceRange,
  tag: string,
  expectedRevision: HtmlRevision,
): HtmlMutationPlan {
  const t = tag.trim().toLowerCase();
  if (!RENAMEABLE_TAGS.has(t) && !["ul", "ol", "table"].includes(t))
    throw new HtmlOperationError("unsupported", `Cannot wrap with <${tag}>.`);
  if (range.start >= range.end)
    throw new HtmlOperationError("target-unresolved", "Wrap range is empty.");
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
  if (!el) throw new HtmlOperationError("target-unresolved", "Unwrap target does not resolve in source.");
  if (!el.endTag) throw new HtmlOperationError("target-unresolved", "Container has no authored end tag.");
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
  if (!el) throw new HtmlOperationError("target-unresolved", "Delete target does not resolve in source.");
  return {
    operation: "deleteNode",
    expectedRevision,
    mutationBoundary: { ...elementRange },
    impactBoundary: { ...elementRange },
    patches: [patch(elementRange, source.slice(elementRange.start, elementRange.end), "")],
  };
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
  const columns = Math.max(1, cellCount(anchor, source));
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

  const rows = rowsOfTable(source, tableRange, table);
  if (rows.length === 0)
    throw new HtmlOperationError("target-unresolved", "Table has no authored rows.");

  // Column index of the anchor among its own row's cells.
  const row = rows.find((r) => anchorCell.range.start >= r.range.start && anchorCell.range.end <= r.range.end);
  if (!row) throw new HtmlOperationError("target-unresolved", "Anchor cell is not in a row of the table.");
  const rowCells = cellsOfRow(source, row);
  const colIndex = rowCells.findIndex((c) => c.range.start === anchorCell.range.start);
  if (colIndex < 0) throw new HtmlOperationError("target-unresolved", "Anchor cell not found in its row.");

  const cellTag = anchorCell.tagName;
  const patches: HtmlSourcePatch[] = [];
  for (const r of rows) {
    const cells = cellsOfRow(source, r);
    if (cells.length === 0) continue;
    const pivot = cells[Math.min(colIndex, cells.length - 1)]!;
    const insertion = position === "after" ? pivot.range.end : pivot.range.start;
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

  const rows = rowsOfTable(source, tableRange, table);
  const row = rows.find((r) => anchorCell.range.start >= r.range.start && anchorCell.range.end <= r.range.end);
  if (!row) throw new HtmlOperationError("target-unresolved", "Anchor cell is not in a row of the table.");
  const rowCells = cellsOfRow(source, row);
  const colIndex = rowCells.findIndex((c) => c.range.start === anchorCell.range.start);
  if (colIndex < 0) throw new HtmlOperationError("target-unresolved", "Anchor cell not found in its row.");

  const patches: HtmlSourcePatch[] = [];
  for (const r of rows) {
    const cells = cellsOfRow(source, r);
    const victim = cells[colIndex];
    if (victim) patches.push(patch(victim.range, source.slice(victim.range.start, victim.range.end), ""));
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
    const strictlyContains = start <= range.start && end >= range.end && (start < range.start || end > range.end);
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
        return tableInsertRowPlan(source, ctx.table.range, ctx.row.range, "after", expectedRevision);
      case "deleteRow":
        return tableDeleteRowPlan(source, ctx.table.range, ctx.row.range, expectedRevision);
      case "insertColumn":
        return tableInsertColumnPlan(source, ctx.table.range, ctx.cell.range, "after", expectedRevision);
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
  if (!ctx)
    throw new HtmlOperationError("target-unresolved", "No list context resolves the item.");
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
