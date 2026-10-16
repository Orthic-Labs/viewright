import type { Root, RootContent, Text } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkSmartypants from "remark-smartypants";
import remarkMath from "remark-math";
import { buildBlocks, type Block } from "./semanticBlocks";
import { remarkWikiLink } from "@rightkit/doc-render";
import { remarkDefListAbbr } from "@rightkit/doc-render";
import { remarkCitations } from "@rightkit/doc-render";

/** Highlight delimiters may surround several inline nodes, including strong/emphasis. */
interface MarkNode {
  type: "mark";
  children: (RootContent | MarkNode)[];
}

function remarkHighlight() {
  return (tree: Root) => {
    tree.children = processChildren(tree.children) as RootContent[];
  };
}

function textSegment(text: Text, from: number, to: number): Text {
  const segment: Text = { type: "text", value: text.value.slice(from, to) };
  if (!text.position) return segment;
  const start = text.position.start;
  const point = (index: number) => {
    const lines = text.value.slice(0, index).split("\n");
    return {
      line: start.line + lines.length - 1,
      column: lines.length > 1 ? lines[lines.length - 1].length + 1 : start.column + index,
      ...(start.offset === undefined ? {} : { offset: start.offset + index }),
    };
  };
  segment.position = { start: point(from), end: point(to) };
  return segment;
}

function processChildren(children: (RootContent | MarkNode)[]): (RootContent | MarkNode)[] {
  type Token = { delimiter: Text } | { node: RootContent | MarkNode };
  const tokens: Token[] = [];
  const processed: (RootContent | MarkNode)[] = [];
  for (const child of children) {
    if (child.type === "text") {
      const text = child as Text;
      processed.push(child);
      const delimiters = [...text.value.matchAll(/(?<![=])==(?!=)/g)];
      if (!delimiters.length) {
        tokens.push({ node: child });
        continue;
      }
      let from = 0;
      for (const match of delimiters) {
        if (match.index > from) tokens.push({ node: textSegment(text, from, match.index) });
        tokens.push({ delimiter: textSegment(text, match.index, match.index + 2) });
        from = match.index + 2;
      }
      if (from < text.value.length)
        tokens.push({ node: textSegment(text, from, text.value.length) });
      continue;
    }
    const node = child as RootContent & { children?: (RootContent | MarkNode)[] };
    const next = node.children
      ? ({ ...node, children: processChildren(node.children) } as RootContent)
      : child;
    processed.push(next);
    tokens.push({ node: next });
  }
  const out: (RootContent | MarkNode)[] = [];
  let matched = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if ("node" in token) {
      out.push(token.node);
      continue;
    }
    let end = i + 1;
    while (end < tokens.length && !("delimiter" in tokens[end])) end++;
    if (end < tokens.length && end > i + 1) {
      out.push({
        type: "mark",
        children: tokens.slice(i + 1, end).flatMap((t) => ("node" in t ? [t.node] : [])),
      });
      matched = true;
      i = end;
    } else out.push(token.delimiter);
  }
  return matched ? out : processed;
}

// smartypants is a transform plugin (smart quotes / em-dashes / ellipses) — it runs in the
// transform phase, so we parse THEN runSync to apply it. remark-math adds inlineMath/math nodes.
const processor = unified()
  .use(remarkParse)
  .use(remarkHighlight)
  .use(remarkWikiLink)
  .use(remarkDefListAbbr)
  .use(remarkCitations)
  .use(remarkGfm)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkMath)
  .use(remarkSmartypants);

// Byte-bounded LRU cache of parsed trees keyed by source. A document's mounted consumers can
// request the same tree for rendering and derived metadata; the cache lets them share that work.
// Consumers (buildBlocks/renderNodes/heading slugs) only READ the tree, so sharing one instance is
// safe. Cost is the source's UTF-16 byte size (the key string dominates and the tree scales with
// it). The most recent entry is always kept, even if it alone exceeds the budget.
const treeCache = new Map<string, { tree: Root; bytes: number }>();
export const TREE_CACHE_MAX_BYTES = 8 * 1024 * 1024;
let treeCacheBytes = 0;

export function parseToTree(source: string): Root {
  const cached = treeCache.get(source);
  if (cached) {
    treeCache.delete(source);
    treeCache.set(source, cached); // bump LRU recency
    return cached.tree;
  }
  const tree = processor.runSync(processor.parse(source)) as Root;
  const bytes = source.length * 2;
  treeCache.set(source, { tree, bytes });
  treeCacheBytes += bytes;
  while (treeCacheBytes > TREE_CACHE_MAX_BYTES && treeCache.size > 1) {
    const oldest = treeCache.keys().next().value;
    if (oldest === undefined) break;
    treeCacheBytes -= treeCache.get(oldest)?.bytes ?? 0;
    treeCache.delete(oldest);
  }
  return tree;
}

/** Parse markdown source into the gated block list the renderer consumes. */
export function parseMarkdown(source: string): Block[] {
  const tree = parseToTree(source);
  return buildBlocks(tree.children);
}

export function getMarkdownParseCacheEntryCount(): number {
  return treeCache.size;
}

export function getMarkdownParseCacheBytes(): number {
  return treeCacheBytes;
}

export function clearMarkdownParseCache(): void {
  treeCache.clear();
  treeCacheBytes = 0;
}

export type { Block };
