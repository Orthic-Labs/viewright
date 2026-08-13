import type { Root, RootContent, Text } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkSmartypants from "remark-smartypants";
import remarkMath from "remark-math";
import { buildBlocks, type Block } from "./detectors";
import { remarkWikiLink } from "./remarkWikiLink";
import { remarkDefListAbbr } from "./remarkDefListAbbr";
import { remarkCitations } from "./remarkCitations";

/** Custom mdast node produced by the highlight parser. */
interface MarkNode {
  type: "mark";
  children: Text[];
}

const MARK_RE = /==([^=](?:[^=]*?[^=])?)==/g;

/** Transform plain `==text==` text segments into custom `mark` nodes. */
function remarkHighlight() {
  return (tree: Root) => {
    tree.children = processChildren(tree.children) as RootContent[];
  };
}

/** Recursively replace `==...==` text nodes with mark nodes. */
function processChildren(children: (RootContent | MarkNode)[]): (RootContent | MarkNode)[] {
  const out: (RootContent | MarkNode)[] = [];
  for (const child of children) {
    const node = child as { type?: string; children?: unknown[]; value?: string };
    if (node.type === "text" && typeof node.value === "string") {
      const split = splitHighlight(node.value);
      out.push(...(split ?? [child]));
      continue;
    }
    if (node.children && Array.isArray(node.children)) {
      out.push({
        ...node,
        children: processChildren(node.children as (RootContent | MarkNode)[]),
      } as RootContent);
      continue;
    }
    out.push(child);
  }
  return out;
}

/** Split a text value into text/mark segments, or null if no highlight syntax is found. */
function splitHighlight(value: string): (Text | MarkNode)[] | null {
  const parts: (Text | MarkNode)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = MARK_RE.exec(value);
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", value: value.slice(lastIndex, match.index) } as Text);
    }
    parts.push({ type: "mark", children: [{ type: "text", value: match[1] } as Text] });
    lastIndex = match.index + match[0].length;
    MARK_RE.lastIndex = lastIndex;
    match = MARK_RE.exec(value);
  }
  if (parts.length === 0) return null;
  if (lastIndex < value.length) {
    parts.push({ type: "text", value: value.slice(lastIndex) } as Text);
  }
  return parts;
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

// Small LRU cache of parsed trees keyed by source. A document's mounted consumers can request the
// same tree for rendering and derived metadata; the cache lets them share that work. Consumers
// (buildBlocks/renderNodes/heading slugs) only READ the tree, so sharing one instance is safe.
const treeCache = new Map<string, Root>();
const TREE_CACHE_MAX = 8;

export function parseToTree(source: string): Root {
  const cached = treeCache.get(source);
  if (cached) {
    treeCache.delete(source);
    treeCache.set(source, cached); // bump LRU recency
    return cached;
  }
  const tree = processor.runSync(processor.parse(source)) as Root;
  treeCache.set(source, tree);
  if (treeCache.size > TREE_CACHE_MAX) {
    const oldest = treeCache.keys().next().value;
    if (oldest !== undefined) treeCache.delete(oldest);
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

export function clearMarkdownParseCache(): void {
  treeCache.clear();
}

export type { Block };
