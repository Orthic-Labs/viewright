import type { Mark, Node as ProseMirrorNode } from "prosemirror-model";
import type { Heading, ListItem, PhrasingContent, Root, RootContent, Table, Text } from "mdast";
import { parseToTree } from "./parseMarkdown";
import { sourceSliceForPosition } from "./pmMarkdownSerialize";
import { buildHeadingSlugs } from "./headingSlugs";
import { nodeText } from "./detectors/nodeText";
import { calloutDetector } from "./detectors/callout";
import type { OutlineHeading } from "./Outline";
import { markdownHybridSchema } from "./markdownHybridSchema";
import { parseGfmTable } from "./tables/markdownTableParser";
import { serializeGfmTable } from "./tables/markdownTableSerializer";
import { parseCodeFenceSource, serializeCodeFence } from "./codeFenceModel";
import { incParseCount } from "../perfEventCounters";

type Mdastish = Root | RootContent;

/** Bounded LRU projection cache. Mounted renderers share recent source projections without
 * retaining every cold tab's full document tree. */
const pmDocCache = new Map<string, ReturnType<typeof markdownToPmDocUncached>>();
const PM_DOC_CACHE_MAX = 4;

function markdownToPmDocUncached(source: string) {
  let tree: Root;
  try {
    tree = parseToTree(source);
  } catch {
    return rawDocFromSource(source, "parse-error");
  }
  const blocks: ProseMirrorNode[] = [];
  let priorEnd = 0;
  for (const child of tree.children) {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (typeof start !== "number" || typeof end !== "number") {
      // Synthetic nodes (definition lists, abbreviation definitions) carry no source positions.
      blocks.push(mdastBlockToPm(source, child, ""));
      continue;
    }
    if (start < priorEnd || end < start) {
      return rawDocFromSource(source, "missing-position");
    }
    const block = mdastBlockToPm(source, child, source.slice(priorEnd, start));
    blocks.push(
      block.type.create(
        {
          ...block.attrs,
          sourceFrom: start,
          sourceTo: end,
          prefixFrom: priorEnd,
          prefixTo: start,
        },
        block.content,
        block.marks,
      ),
    );
    priorEnd = end;
  }
  if (!blocks.length) {
    blocks.push(markdownHybridSchema.nodes.paragraph.create({ rawSource: "", rawText: "" }));
  }
  return markdownHybridSchema.nodes.doc.create({ trailing: source.slice(priorEnd) }, blocks);
}

export function markdownToPmDoc(source: string) {
  const cached = pmDocCache.get(source);
  if (cached) {
    pmDocCache.delete(source);
    pmDocCache.set(source, cached);
    return cached;
  }
  incParseCount(1);
  const doc = markdownToPmDocUncached(source);
  pmDocCache.set(source, doc);
  if (pmDocCache.size > PM_DOC_CACHE_MAX) {
    const oldest = pmDocCache.keys().next().value;
    if (oldest !== undefined) pmDocCache.delete(oldest);
  }
  return doc;
}

export function clearMarkdownToPmDocCache(): void {
  pmDocCache.clear();
}

export function getMarkdownPmDocCacheEntryCount(): number {
  return pmDocCache.size;
}

function rawDocFromSource(source: string, reason: string) {
  return markdownHybridSchema.nodes.doc.create({ trailing: "" }, [
    markdownHybridSchema.nodes.raw_block.create({
      prefix: "",
      rawSource: source,
      mdastType: reason,
      sourceLine: 1,
    }),
  ]);
}

