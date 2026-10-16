import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkMath from "remark-math";
import remarkSmartypants from "remark-smartypants";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { parseToTree } from "./parseMarkdown";
import { nodeText } from "./semanticBlocks";

// Mirrors the preview's remark plugins, then serializes to standalone HTML. Math nodes pass through
// as their LaTeX text (no KaTeX in the export — keeps it dependency-light and self-contained).
const htmlProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkMath)
  .use(remarkSmartypants)
  .use(remarkRehype)
  .use(rehypeStringify);

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );
}

const EXPORT_CSS = `
  :root { color-scheme: light dark; }
  body { max-width: 44rem; margin: 3rem auto; padding: 0 1.25rem; font-family: Georgia, "Times New Roman", serif; font-size: 18px; line-height: 1.7; color: #1a1a1a; }
  h1, h2, h3, h4 { font-family: system-ui, sans-serif; line-height: 1.25; }
  pre { background: #f4f1ea; padding: 1rem; border-radius: 6px; overflow: auto; }
  code { font-family: ui-monospace, "SFMono-Regular", Menlo, monospace; font-size: 0.9em; }
  pre code { font-size: 0.85em; }
  blockquote { margin: 1.2em 0; padding: 0.6em 1em; border: 1px solid #c9bfa9; border-radius: 6px; color: #4a4438; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid #d8d0c0; padding: 0.4em 0.7em; }
  img { max-width: 100%; height: auto; }
  a { color: #8f4d2e; }
  @media (prefers-color-scheme: dark) { body { background: #1a1a1a; color: #e7e2d8; } pre { background: #26241f; } a { color: #d98a5e; } }
`;

/** Render Markdown source to a standalone, self-styled HTML document. */
export function markdownToHtml(source: string, title = "Document"): string {
  const body = String(htmlProcessor.processSync(source));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${EXPORT_CSS}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

/** Render Markdown source to an HTML body fragment (no doctype/head/style) — for clipboard rich-text,
 *  where the paste target (email, docs, chat) applies its own styling to the semantic tags. */
export function markdownToHtmlFragment(source: string): string {
  return String(htmlProcessor.processSync(source));
}

/** Strip Markdown to readable plain text (top-level blocks separated by blank lines). */
export function markdownToPlainText(source: string): string {
  const tree = parseToTree(source);
  const blocks = tree.children.map((node) => nodeText(node).trim()).filter(Boolean);
  return `${blocks.join("\n\n")}\n`;
}
