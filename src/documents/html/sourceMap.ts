import * as parse5 from "parse5";

export interface SourceRange {
  start: number;
  end: number;
}

export interface HtmlInspectTarget {
  text: string;
  selectedText?: string;
  tagName?: string;
  id?: string;
  classNames?: string[];
  href?: string;
  src?: string;
}

export interface TaggedRange extends SourceRange {
  text: string;
  normalizedText: string;
  tagName?: string;
  id?: string;
  classNames: string[];
}

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const SKIP_TEXT_TAGS = new Set(["script", "style", "noscript", "template"]);

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function decodeHtmlEntities(value: string): string {
  if (!/[&]/.test(value)) return value;
  if (typeof document !== "undefined") {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value;
    return textarea.value;
  }
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

// ── parse5-based core ────────────────────────────────────────────────────────

interface Parse5Location {
  startOffset: number;
  endOffset: number;
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
  startTag?: Parse5Location;
  endTag?: Parse5Location;
  attrs?: Record<string, Parse5Location>;
}

function locToRange(loc: Parse5Location | undefined | null): SourceRange | null {
  if (!loc || typeof loc.startOffset !== "number" || typeof loc.endOffset !== "number") return null;
  return { start: loc.startOffset, end: loc.endOffset };
}

/**
 * Parse HTML with parse5 and return the document tree with locations.
 * This is the direct parse5 foundation for all source maps — never regex.
 */
export function parseHtmlTree(source: string): any {
  // sourceCodeLocationInfo must be true to get byte-precise offsets.
  return parse5.parse(source, { sourceCodeLocationInfo: true } as any);
}

export function parseHtmlFragmentForBody(bodyInnerHtml: string): any {
  return parse5.parseFragment(bodyInnerHtml, { sourceCodeLocationInfo: true } as any);
}

// ── TaggedRange inspect map (parse5-backed, replaces regex) ─────────────────

export function parseAndMapSource(source: string): TaggedRange[] {
  // Use parse5's precise offsets instead of regex tokenization.
  // Falls back to empty on parse failure (malformed -> source-only fallback upstream).
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return [];
  }
  const ranges: TaggedRange[] = [];
  // Walk parse5 tree, maintaining element ancestor stack for tagName/id/class context.
  const walk = (
    node: any,
    stack: Array<{ tagName: string; id?: string; classNames: string[] }>,
  ) => {
    if (!node) return;
    const name: string = node.nodeName;
    if (name === "#text") {
      const loc: Parse5Location | undefined = node.sourceCodeLocation;
      if (!loc) return;
      const start = loc.startOffset;
      const end = loc.endOffset;
      if (end <= start) return;
      // Skip text inside script/style/noscript/template — same contract as before.
      if (stack.some((ctx) => SKIP_TEXT_TAGS.has(ctx.tagName))) return;
      const raw = source.slice(start, end);
      const decoded = decodeHtmlEntities(raw);
      const normalized = normalizeText(decoded);
      if (!normalized) return;
      const ctx = stack[stack.length - 1];
      ranges.push({
        start,
        end,
        text: decoded,
        normalizedText: normalized,
        tagName: ctx?.tagName,
        id: ctx?.id,
        classNames: ctx?.classNames ?? [],
      });
      return;
    }
    if (name === "#comment" || name === "#documentType") return;
    // Element or document: recurse into children
    const children: any[] = node.childNodes ?? [];
    // Push context for this element before visiting children.
    let pushed = false;
    const tag: string | null = node.tagName ? String(node.tagName).toLowerCase() : null;
    if (tag) {
      const attrs: Array<{ name: string; value: string }> = node.attrs ?? [];
      const id = attrs.find((a) => a.name === "id")?.value;
      const classAttr = attrs.find((a) => a.name === "class")?.value ?? "";
      const classNames = classAttr.split(/\s+/).filter(Boolean);
      // Void elements have no closing tag and should not contribute to stack for descendants
      // (they also have no childNodes, but keep the invariant).
      if (!VOID_TAGS.has(tag)) {
        stack.push({ tagName: tag, id, classNames });
        pushed = true;
      } else if (attrs.length) {
        // For void elements we still track the element itself for completeness, but we don't
        // keep it on stack because it cannot contain text children. No push needed.
      }
    }
    for (const child of children) walk(child, stack);
    if (pushed) stack.pop();
  };
  // Document node may contain "#documentType" + html element.
  walk(doc, []);
  return ranges;
}

