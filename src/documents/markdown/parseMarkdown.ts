import type { Root } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkSmartypants from "remark-smartypants";
import remarkMath from "remark-math";
import { buildBlocks, type Block } from "./detectors";

// smartypants is a transform plugin (smart quotes / em-dashes / ellipses) — it runs in the
// transform phase, so we parse THEN runSync to apply it. remark-math adds inlineMath/math nodes.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkMath)
  .use(remarkSmartypants);

// Small LRU cache of parsed trees keyed by source. Switching Preview <-> Source remounts the
// markdown preview, which would otherwise re-parse the whole doc (visible delay on a large file);
// the cache lets the remount reuse the prior parse. Consumers (buildBlocks/renderNodes/heading
// slugs) only READ the tree, so sharing one instance across views is safe.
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

export type { Block };