function mdastBlockToPm(source: string, node: RootContent, prefix: string): ProseMirrorNode {
  const rawSource = sourceSliceForPosition(source, node.position) ?? "";
  if (node.type === "heading") {
    const text = mdastText(node);
    const inlineContent = inlineContentFromMdast(node);
    if (
      !inlineContent ||
      (!isPlainHeadingSource(rawSource, node.depth, text) &&
        !rawSource.startsWith("#".repeat(node.depth)))
    ) {
      return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    }
    return markdownHybridSchema.nodes.heading.create(
      { level: Math.min(Math.max(node.depth, 1), 6), prefix, rawSource, rawText: text },
      inlineContent.length ? inlineContent : null,
    );
  }
  if (node.type === "paragraph" && !hasInlineHtml(node)) {
    const text = mdastText(node);
    if (text.trim().toLowerCase() === "[toc]") {
      return rawBlock(prefix, rawSource, "toc", node.position?.start.line);
    }
    const inlineContent = inlineContentFromMdast(node);
    if (!inlineContent) {
      return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    }
    return markdownHybridSchema.nodes.paragraph.create(
      { prefix, rawSource, rawText: text },
      inlineContent.length ? inlineContent : null,
    );
  }
  if (node.type === "blockquote") {
    // A GFM callout (`> [!NOTE] …`) has to take the raw_block path. raw_block is what
    // MarkdownProtectedBlock re-parses through the detectors and renders with SemanticBlock, so
    // it is the ONLY route to the Callout component. Converting it to an editable blockquote
    // instead — which is what every blockquote used to do — left the literal "[!NOTE]" marker
    // sitting in the rendered text, because nothing downstream ever strips it. This matches how
    // rich tables and steppers already reach their components: fall through to raw_block.
    if (calloutDetector([node], 0, null)) {
      return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    }
    const children = childBlocksToPm(source, node.children);
    if (!children) return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    return markdownHybridSchema.nodes.blockquote.create(
      { prefix, rawSource, rawText: mdastText(node) },
      children,
    );
  }
  if (node.type === "list" && !node.children.some((item) => typeof item.checked === "boolean")) {
    const items = node.children.map((item) => listItemToPm(source, item));
    if (items.some((item) => !item))
      return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    const type = node.ordered
      ? markdownHybridSchema.nodes.ordered_list
      : markdownHybridSchema.nodes.bullet_list;
    return type.create(
      { prefix, rawSource, rawText: mdastText(node), start: node.start ?? 1 },
      items as ProseMirrorNode[],
    );
  }
  if ((node.type as string) === "descriptionList") {
    const list = node as unknown as {
      children: { terms: { children: RootContent[] }[]; details: { children: RootContent[] }[] }[];
    };
    const items = list.children.map((item) => {
      const terms = item.terms
        .map((t) =>
          inlineContentFromMdast({ type: "paragraph", children: t.children } as RootContent),
        )
        .flatMap((content) =>
          content ? [markdownHybridSchema.nodes.description_term.create(null, content)] : [],
        );
      const details = item.details
        .map((d) =>
          inlineContentFromMdast({ type: "paragraph", children: d.children } as RootContent),
        )
        .flatMap((content) =>
          content ? [markdownHybridSchema.nodes.description_details.create(null, content)] : [],
        );
      if (!terms.length || !details.length) return null;
      return markdownHybridSchema.nodes.description_item.create(null, [...terms, ...details]);
    });
    if (items.some((item) => !item))
      return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    return markdownHybridSchema.nodes.description_list.create(
      { prefix, rawSource, rawText: mdastText(node) },
      items as ProseMirrorNode[],
    );
  }
  if ((node.type as string) === "abbreviationDefinition") {
    const abbrNode = node as unknown as {
      short: string;
      long: string;
      position?: { start: { line: number } };
    };
    return rawBlock(
      prefix,
      `*[${abbrNode.short}]: ${abbrNode.long}`,
      "abbreviationDefinition",
      abbrNode.position?.start.line,
    );
  }
  if ((node.type as string) === "bibliography") {
    return rawBlock(prefix, "[bibliography]", "bibliography", node.position?.start.line);
  }
  if (node.type === "table") {
    const pmTable = mdastTableToPm(node as Table, prefix, rawSource);
    if (pmTable) return pmTable;
    return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
  }
  if (node.type === "code") {
    const codeFence = mdastCodeToPm(prefix, rawSource, node);
    if (codeFence) return codeFence;
    return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
  }
  return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
}