function overlapCount(a: string[], b: string[] = []): number {
  const set = new Set(a);
  return b.filter((value) => set.has(value)).length;
}

export function findSourceRange(
  ranges: TaggedRange[],
  target: HtmlInspectTarget,
): SourceRange | null {
  const needle = normalizeText(decodeHtmlEntities(target.text || "")).toLowerCase();
  const targetClasses = target.classNames ?? [];
  const candidates = ranges
    .map((range) => {
      let score = 0;
      if (needle) {
        const rangeNorm = normalizeText(decodeHtmlEntities(range.normalizedText)).toLowerCase();
        if (rangeNorm.includes(needle)) {
          score += 10;
          if (rangeNorm === needle) score += 30;
        }
      }
      if (target.id && range.id === target.id) score += 50;
      if (target.tagName && range.tagName === target.tagName.toLowerCase()) score += 8;
      score += overlapCount(range.classNames, targetClasses) * 6;
      return score > 0 ? { range, score } : null;
    })
    .filter((value): value is { range: TaggedRange; score: number } => !!value)
    .sort((a, b) => b.score - a.score || a.range.start - b.range.start);

  const best = candidates[0]?.range;
  if (!best) return null;
  const trimmed = (target.text || "").trim();
  if (trimmed) {
    const raw = best.text;
    const exactIndex = raw.indexOf(trimmed);
    if (exactIndex >= 0)
      return { start: best.start + exactIndex, end: best.start + exactIndex + trimmed.length };
    const lowerIndex = raw.toLowerCase().indexOf(trimmed.toLowerCase());
    if (lowerIndex >= 0)
      return { start: best.start + lowerIndex, end: best.start + lowerIndex + trimmed.length };
  }
  return { start: best.start, end: best.end };
}

// ── Shell / body separation (locked shell vs editable body) ─────────────────

/**
 * Precise locations for the document shell vs editable body.
 * Shell = doctype + html/head and their tags + body open/close tags.
 * Body inner = bytes between <body> and </body> (or the synthetic fallback).
 * All offsets are parse5 sourceCodeLocation offsets — never synthesized.
 */
export interface HtmlShellInfo {
  doctype: SourceRange | null;
  htmlOpen: SourceRange | null;
  htmlClose: SourceRange | null;
  head: SourceRange | null;
  headOpen: SourceRange | null;
  headClose: SourceRange | null;
  body: SourceRange | null;
  bodyOpen: SourceRange | null;
  bodyClose: SourceRange | null;
  bodyInner: SourceRange;
}

export interface HtmlNodeLocation {
  tagName: string;
  range: SourceRange;
  startTag: SourceRange | null;
  endTag: SourceRange | null;
  attrs: Record<string, SourceRange>;
}

function findChildByTag(parent: any, tag: string): any | null {
  const children: any[] = parent.childNodes ?? [];
  return children.find((c) => c.tagName && String(c.tagName).toLowerCase() === tag) ?? null;
}

