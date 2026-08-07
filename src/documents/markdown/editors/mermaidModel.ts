/**
 * Mermaid editor — pure model.
 *
 * Reads a `mermaid` fenced code block and provides operations.
 * Validation runs through {@link analyzeMarkdown}'s
 * `validateMermaid` async validator; this model is pure and never
 * calls the validator directly.
 */

export interface MarkdownMermaidModel {
  readonly content: string;
}

/**
 * Parse a Mermaid block. Returns `null` when the block is not a
 * `mermaid` fenced code block.
 */
export function parseMarkdownMermaid(
  source: string,
  from: number,
  to: number,
): MarkdownMermaidModel | null {
  const openMatch = /^(\s*)```mermaid\s*\n([\s\S]*?)\n?(\s*)```\s*$/m.exec(source.slice(from, to));
  if (!openMatch) return null;
  return { content: openMatch[2] ?? "" };
}

/**
 * Serialize the Mermaid block back to Markdown.
 */
export function stringifyMarkdownMermaid(model: MarkdownMermaidModel): string {
  return `\`\`\`mermaid\n${model.content}\n\`\`\`\n`;
}

/**
 * Replace the Mermaid block content.
 */
export function setMermaidContent(
  model: MarkdownMermaidModel,
  content: string,
): MarkdownMermaidModel {
  return { ...model, content };
}