function childBlocksToPm(source: string, children: RootContent[]): ProseMirrorNode[] | null {
  const blocks: ProseMirrorNode[] = children.map((child) => mdastBlockToPm(source, child, ""));
  return blocks.some((block) => block.type.name === "raw_block") ? null : blocks;
}

function listItemToPm(source: string, item: ListItem): ProseMirrorNode | null {
  if (typeof item.checked === "boolean") return null;
  const children = childBlocksToPm(source, item.children as RootContent[]);
  if (!children?.length) return null;
  return markdownHybridSchema.nodes.list_item.create(
    { rawText: mdastText(item as RootContent) },
    children,
  );
}

function mdastTableToPm(node: Table, prefix: string, rawSource: string): ProseMirrorNode | null {
  const parsed = parseGfmTable(node, {
    schema: markdownHybridSchema,
    source: { prefix, rawSource },
    parseInline: (children) => {
      const content: ProseMirrorNode[] = [];
      for (const child of children) {
        const type = (child as { type?: string }).type;
        if (type === "html") {
          const value = (child as unknown as { value?: string }).value ?? "";
          if (/^<\s*br\s*\/?\s*>$/i.test(value.trim())) {
            content.push(markdownHybridSchema.text("\n"));
            continue;
          }
          return null;
        }
        const childContent = inlineContentFromMdast(child as PhrasingContent, []);
        if (childContent === null) return null;
        content.push(...childContent);
      }
      return content;
    },
  });
  return parsed.kind === "editable" ? parsed.node : null;
}

function rawBlock(prefix: string, rawSource: string, mdastType: string, sourceLine = 1) {
  return markdownHybridSchema.nodes.raw_block.create({
    prefix,
    rawSource,
    mdastType,
    sourceLine,
  });
}

/**
 * Project an mdast `code` node to the native `code_fence` node when the raw
 * source is a representable fenced block (backtick/tilde fence with a
 * recoverable info string). Returns `null` for indented code and malformed
 * fences so the caller keeps the raw/protected fallback path.
 */
function mdastCodeToPm(
  prefix: string,
  rawSource: string,
  node: RootContent,
): ProseMirrorNode | null {
  const parsed = parseCodeFenceSource(rawSource);
  if (!parsed) return null;
  const code = node as unknown as { lang?: string | null; meta?: string | null; value?: string };
  const language = code.lang ?? parsed.language ?? "";
  // Mermaid (and its mmd alias) renders as a diagram, not editable source. It must keep
  // the raw/protected path so `RenderedProtectedMarkdownBlock` → `protectedKindForSource`
  // classifies it as a mermaid block. Same for any construct whose rendering is semantic.
  if (language === "mermaid" || language === "mmd") return null;
  const content = code.value ?? parsed.content;
  // mdast's `code.value` removes indentation belonging to an indented fence,
  // while `rawSource` keeps it. Derive that lossless mapping from parsed bytes
  // and projected content; `prefix` is outside rawSource and is not content.
  const contentIndent = inferCodeContentIndent(parsed.content, content, parsed.fenceIndent);
  return markdownHybridSchema.nodes.code_fence.create(
    {
      prefix,
      rawSource,
      rawText: content,
      language,
      meta: code.meta ?? parsed.meta ?? "",
      fenceChar: parsed.fenceChar,
      fenceLength: parsed.fenceLength,
      fenceIndent: parsed.fenceIndent,
      contentIndent,
      openingSuffix: parsed.openingSuffix,
      trailingNewline: parsed.trailingNewline,
      infoFrom: parsed.infoFrom,
      infoTo: parsed.infoTo,
      contentFrom: parsed.contentFrom,
      contentTo: parsed.contentTo,
    },
    content ? [markdownHybridSchema.text(content)] : null,
  );
}

