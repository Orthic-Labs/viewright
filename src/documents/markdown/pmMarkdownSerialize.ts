import type { Root, RootContent } from "mdast";
import { parseToTree } from "./parseMarkdown";

export interface PmMarkdownJson {
  type: "doc";
  source: string;
  children: PmMarkdownNode[];
  fallbackReason?: string;
  opaqueBlocks?: PmMarkdownNode[];
}

export interface PmMarkdownNode {
  type: string;
  rawSource?: string;
  reason?: string;
  mdastType?: string;
  children?: PmMarkdownNode[];
}

interface SourcePosition {
  start: { offset?: number };
  end: { offset?: number };
}

const PROTECTED_TYPES = new Set(["yaml", "html", "code", "math", "inlineMath"]);

export function sourceSliceForPosition(
  source: string,
  position: SourcePosition | undefined,
): string | null {
  const start = position?.start.offset;
  const end = position?.end.offset;
  if (typeof start !== "number" || typeof end !== "number") return null;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  if (start < 0 || end < start || end > source.length) return null;
  return source.slice(start, end);
}

export function markdownToPmJson(source: string): PmMarkdownJson {
  const tree = parseToTree(source);
  const children = tree.children.map((node) => mdastNodeToPm(source, node));
  const opaqueBlocks = children.filter((node) => node.type === "opaque");
  return {
    type: "doc",
    source,
    children,
    opaqueBlocks: opaqueBlocks.length ? opaqueBlocks : undefined,
  };
}

function mdastNodeToPm(source: string, node: RootContent): PmMarkdownNode {
  const type = node.type as string;
  const rawSource = sourceSliceForPosition(source, node.position);
  if (PROTECTED_TYPES.has(type)) {
    if (!rawSource)
      return { type: "opaque", reason: "missing protected source slice", mdastType: type };
    return { type, rawSource, mdastType: type };
  }
  if (type === "paragraph" && hasInlineHtml(node)) {
    return rawSource
      ? { type: "opaque", rawSource, reason: "unsupported inline raw html", mdastType: type }
      : {
          type: "opaque",
          reason: "unsupported inline raw html without source slice",
          mdastType: type,
        };
  }
  return {
    type,
    rawSource: rawSource ?? undefined,
    mdastType: type,
    children:
      "children" in node && Array.isArray(node.children)
        ? node.children.map((child) => mdastNodeToPm(source, child as RootContent))
        : undefined,
  };
}

function hasInlineHtml(node: RootContent): boolean {
  return "children" in node && Array.isArray(node.children)
    ? node.children.some(
        (child) =>
          (child as Root | RootContent).type === "html" || hasInlineHtml(child as RootContent),
      )
    : false;
}
