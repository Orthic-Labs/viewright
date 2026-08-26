import {
  buildHtmlShellInfo,
  getAttributeValueRange,
  getBodyChildrenLocations,
  getBodyTextNodeLocations,
} from "./sourceMap";
import { serializePmNode, serializePmToHtmlFragment } from "./htmlPmSerialize";
import type { Node as PmNode } from "prosemirror-model";
import * as parse5 from "parse5";

export interface HtmlSourcePatch {
  range: { start: number; end: number };
  text: string;
}

export interface HtmlPatchResult {
  newSource: string;
  newRevision: number;
}

export class StaleRevisionError extends Error {
  constructor(
    public expected: number,
    public actual: number,
  ) {
    super(`Stale revision: expected ${expected}, actual ${actual}`);
    this.name = "StaleRevisionError";
  }
}

function collectTextLeaves(doc: PmNode): PmNode[] {
  const leaves: PmNode[] = [];
  doc.descendants((node) => {
    if (node.isText) leaves.push(node);
    return true;
  });
  return leaves;
}

function encodeHtmlText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function encodeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function findPlainTextPatch(
  source: string,
  prevDoc: PmNode,
  nextDoc: PmNode,
): HtmlSourcePatch | null {
  const previous = collectTextLeaves(prevDoc);
  const next = collectTextLeaves(nextDoc);
  if (previous.length !== next.length) return null;
  const changed = previous
    .map((node, index) => ({ node, next: next[index], index }))
    .filter(({ node, next: nextNode }) => node.text !== nextNode?.text);
  if (changed.length !== 1) return null;

  const locations = getBodyTextNodeLocations(source);
  let cursor = 0;
  const mapped = [] as typeof locations;
  for (const leaf of previous) {
    const index = locations.slice(cursor).findIndex((candidate) => candidate.text === leaf.text);
    if (index < 0) return null;
    const absoluteIndex = cursor + index;
    const location = locations[absoluteIndex];
    if (!location) return null;
    mapped.push(location);
    cursor = absoluteIndex + 1;
  }
  const target = changed[0];
  if (!target) return null;
  const location = mapped[target.index];
  const replacement = target.next?.text;
  if (!location || replacement == null || location.text !== target.node.text) return null;
  // Replacing exactly one parse5 text-node range preserves every sibling, comment, and shell byte.
  return { range: { start: location.start, end: location.end }, text: encodeHtmlText(replacement) };
}

function findAttributeChange(
  prevDoc: PmNode,
  nextDoc: PmNode,
): { tag: string; attr: string; newVal: string; occurrenceIndex: number } | null {
  const previous: Array<{ attrs: Record<string, unknown>; type: string }> = [];
  const next: Array<{ attrs: Record<string, unknown>; type: string }> = [];
  const collect = (node: PmNode, out: Array<{ attrs: Record<string, unknown>; type: string }>) => {
    out.push({ attrs: { ...node.attrs }, type: node.type.name });
    node.forEach((child) => collect(child, out));
  };
  collect(prevDoc, previous);
  collect(nextDoc, next);
  if (previous.length !== next.length) return null;

  let diff: { tag: string; attr: string; newVal: string; occurrenceIndex: number } | null = null;
  let diffCount = 0;
  for (let index = 0; index < previous.length; index++) {
    const oldNode = previous[index];
    const newNode = next[index];
    if (!oldNode || !newNode) return null;
    if (oldNode.type !== newNode.type) return null;
    for (const key of Object.keys({ ...oldNode.attrs, ...newNode.attrs })) {
      if (key === "sourceFrom" || key === "sourceTo" || key === "revision") continue;
      if (String(oldNode.attrs[key] ?? "") === String(newNode.attrs[key] ?? "")) continue;
      diffCount++;
      if (oldNode.type === "image") {
        const occurrenceIndex =
          previous.slice(0, index + 1).filter((node) => node.type === "image").length - 1;
        diff = { tag: "img", attr: key, newVal: String(newNode.attrs[key] ?? ""), occurrenceIndex };
      }
    }
  }
  return diffCount === 1 ? diff : null;
}