function inferCodeContentIndent(
  rawContent: string,
  projectedContent: string,
  fenceIndent: string,
): string {
  const rawLines = rawContent.split("\n");
  const projectedLines = projectedContent.split("\n");
  if (rawLines.length !== projectedLines.length) return fenceIndent;

  let inferred: string | null = fenceIndent || null;
  for (let index = 0; index < rawLines.length; index++) {
    const rawLine = rawLines[index] ?? "";
    const projectedLine = projectedLines[index] ?? "";
    if (!rawLine && !projectedLine) continue;
    if (rawLine === projectedLine) {
      if (inferred) return "";
      continue;
    }
    if (!rawLine.endsWith(projectedLine)) return "";
    const candidate = rawLine.slice(0, rawLine.length - projectedLine.length);
    if (!candidate || !/^[ \t]+$/.test(candidate)) return "";
    if (inferred === null) inferred = candidate;
    if (inferred !== candidate) return "";
  }
  return inferred ?? "";
}

/** Serialize a `code_fence` PM node back to fenced Markdown. */
export function pmCodeFenceToMarkdown(node: ProseMirrorNode): string {
  const content = node.textContent;
  const rawSource = String(node.attrs.rawSource ?? "");
  // Untouched blocks keep their authored bytes exactly — including info-string
  // spacing the normalized regeneration would not reproduce. The guard requires
  // every serialized dimension to still match the parsed raw, so a stale attr
  // (e.g. a language changed by a compact-control transaction that the fast
  // path did not consume) can never emit outdated source.
  if (rawSource && content === String(node.attrs.rawText ?? "")) {
    const parsed = parseCodeFenceSource(rawSource);
    // Meta may carry authored trailing whitespace that only the raw bytes keep;
    // compare trimmed so spacing variance never forces a rewrite of an untouched block.
    const nodeMeta = String(node.attrs.meta ?? "").trim();
    if (
      parsed &&
      normalizeFenceContent(parsed.content, String(node.attrs.contentIndent ?? "")) === content &&
      parsed.language === String(node.attrs.language ?? "") &&
      parsed.meta.trim() === nodeMeta &&
      parsed.fenceChar === String(node.attrs.fenceChar ?? "`") &&
      parsed.fenceLength === Number(node.attrs.fenceLength ?? 3) &&
      parsed.fenceIndent === String(node.attrs.fenceIndent ?? "") &&
      parsed.openingSuffix === String(node.attrs.openingSuffix ?? "\n") &&
      parsed.trailingNewline === Boolean(node.attrs.trailingNewline ?? true)
    ) {
      return rawSource;
    }
  }
  const meta = String(node.attrs.meta ?? "");
  const fenceChar = String(node.attrs.fenceChar ?? "`");
  const fenceLength = Number(node.attrs.fenceLength ?? 3);
  return serializeCodeFence({
    language: String(node.attrs.language ?? ""),
    meta,
    fenceChar: fenceChar[0] ?? "`",
    fenceLength: Number.isFinite(fenceLength) && fenceLength >= 3 ? fenceLength : 3,
    fenceIndent: String(node.attrs.fenceIndent ?? ""),
    contentIndent: String(node.attrs.contentIndent ?? ""),
    openingSuffix: String(node.attrs.openingSuffix ?? "\n"),
    trailingNewline: Boolean(node.attrs.trailingNewline ?? true),
    content,
  });
}

function normalizeFenceContent(content: string, contentIndent: string): string {
  if (!contentIndent) return content;
  return content
    .split("\n")
    .map((line) => (line.startsWith(contentIndent) ? line.slice(contentIndent.length) : line))
    .join("\n");
}

function isPlainHeadingSource(rawSource: string, depth: number, text: string) {
  const marker = "#".repeat(Math.min(Math.max(depth, 1), 6));
  return rawSource === (text ? `${marker} ${text}` : marker);
}

