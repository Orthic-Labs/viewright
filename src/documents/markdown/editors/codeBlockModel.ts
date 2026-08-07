/**
 * Code-block editor — pure model.
 *
 * Reads a fenced code block and provides operations that
 * round-trip to a stable textual form. Language is preserved.
 */

export interface MarkdownCodeBlockModel {
  readonly language: string;
  readonly content: string;
  readonly meta: string | null;
}

/**
 * Parse a fenced code block between `[from, to)`. Returns `null`
 * if the source is not a valid code block.
 */
export function parseMarkdownCodeBlock(
  source: string,
  from: number,
  to: number,
): MarkdownCodeBlockModel | null {
  const slice = source.slice(from, to);
  const openMatch = /^(\s*)```(\S*)(.*?)\n([\s\S]*?)\n?(\s*)```\s*$/m.exec(slice);
  if (!openMatch) return null;
  const language = openMatch[2] ?? "";
  const meta = openMatch[3]?.trim() ?? "";
  const content = openMatch[4] ?? "";
  return {
    language,
    meta: meta.length === 0 ? null : meta,
    content,
  };
}

/**
 * Serialize the code block back to Markdown. The opening fence
 * includes the language and the optional meta string.
 */
export function stringifyMarkdownCodeBlock(model: MarkdownCodeBlockModel): string {
  const langPart = model.language ? model.language : "";
  const metaPart = model.meta ? ` ${model.meta}` : "";
  return `\`\`\`${langPart}${metaPart}\n${model.content}\n\`\`\`\n`;
}

/**
 * Update the language while keeping content and meta stable.
 */
export function setCodeBlockLanguage(
  model: MarkdownCodeBlockModel,
  language: string,
): MarkdownCodeBlockModel {
  return { ...model, language };
}

/**
 * Replace the code-block content. Returns a new model with the
 * trailing newline preserved.
 */
export function setCodeBlockContent(
  model: MarkdownCodeBlockModel,
  content: string,
): MarkdownCodeBlockModel {
  return { ...model, content };
}
