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

export function parseToTree(source: string): Root {
  const tree = processor.parse(source);
  return processor.runSync(tree) as Root;
}

/** Parse markdown source into the gated block list the renderer consumes. */
export function parseMarkdown(source: string): Block[] {
  const tree = parseToTree(source);
  return buildBlocks(tree.children);
}

export type { Block };