function inlineContentFromMdast(
  node: Mdastish | PhrasingContent,
  marks: Mark[] = [],
): ProseMirrorNode[] | null {
  if (node.type === "text") {
    const value = normalizeSoftWraps(node.value);
    return value ? [markdownHybridSchema.text(value, marks)] : [];
  }
  if ((node as { type?: string }).type === "abbr") {
    const abbr = node as { title: string; children: Text[] };
    return inlineChildren(
      { type: "paragraph", children: abbr.children } as RootContent,
      withMark(marks, "abbr", { title: abbr.title }),
    );
  }
  if (node.type === "inlineCode") {
    return node.value
      ? [markdownHybridSchema.text(node.value, [markdownHybridSchema.marks.code.create()])]
      : [];
  }
  if (node.type === "break") {
    return [markdownHybridSchema.text("\n", marks)];
  }
  if (node.type === "strong") return inlineChildren(node, withMark(marks, "strong"));
  if (node.type === "emphasis") return inlineChildren(node, withMark(marks, "em"));
  if (node.type === "delete") return inlineChildren(node, withMark(marks, "delete"));
  if ((node as unknown as { type: string }).type === "mark")
    return inlineChildren(node, withMark(marks, "mark"));
  if (node.type === "link") {
    return inlineChildren(
      node,
      withMark(marks, "link", {
        href: node.url,
        title: node.title ?? null,
      }),
    );
  }
  if (node.type === "image") {
    return [
      markdownHybridSchema.nodes.image.create({
        src: node.url,
        alt: node.alt ?? "",
        title: node.title ?? null,
      }),
    ];
  }
  if ((node as { type?: string }).type === "wikiLink") {
    const wiki = node as unknown as { target: string; hash?: string; display?: string | null };
    return [
      markdownHybridSchema.nodes.wiki_link.create({
        target: wiki.target,
        hash: wiki.hash ?? "",
        display: wiki.display ?? "",
      }),
    ];
  }
  if ((node as { type?: string }).type === "citation") {
    const citation = node as unknown as { key: string; locator?: string };
    return [
      markdownHybridSchema.nodes.citation.create({
        key: citation.key,
        locator: citation.locator ?? "",
      }),
    ];
  }
  if (node.type === "paragraph" || node.type === "heading") return inlineChildren(node, marks);
  return null;
}

function inlineChildren(node: Mdastish | PhrasingContent, marks: Mark[]) {
  if (!("children" in node) || !Array.isArray(node.children)) return null;
  const content: ProseMirrorNode[] = [];
  for (const child of node.children) {
    const childContent = inlineContentFromMdast(child, marks);
    if (!childContent) return null;
    content.push(...childContent);
  }
  return content;
}

function withMark(
  marks: Mark[],
  name: "strong" | "em" | "code" | "delete" | "mark" | "link" | "abbr",
  attrs?: Record<string, unknown>,
) {
  const type = markdownHybridSchema.marks[name];
  return [...marks.filter((mark) => mark.type !== type), type.create(attrs)];
}

export function pmDocToMarkdown(doc: ProseMirrorNode) {
  let markdown = "";
  let blockIndex = 0;
  doc.forEach((node) => {
    const storedPrefix = node.attrs.prefix ?? "";
    // Parsed blocks retain their exact source prefix. Blocks created inside ProseMirror (Enter,
    // splitBlock, pasted slices) have no source prefix, so synthesize Markdown's paragraph separator
    // instead of concatenating them and erasing the user's rendered-editor line breaks on save.
    const prefix = blockIndex > 0 && storedPrefix === "" ? "\n\n" : storedPrefix;
    markdown += prefix + pmBlockToMarkdown(node);
    blockIndex++;
  });
  return markdown + (doc.attrs.trailing ?? "");
}

export function pmBlockToMarkdown(node: ProseMirrorNode, preserveRaw = true) {
  if (node.type.name === "raw_block") return node.attrs.rawSource ?? "";
  if (node.type.name === "code_fence") return pmCodeFenceToMarkdown(node);
  if (node.type.name === "table") return pmTableToMarkdown(node);
  if (preserveRaw && canPreservePmRaw(node)) {
    return node.attrs.rawSource;
  }
  const rawSource = String(node.attrs.rawSource ?? "");
  const inline = pmInlineToMarkdown(node, rawSource);
  if (node.type.name === "heading") return headingToMarkdown(node, inline);
  if (node.type.name === "blockquote") return pmBlockquoteToMarkdown(node, preserveRaw);
  if (node.type.name === "bullet_list" || node.type.name === "ordered_list")
    return pmListToMarkdown(node, preserveRaw);
  if (node.type.name === "description_list") return pmDescriptionListToMarkdown(node);
  return inline;
}