export function buildHtmlShellInfo(source: string): HtmlShellInfo {
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return {
      doctype: null,
      htmlOpen: null,
      htmlClose: null,
      head: null,
      headOpen: null,
      headClose: null,
      body: null,
      bodyOpen: null,
      bodyClose: null,
      bodyInner: { start: 0, end: source.length },
    };
  }
  const locOf = (node: any): Parse5Location | null => node?.sourceCodeLocation ?? null;
  // Doctype: first child that is #documentType
  const doctypeNode: any = (doc.childNodes ?? []).find((n: any) => n.nodeName === "#documentType");
  const doctype = locToRange(locOf(doctypeNode) as any);

  const htmlEl = findChildByTag(doc, "html");
  const htmlLoc: Parse5Location | null = locOf(htmlEl);
  const htmlOpen = htmlLoc?.startTag ? locToRange(htmlLoc.startTag) : null;
  const htmlClose = htmlLoc?.endTag ? locToRange(htmlLoc.endTag) : null;

  const headEl = htmlEl ? findChildByTag(htmlEl, "head") : null;
  const headLoc: Parse5Location | null = locOf(headEl);
  const head = headLoc ? locToRange(headLoc) : null;
  const headOpen = headLoc?.startTag ? locToRange(headLoc.startTag) : null;
  const headClose = headLoc?.endTag ? locToRange(headLoc.endTag) : null;

  const bodyEl = htmlEl ? findChildByTag(htmlEl, "body") : null;
  const bodyLoc: Parse5Location | null = locOf(bodyEl);
  const body = bodyLoc ? locToRange(bodyLoc) : null;
  const bodyOpen = bodyLoc?.startTag ? locToRange(bodyLoc.startTag) : null;
  const bodyClose = bodyLoc?.endTag ? locToRange(bodyLoc.endTag) : null;

  // Body inner: bytes strictly between <body> and </body>
  let bodyInner: SourceRange;
  if (bodyOpen && bodyClose) {
    bodyInner = { start: bodyOpen.end, end: bodyClose.start };
  } else if (bodyOpen && body) {
    // No explicit close (e.g. fragmented source) — inner runs to body end
    bodyInner = { start: bodyOpen.end, end: body.end };
  } else if (body && bodyOpen == null) {
    // Synthesized body (parse5 added one because source had no explicit <body>).
    // Then the whole source is treated as body inner — shell is synthetic and not in source.
    // Detect by bodyLoc being null-ish or bodyOpen null while html exists.
    // Fallback: if head exists, start after headClose, else after htmlOpen/doctype.
    const afterHead = headClose?.end ?? head?.end ?? htmlOpen?.end ?? doctype?.end ?? 0;
    const beforeHtmlClose = htmlClose?.start ?? source.length;
    bodyInner = { start: afterHead, end: beforeHtmlClose };
    // Trim leading/trailing whitespace-only? Keep as-is; caller slices source.
  } else {
    bodyInner = { start: 0, end: source.length };
  }

  // Clamp to source bounds
  bodyInner.start = Math.max(0, Math.min(source.length, bodyInner.start));
  bodyInner.end = Math.max(bodyInner.start, Math.min(source.length, bodyInner.end));

  return {
    doctype,
    htmlOpen,
    htmlClose,
    head,
    headOpen,
    headClose,
    body,
    bodyOpen,
    bodyClose,
    bodyInner,
  };
}

export function getBodyInnerHtml(source: string): {
  html: string;
  range: SourceRange;
  shell: HtmlShellInfo;
} {
  const shell = buildHtmlShellInfo(source);
  return {
    html: source.slice(shell.bodyInner.start, shell.bodyInner.end),
    range: shell.bodyInner,
    shell,
  };
}

/**
 * Map of body-direct children with precise start/end tag ranges.
 * Used by htmlSourcePatch to serialize smallest supported enclosing node.
 */
export function getBodyChildrenLocations(source: string): HtmlNodeLocation[] {
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return [];
  }
  const htmlEl = findChildByTag(doc, "html");
  const bodyEl = htmlEl ? findChildByTag(htmlEl, "body") : null;
  if (!bodyEl) return [];
  const children: any[] = bodyEl.childNodes ?? [];
  const out: HtmlNodeLocation[] = [];
  for (const child of children) {
    if (!child.tagName) continue; // text/comment nodes not emitted here
    const loc: Parse5Location | null = child.sourceCodeLocation ?? null;
    if (!loc) continue;
    const range = locToRange(loc);
    if (!range) continue;
    const startTag = loc.startTag ? locToRange(loc.startTag) : null;
    const endTag = loc.endTag ? locToRange(loc.endTag) : null;
    const attrs: Record<string, SourceRange> = {};
    if (loc.attrs) {
      for (const [k, v] of Object.entries(loc.attrs)) {
        const r = locToRange(v as any);
        if (r) attrs[k] = r;
      }
    }
    out.push({ tagName: String(child.tagName).toLowerCase(), range, startTag, endTag, attrs });
  }
  return out;
}

/**
 * Get location of a specific attribute value (without quotes) if parse5 exposed it.
 * parse5's attr location includes the whole `name="value"`; we narrow to the value slice.
 */
