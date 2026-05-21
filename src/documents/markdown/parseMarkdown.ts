import type { Root } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import { buildBlocks, type Block } from "./detectors";

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ["yaml"]);

export function parseToTree(source: string): Root {
  return processor.parse(source) as Root;
}

/** Parse markdown source into the gated block list the renderer consumes. */
export function parseMarkdown(source: string): Block[] {
  const tree = parseToTree(source);
  return buildBlocks(tree.children);
}

export type { Block };