/**
 * Emphasis/strong delimiter inferred PER SPAN, not per block: scanning a whole block for "the"
 * emphasis char is wrong whenever ordinary text also contains a bare `_`/`*` (snake_case
 * identifiers, `2 * 3`, globs, …) — that mis-infers the delimiter for spans that have nothing to
 * do with it. Instead, at the point a given em/strong run is serialized, look for the exact
 * delimiter that wraps THAT run's plain text in the block's `rawSource`. Ambiguous (both match)
 * or unrecoverable (edited text no longer appears verbatim, or no rawSource) always falls back
 * to the canonical marker so untouched, unambiguous spans round-trip and everything else is
 * conservative rather than guessed.
 */
function delimiterFor(
  text: string,
  rawSource: string,
  kind: "em" | "strong",
): "*" | "_" | "**" | "__" {
  if (!text || !rawSource) return kind === "strong" ? "**" : "*";
  const [primary, alternate] = kind === "strong" ? (["**", "__"] as const) : (["*", "_"] as const);
  const hasPrimary = rawSource.includes(`${primary}${text}${primary}`);
  const hasAlternate = rawSource.includes(`${alternate}${text}${alternate}`);
  if (hasPrimary || !hasAlternate) return primary;
  return alternate;
}

/**
 * Heading trivia inferred from the block's own `rawSource`: ATX (`#`) vs. setext (`===`/`---`
 * underline). Setext is only honored when it is still valid for the current level (1 or 2) and
 * the serialized text is a single line — otherwise it falls back to ATX rather than emit broken
 * Markdown.
 */
function headingToMarkdown(node: ProseMirrorNode, inline: string): string {
  const level = Number(node.attrs.level ?? 1);
  const setext = inferSetextStyle(String(node.attrs.rawSource ?? ""));
  if (setext && !inline.includes("\n") && inline.trim().length > 0) {
    if ((setext === "=" && level === 1) || (setext === "-" && level === 2)) {
      return `${inline}\n${setext.repeat(Math.max(inline.length, 1))}`;
    }
  }
  return `${"#".repeat(level)} ${inline}`;
}

function inferSetextStyle(rawSource: string): "=" | "-" | null {
  if (!rawSource || /^#{1,6}(\s|$)/.test(rawSource)) return null;
  const match = /\n[ \t]*(=+|-+)[ \t]*$/.exec(rawSource);
  if (!match) return null;
  return match[1]?.startsWith("=") ? "=" : "-";
}

/** Preserve source spelling only while PM content, marks, & attrs serialize identically. */
export function canPreservePmRaw(node: ProseMirrorNode): boolean {
  const rawSource = String(node.attrs.rawSource ?? "");
  if (!rawSource || node.textContent !== String(node.attrs.rawText ?? "")) return false;
  const serialized = pmBlockToMarkdown(node, false);
  return (
    serialized === rawSource || normalizeSoftWraps(serialized) === normalizeSoftWraps(rawSource)
  );
}

function pmBlockquoteToMarkdown(node: ProseMirrorNode, preserveRaw = true) {
  const markdown = childBlocksToMarkdown(node, preserveRaw).split("\n");
  return markdown.map((line) => (line ? `> ${line}` : ">")).join("\n");
}

/** Bullet char / ordered delimiter inferred from the list's own `rawSource`, read at the start
 * of the raw text so nested lists (which carry their own `rawSource`) are never mismatched. */
function inferListMarkerTrivia(
  node: ProseMirrorNode,
): { readonly bullet: "-" | "*" | "+" } | { readonly delimiter: "." | ")" } {
  const raw = String(node.attrs.rawSource ?? "");
  if (node.type.name === "ordered_list") {
    const match = /^[ \t]*\d+([.)])[ \t]/.exec(raw);
    return { delimiter: match?.[1] === ")" ? ")" : "." };
  }
  const match = /^[ \t]*([-*+])[ \t]/.exec(raw);
  const bullet = match?.[1];
  return { bullet: bullet === "*" || bullet === "+" ? bullet : "-" };
}