export function getAttributeValueRange(
  source: string,
  tagName: string,
  attrName: string,
  occurrenceIndex = 0,
): SourceRange | null {
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return null;
  }
  const nodes: any[] = [];
  const collect = (n: any) => {
    if (n.tagName && String(n.tagName).toLowerCase() === tagName) nodes.push(n);
    for (const c of n.childNodes ?? []) collect(c);
  };
  collect(doc);
  const node = nodes[occurrenceIndex];
  if (!node) return null;
  const loc: Parse5Location | null = node.sourceCodeLocation ?? null;
  const attrLoc = loc?.attrs?.[attrName];
  if (!attrLoc) return null;
  const whole = locToRange(attrLoc);
  if (!whole) return null;
  // Try to narrow to quoted value part: locate first quote inside the attr slice.
  const raw = source.slice(whole.start, whole.end);
  const eq = raw.indexOf("=");
  if (eq === -1) return whole;
  let vStart = whole.start + eq + 1;
  // skip spaces
  while (vStart < whole.end && /\s/.test(source[vStart] ?? "")) vStart++;
  const quote = source[vStart];
  if (quote === '"' || quote === "'") {
    const vEndQuote = source.indexOf(quote, vStart + 1);
    if (vEndQuote !== -1 && vEndQuote < whole.end) {
      return { start: vStart + 1, end: vEndQuote };
    }
  }
  // unquoted
  let vEnd = vStart;
  while (vEnd < whole.end && !/\s/.test(source[vEnd] ?? "") && source[vEnd] !== ">") vEnd++;
  return { start: vStart, end: vEnd };
}

/**
 * Collect precise text-node ranges inside body (excluding SKIP_TEXT_TAGS descendants).
 * Used to implement "plain-text edits patch exact text-node range".
 */
export function getBodyTextNodeRanges(source: string): SourceRange[] {
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return [];
  }
  const htmlEl = findChildByTag(doc, "html");
  const bodyEl = htmlEl ? findChildByTag(htmlEl, "body") : null;
  if (!bodyEl) return [];
  const out: SourceRange[] = [];
  const walk = (node: any, insideSkip: boolean) => {
    const tag: string | null = node.tagName ? String(node.tagName).toLowerCase() : null;
    const nowSkip = insideSkip || (tag != null && SKIP_TEXT_TAGS.has(tag));
    if (node.nodeName === "#text") {
      if (nowSkip) return;
      const loc: Parse5Location | undefined = node.sourceCodeLocation;
      if (!loc) return;
      const r = locToRange(loc);
      if (!r || r.end <= r.start) return;
      const raw = source.slice(r.start, r.end);
      if (!raw.trim()) return; // keep significant text only? For patch we include all non-whitespace-trim? Keep all for exact patching.
      out.push(r);
      return;
    }
    for (const c of node.childNodes ?? []) walk(c, nowSkip);
  };
  walk(bodyEl, false);
  return out;
}

/**
 * Body text locations retain source order + decoded text. Visual patching uses these locations
 * instead of searching rendered text, so duplicate labels cannot redirect an edit to another node.
 */
export interface HtmlTextNodeLocation extends SourceRange {
  text: string;
}

export function getBodyTextNodeLocations(source: string): HtmlTextNodeLocation[] {
  let doc: any;
  try {
    doc = parseHtmlTree(source);
  } catch {
    return [];
  }
  const htmlEl = findChildByTag(doc, "html");
  const bodyEl = htmlEl ? findChildByTag(htmlEl, "body") : null;
  if (!bodyEl) return [];
  const out: HtmlTextNodeLocation[] = [];
  const walk = (node: any, insideSkip: boolean) => {
    const tag: string | null = node.tagName ? String(node.tagName).toLowerCase() : null;
    const nowSkip = insideSkip || (tag != null && SKIP_TEXT_TAGS.has(tag));
    if (node.nodeName === "#text") {
      if (nowSkip) return;
      const range = locToRange(node.sourceCodeLocation);
      if (!range || range.end <= range.start) return;
      out.push({ ...range, text: decodeHtmlEntities(source.slice(range.start, range.end)) });
      return;
    }
    for (const child of node.childNodes ?? []) walk(child, nowSkip);
  };
  walk(bodyEl, false);
  return out;
}