function createStructuralPatch(
  prevSource: string,
  prevDoc: PmNode,
  nextDoc: PmNode,
): HtmlSourcePatch | null {
  if (prevDoc.childCount !== nextDoc.childCount) return null;
  const changed: number[] = [];
  for (let index = 0; index < prevDoc.childCount; index++) {
    if (!prevDoc.child(index).eq(nextDoc.child(index))) changed.push(index);
  }
  if (changed.length !== 1) return null;
  const index = changed[0];
  if (index === undefined) return null;
  const location = getBodyChildrenLocations(prevSource)[index];
  if (!location) return null;
  return { range: location.range, text: serializePmNode(nextDoc.child(index)) };
}

/** Create one source patch from one Visual transaction. */
export function createHtmlPatchForDoc(
  prevSource: string,
  prevDoc: PmNode,
  nextDoc: PmNode,
  shell = buildHtmlShellInfo(prevSource),
): HtmlSourcePatch | null {
  if (prevDoc.eq(nextDoc)) return null;
  const body = prevSource.slice(shell.bodyInner.start, shell.bodyInner.end);
  const plainPatch = findPlainTextPatch(prevSource, prevDoc, nextDoc);
  if (plainPatch) return plainPatch;

  const attrChange = findAttributeChange(prevDoc, nextDoc);
  if (attrChange) {
    const range = getAttributeValueRange(
      prevSource,
      attrChange.tag,
      attrChange.attr,
      attrChange.occurrenceIndex,
    );
    if (range) return { range, text: encodeHtmlAttribute(attrChange.newVal) };
  }

  const structuralPatch = createStructuralPatch(prevSource, prevDoc, nextDoc);
  if (structuralPatch) return structuralPatch;
  const nextBody = serializePmToHtmlFragment(nextDoc);
  return nextBody === body ? null : { range: shell.bodyInner, text: nextBody };
}

export function applyHtmlPatch(prevSource: string, patch: HtmlSourcePatch): string {
  return prevSource.slice(0, patch.range.start) + patch.text + prevSource.slice(patch.range.end);
}

export function tryApplyHtmlPatchWithRevision(
  prevSource: string,
  prevRevision: number,
  expectedRevision: number,
  patch: HtmlSourcePatch | null,
): HtmlPatchResult {
  if (expectedRevision !== prevRevision)
    throw new StaleRevisionError(expectedRevision, prevRevision);
  if (!patch) return { newSource: prevSource, newRevision: prevRevision };
  const newSource = applyHtmlPatch(prevSource, patch);
  try {
    if (!parse5.parse(newSource, { sourceCodeLocationInfo: true })) throw new Error("parse failed");
  } catch (error) {
    throw new Error(
      `Reparse failed after patch: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { newSource, newRevision: prevRevision + 1 };
}

/** Apply a scoped H2 raw-island edit without permitting stale or overlapping source writes. */
export function applyHtmlRawIslandPatch(
  prevSource: string,
  prevRevision: number,
  expectedRevision: number,
  range: { start: number; end: number },
  expectedRaw: string,
  nextRaw: string,
): HtmlPatchResult {
  if (
    expectedRevision !== prevRevision ||
    prevSource.slice(range.start, range.end) !== expectedRaw
  ) {
    throw new StaleRevisionError(expectedRevision, prevRevision);
  }
  return tryApplyHtmlPatchWithRevision(prevSource, prevRevision, expectedRevision, {
    range,
    text: nextRaw,
  });
}

export function computeHtmlSourceUpdate(
  prevSource: string,
  prevRevision: number,
  expectedRevision: number,
  prevDoc: PmNode,
  nextDoc: PmNode,
): HtmlPatchResult | null {
  if (expectedRevision !== prevRevision)
    throw new StaleRevisionError(expectedRevision, prevRevision);
  const patch = createHtmlPatchForDoc(prevSource, prevDoc, nextDoc);
  return patch
    ? tryApplyHtmlPatchWithRevision(prevSource, prevRevision, expectedRevision, patch)
    : null;
}