export function pmListToMarkdown(node: ProseMirrorNode, preserveRaw = true) {
  const ordered = node.type.name === "ordered_list";
  const trivia = inferListMarkerTrivia(node);
  let index = Number(node.attrs.start ?? 1);
  const lines: string[] = [];
  node.forEach((item) => {
    const marker =
      ordered && "delimiter" in trivia
        ? `${index++}${trivia.delimiter} `
        : "bullet" in trivia
          ? `${trivia.bullet} `
          : "- ";
    const itemLines = childBlocksToMarkdown(item, preserveRaw).split("\n");
    lines.push(marker + (itemLines[0] ?? ""));
    for (const line of itemLines.slice(1)) lines.push(`  ${line}`);
  });
  return lines.join("\n");
}

function childBlocksToMarkdown(node: ProseMirrorNode, preserveRaw = true) {
  const blocks: string[] = [];
  node.forEach((child) => {
    blocks.push(pmBlockToMarkdown(child, preserveRaw));
  });
  return blocks.join("\n");
}

function pmDescriptionListToMarkdown(node: ProseMirrorNode) {
  const lines: string[] = [];
  node.forEach((item) => {
    if (item.type.name !== "description_item") return;
    let termLine = "";
    let detailsLine = "";
    item.forEach((child) => {
      if (child.type.name === "description_term") {
        termLine = pmInlineToMarkdown(child);
      } else if (child.type.name === "description_details") {
        const detail = pmInlineToMarkdown(child);
        if (!detailsLine) detailsLine = detail;
        else detailsLine += `\n${detail}`;
      }
    });
    if (termLine) lines.push(termLine);
    if (detailsLine) lines.push(`:   ${detailsLine}`);
  });
  return lines.join("\n");
}

function pmInlineToMarkdown(node: ProseMirrorNode, rawSource = "") {
  let markdown = "";
  node.forEach((child) => {
    if (child.type.name === "wiki_link") {
      markdown += wikiLinkToMarkdown(child);
      return;
    }
    if (child.type.name === "citation") {
      const { key, locator } = child.attrs as { key: string; locator: string };
      markdown += locator ? `[@${key} ${locator}]` : `[@${key}]`;
      return;
    }
    if (child.type.name === "image") {
      markdown += imageNodeToMarkdown(child);
      return;
    }
    if (!child.isText) {
      markdown += child.textContent;
      return;
    }
    markdown += textWithMarksToMarkdown(child.text ?? "", child.marks, rawSource);
  });
  return markdown;
}

export function imageNodeToMarkdown(node: ProseMirrorNode): string {
  const { src, alt, title, rawSource, sourceFrom } = node.attrs as {
    src: string;
    alt: string;
    title: string | null;
    rawSource: string;
    sourceFrom: number;
  };
  if (rawSource && typeof sourceFrom === "number" && sourceFrom >= 0) {
    try {
      const parsed = parseImageRawSource(rawSource);
      if (
        parsed &&
        parsed.alt === (alt ?? "") &&
        parsed.url === (src ?? "") &&
        (parsed.title ?? null) === (title ?? null)
      ) {
        return rawSource;
      }
    } catch {}
  }
  const escapedAlt = escapeImageAlt(alt ?? "");
  const escapedUrl = escapeImageUrl(src ?? "");
  const titlePart = title ? ` "${escapeImageTitle(title)}"` : "";
  return `![${escapedAlt}](${escapedUrl}${titlePart})`;
}

function parseImageRawSource(
  raw: string,
): { alt: string; url: string; title: string | null } | null {
  const m = raw.match(/^!\[([^\]]*)\]\(\s*([^\s\)]+)(?:\s+"([^"]*)")?\s*\)$/);
  if (!m) return null;
  return { alt: m[1] ?? "", url: m[2] ?? "", title: m[3] ?? null };
}

function escapeImageAlt(alt: string): string {
  return alt.replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
}

function escapeImageUrl(url: string): string {
  return url
    .replace(/\\/g, "\\\\")
    .replace(/ /g, "%20")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function escapeImageTitle(title: string): string {
  return title.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

export function altFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

export function pmTableToMarkdown(node: ProseMirrorNode): string {
  return serializeGfmTable(node);
}

function wikiLinkToMarkdown(node: ProseMirrorNode): string {
  const { target, hash, display } = node.attrs as { target: string; hash: string; display: string };
  const address = target ? (hash ? `${target}#${hash}` : target) : `#${hash}`;
  if (display) return `[[${address}|${display}]]`;
  return `[[${address}]]`;
}

function textWithMarksToMarkdown(text: string, marks: readonly Mark[], rawSource = "") {
  const codeMark = marks.find((mark) => mark.type.name === "code");
  if (codeMark) return inlineCodeToMarkdown(text);

  let markdown = text;
  if (marks.some((mark) => mark.type.name === "strong")) {
    const strong = delimiterFor(text, rawSource, "strong");
    markdown = `${strong}${markdown}${strong}`;
  }
  if (marks.some((mark) => mark.type.name === "em")) {
    const em = delimiterFor(text, rawSource, "em");
    markdown = `${em}${markdown}${em}`;
  }
  if (marks.some((mark) => mark.type.name === "delete")) markdown = `~~${markdown}~~`;
  if (marks.some((mark) => mark.type.name === "mark")) markdown = `==${markdown}==`;
  // abbr has no inline Markdown syntax; the abbreviation definition block preserves it.
  if (marks.some((mark) => mark.type.name === "abbr")) markdown = `${markdown}`;
  const linkMark = marks.find((mark) => mark.type.name === "link");
  if (linkMark) {
    const title = linkMark.attrs.title ? ` "${String(linkMark.attrs.title)}"` : "";
    markdown = `[${markdown}](${String(linkMark.attrs.href)}${title})`;
  }
  return markdown;
}

function inlineCodeToMarkdown(text: string) {
  const fence = text.includes("`") ? "``" : "`";
  return `${fence}${text}${fence}`;
}

function mdastText(node: Mdastish): string {
  if ("value" in node && typeof node.value === "string") return normalizeSoftWraps(node.value);
  if (node.type === "break") return "\n";
  if (node.type === "footnoteReference") return `[^${node.identifier}]`;
  if (node.type === "image") return node.alt ?? "";
  if ("children" in node && Array.isArray(node.children))
    return node.children.map(mdastText).join("");
  return "";
}

export function normalizeSoftWraps(value: string): string {
  return value.replace(/\r?\n/g, " ");
}

export function outlineHeadingsFor(source: string): OutlineHeading[] {
  try {
    const tree = parseToTree(source);
    const slugs = buildHeadingSlugs(tree);
    return tree.children
      .filter((node): node is Heading => node.type === "heading" && node.depth <= 3)
      .map((node) => ({ depth: node.depth, text: nodeText(node), id: slugs.get(node) ?? "" }));
  } catch {
    return [];
  }
}

function hasInlineHtml(node: Mdastish): boolean {
  return "children" in node && Array.isArray(node.children)
    ? node.children.some((child) => child.type === "html" || hasInlineHtml(child))
    : false;
}

export function shouldParseMarkdownPaste(text: string) {
  return (
    text.includes("\n") ||
    /(^|\n)\s{0,3}(#{1,6}\s|>\s|[-*+]\s|\d+\.\s|```|~~~)/.test(text) ||
    /[*_`[\]]/.test(text)
  );
}
