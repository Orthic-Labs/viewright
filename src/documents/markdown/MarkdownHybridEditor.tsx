import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { createRoot, type Root as ReactRoot } from "react-dom/client";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { type Mark, type Node as ProseMirrorNode, type NodeSpec, Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView, type NodeView } from "prosemirror-view";
import type { Heading, ListItem, PhrasingContent, Root, RootContent } from "mdast";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import type { TextNodeMapping } from "../searchUtils";
import { applyHighlights, clearHighlights, findLiteralMatches, getVisibleTextNodes, mapOffsetToDOM } from "../searchUtils";
import { selectElementContents } from "../scopedSelectAll";
import { parseToTree } from "./parseMarkdown";
import { sourceSliceForPosition } from "./pmMarkdownSerialize";
import { buildBlocks } from "./detectors";
import { nodeText } from "./detectors/nodeText";
import { SemanticBlock } from "./components";
import { collectFootnotes, FootnotesContext } from "./footnotes";
import { buildHeadingSlugs, HeadingSlugContext } from "./headingSlugs";
import { MarkdownInteractionContext, MarkdownLinkContext, renderNodes, TableOfContentsContext } from "./renderNodes";
import type { OutlineHeading } from "./Outline";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave?: () => void;
  onEditorReady?: (view: EditorView | null) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  documentPath?: string;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
}

type Mdastish = Root | RootContent;

const markdownHybridSchema = new Schema({
  nodes: {
    doc: { content: "block+", attrs: { trailing: { default: "" } } },
    paragraph: blockSpec("p"),
    heading: {
      ...blockSpec("h1"),
      attrs: {
        level: { default: 1 },
        prefix: { default: "" },
        rawSource: { default: "" },
        rawText: { default: "" },
      },
      toDOM(node) {
        return [`h${node.attrs.level}`, 0];
      },
    },
    blockquote: {
      ...containerBlockSpec("blockquote"),
      content: "block+",
      toDOM: () => ["blockquote", 0],
    },
    bullet_list: {
      ...containerBlockSpec("ul"),
      content: "list_item+",
      toDOM: () => ["ul", 0],
    },
    ordered_list: {
      ...containerBlockSpec("ol"),
      content: "list_item+",
      attrs: {
        ...containerAttrs(),
        start: { default: 1 },
      },
      toDOM(node) {
        return node.attrs.start > 1 ? ["ol", { start: node.attrs.start }, 0] : ["ol", 0];
      },
    },
    list_item: {
      content: "paragraph block*",
      attrs: {
        rawText: { default: "" },
      },
      toDOM: () => ["li", 0],
    },
    raw_block: {
      group: "block",
      atom: true,
      selectable: true,
      attrs: {
        prefix: { default: "" },
        rawSource: { default: "" },
        mdastType: { default: "unknown" },
        sourceLine: { default: 1 },
      },
      toDOM(node) {
        return [
          "pre",
          { "data-vr-raw-block": node.attrs.mdastType, contenteditable: "false" },
          ["code", node.attrs.rawSource],
        ];
      },
    },
    text: { group: "inline" },
  },
  marks: {
    strong: {
      toDOM: () => ["strong", 0],
    },
    em: {
      toDOM: () => ["em", 0],
    },
    code: {
      code: true,
      inclusive: false,
      toDOM: () => ["code", 0],
    },
    delete: {
      toDOM: () => ["s", 0],
    },
    link: {
      attrs: {
        href: { default: "" },
        title: { default: null },
      },
      inclusive: false,
      toDOM(node) {
        const attrs: Record<string, string> = { href: node.attrs.href, rel: "noreferrer" };
        if (node.attrs.title) attrs.title = node.attrs.title;
        return ["a", attrs, 0];
      },
    },
  },
});

function blockSpec(tag: "p" | "h1"): NodeSpec {
  return {
    content: "inline*",
    group: "block",
    attrs: {
      prefix: { default: "" },
      rawSource: { default: "" },
      rawText: { default: "" },
    },
    toDOM: () => [tag, 0],
  };
}

function containerAttrs() {
  return {
    prefix: { default: "" },
    rawSource: { default: "" },
    rawText: { default: "" },
  };
}

function containerBlockSpec(tag: "blockquote" | "ul" | "ol"): NodeSpec {
  return {
    group: "block",
    attrs: containerAttrs(),
    toDOM: () => [tag, 0],
  };
}

function markdownToPmDoc(source: string) {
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
    if (typeof start !== "number" || typeof end !== "number" || start < priorEnd || end < start) {
      return rawDocFromSource(source, "missing-position");
    }
    blocks.push(mdastBlockToPm(source, child, source.slice(priorEnd, start)));
    priorEnd = end;
  }
  if (!blocks.length) {
    blocks.push(markdownHybridSchema.nodes.paragraph.create({ rawSource: "", rawText: "" }));
  }
  return markdownHybridSchema.nodes.doc.create({ trailing: source.slice(priorEnd) }, blocks);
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
    if (!inlineContent || (!isPlainHeadingSource(rawSource, node.depth, text) && !rawSource.startsWith("#".repeat(node.depth)))) {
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
    const children = childBlocksToPm(source, node.children);
    if (!children) return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    return markdownHybridSchema.nodes.blockquote.create(
      { prefix, rawSource, rawText: mdastText(node) },
      children,
    );
  }
  if (node.type === "list" && !node.children.some((item) => typeof item.checked === "boolean")) {
    const items = node.children.map((item) => listItemToPm(source, item));
    if (items.some((item) => !item)) return rawBlock(prefix, rawSource, node.type, node.position?.start.line);
    const type = node.ordered ? markdownHybridSchema.nodes.ordered_list : markdownHybridSchema.nodes.bullet_list;
    return type.create(
      { prefix, rawSource, rawText: mdastText(node), start: node.start ?? 1 },
      items as ProseMirrorNode[],
    );
  }
  // Phase 1B edits only syntax-free prose. Anything with Markdown structure stays source-owned.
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
  return markdownHybridSchema.nodes.list_item.create({ rawText: mdastText(item as RootContent) }, children);
}

function rawBlock(prefix: string, rawSource: string, mdastType: string, sourceLine = 1) {
  return markdownHybridSchema.nodes.raw_block.create({
    prefix,
    rawSource,
    mdastType,
    sourceLine,
  });
}

function isPlainHeadingSource(rawSource: string, depth: number, text: string) {
  const marker = "#".repeat(Math.min(Math.max(depth, 1), 6));
  return rawSource === (text ? `${marker} ${text}` : marker);
}

function inlineContentFromMdast(node: Mdastish | PhrasingContent, marks: Mark[] = []): ProseMirrorNode[] | null {
  if (node.type === "text") {
    return node.value ? [markdownHybridSchema.text(node.value, marks)] : [];
  }
  if (node.type === "inlineCode") {
    return node.value ? [markdownHybridSchema.text(node.value, [markdownHybridSchema.marks.code.create()])] : [];
  }
  if (node.type === "break") {
    return [markdownHybridSchema.text("\n", marks)];
  }
  if (node.type === "strong") return inlineChildren(node, withMark(marks, "strong"));
  if (node.type === "emphasis") return inlineChildren(node, withMark(marks, "em"));
  if (node.type === "delete") return inlineChildren(node, withMark(marks, "delete"));
  if (node.type === "link") {
    return inlineChildren(
      node,
      withMark(marks, "link", {
        href: node.url,
        title: node.title ?? null,
      }),
    );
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
  name: "strong" | "em" | "code" | "delete" | "link",
  attrs?: Record<string, unknown>,
) {
  const type = markdownHybridSchema.marks[name];
  return [...marks.filter((mark) => mark.type !== type), type.create(attrs)];
}

function pmDocToMarkdown(doc: ProseMirrorNode) {
  let markdown = "";
  doc.forEach((node) => {
    markdown += (node.attrs.prefix ?? "") + pmBlockToMarkdown(node);
  });
  return markdown + (doc.attrs.trailing ?? "");
}

function pmBlockToMarkdown(node: ProseMirrorNode) {
  if (node.type.name === "raw_block") return node.attrs.rawSource ?? "";
  if (node.textContent === node.attrs.rawText) {
    return node.attrs.rawSource;
  }
  const inline = pmInlineToMarkdown(node);
  if (node.type.name === "heading") return `${"#".repeat(node.attrs.level)} ${inline}`;
  if (node.type.name === "blockquote") return pmBlockquoteToMarkdown(node);
  if (node.type.name === "bullet_list" || node.type.name === "ordered_list") return pmListToMarkdown(node);
  return inline;
}

function pmBlockquoteToMarkdown(node: ProseMirrorNode) {
  const markdown = childBlocksToMarkdown(node).split("\n");
  return markdown.map((line) => (line ? `> ${line}` : ">")).join("\n");
}

function pmListToMarkdown(node: ProseMirrorNode) {
  const ordered = node.type.name === "ordered_list";
  let index = Number(node.attrs.start ?? 1);
  const lines: string[] = [];
  node.forEach((item) => {
    const marker = ordered ? `${index++}. ` : "- ";
    const itemLines = childBlocksToMarkdown(item).split("\n");
    lines.push(marker + (itemLines[0] ?? ""));
    for (const line of itemLines.slice(1)) lines.push(`  ${line}`);
  });
  return lines.join("\n");
}

function childBlocksToMarkdown(node: ProseMirrorNode) {
  const blocks: string[] = [];
  node.forEach((child) => {
    blocks.push(pmBlockToMarkdown(child));
  });
  return blocks.join("\n");
}

function pmInlineToMarkdown(node: ProseMirrorNode) {
  let markdown = "";
  node.forEach((child) => {
    if (!child.isText) {
      markdown += child.textContent;
      return;
    }
    markdown += textWithMarksToMarkdown(child.text ?? "", child.marks);
  });
  return markdown;
}

function textWithMarksToMarkdown(text: string, marks: readonly Mark[]) {
  const codeMark = marks.find((mark) => mark.type.name === "code");
  if (codeMark) return inlineCodeToMarkdown(text);

  let markdown = text;
  if (marks.some((mark) => mark.type.name === "strong")) markdown = `**${markdown}**`;
  if (marks.some((mark) => mark.type.name === "em")) markdown = `*${markdown}*`;
  if (marks.some((mark) => mark.type.name === "delete")) markdown = `~~${markdown}~~`;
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
  if ("value" in node && typeof node.value === "string") return node.value;
  if (node.type === "break") return "\n";
  if (node.type === "footnoteReference") return `[^${node.identifier}]`;
  if (node.type === "image") return node.alt ?? "";
  if ("children" in node && Array.isArray(node.children)) return node.children.map(mdastText).join("");
  return "";
}

function outlineHeadingsFor(source: string): OutlineHeading[] {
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

const EMPTY_SEARCH: SearchResult = { count: 0, activeIndex: -1 };

function isBlankDoc(doc: ProseMirrorNode) {
  return doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.textContent === "";
}

function shouldParseMarkdownPaste(text: string) {
  return (
    text.includes("\n") ||
    /(^|\n)\s{0,3}(#{1,6}\s|>\s|[-*+]\s|\d+\.\s|```|~~~)/.test(text) ||
    /[*_`[\]]/.test(text)
  );
}

function selectBlockFromLeftEdge(root: HTMLElement, event: MouseEvent, gutterRoot: HTMLElement = root): boolean {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target as HTMLElement | null;
  if (!target || target.closest("a,button,input,select,textarea,[role='button']")) return false;
  const selector = "[data-vr-protected-block],p,h1,h2,h3,h4,h5,h6,blockquote,li,pre";
  const block =
    target.closest<HTMLElement>(selector) ??
    Array.from(root.querySelectorAll<HTMLElement>(selector)).find((candidate) => {
      const rect = candidate.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
  if (!block || !root.contains(block)) return false;
  const rect = block.getBoundingClientRect();
  const rootRect = gutterRoot.getBoundingClientRect();
  if (event.clientX < rootRect.left || event.clientX >= rect.left) return false;
  event.preventDefault();
  event.stopPropagation();
  selectElementContents(block);
  return true;
}

interface ProtectedRenderContext {
  documentPath?: string;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
  sourceHeadings: OutlineHeading[];
}

function RenderedProtectedMarkdownBlock({
  source,
  mdastType,
  renderContext,
  onTaskToggle,
}: {
  source: string;
  mdastType: string;
  renderContext: ProtectedRenderContext;
  onTaskToggle?: (item: ListItem, checked: boolean) => void;
}) {
  const showRawSource = mdastType === "html";
  const rendered = useMemo(() => {
    if (showRawSource) return null;
    try {
      const tree = parseToTree(source);
      return {
        blocks: buildBlocks(tree.children),
        footnotes: collectFootnotes(tree),
        headingSlugs: buildHeadingSlugs(tree),
      };
    } catch {
      return null;
    }
  }, [showRawSource, source]);

  if (showRawSource || !rendered) {
    return (
      <pre data-vr-raw-block={mdastType}>
        <code>{source}</code>
      </pre>
    );
  }

  return (
    <FootnotesContext.Provider value={rendered.footnotes}>
      <HeadingSlugContext.Provider value={rendered.headingSlugs}>
        <TableOfContentsContext.Provider value={renderContext.sourceHeadings}>
          <MarkdownLinkContext.Provider value={renderContext.documentPath ? renderContext : null}>
            <MarkdownInteractionContext.Provider value={onTaskToggle ? { onTaskToggle } : null}>
              <div className="vr-pm-protected-markdown">
                {rendered.blocks.map((block, blockIndex) =>
                  block.kind === "plain" ? (
                    <div key={blockIndex}>
                      {block.nodes.map((node, nodeIndex) => (
                        <div key={nodeIndex}>{renderNodes([node])}</div>
                      ))}
                    </div>
                  ) : (
                    <SemanticBlock key={blockIndex} block={block} />
                  ),
                )}
              </div>
            </MarkdownInteractionContext.Provider>
          </MarkdownLinkContext.Provider>
        </TableOfContentsContext.Provider>
      </HeadingSlugContext.Provider>
    </FootnotesContext.Provider>
  );
}

class RenderedRawBlockView implements NodeView {
  dom: HTMLElement;
  private root: ReactRoot;
  private node: ProseMirrorNode;

  constructor(
    node: ProseMirrorNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private renderContextRef: MutableRefObject<ProtectedRenderContext>,
  ) {
    this.node = node;
    this.dom = document.createElement("div");
    this.dom.className = "vr-pm-protected-block";
    this.dom.contentEditable = "false";
    this.dom.title = "Double-click to edit this block in source";
    this.dom.addEventListener("dblclick", this.openSource);
    this.root = createRoot(this.dom);
    this.render(node);
  }

  update(node: ProseMirrorNode) {
    if (node.type.name !== "raw_block") return false;
    this.node = node;
    this.render(node);
    return true;
  }

  stopEvent() {
    return true;
  }

  ignoreMutation() {
    return true;
  }

  destroy() {
    this.dom.removeEventListener("dblclick", this.openSource);
    this.root.unmount();
  }

  private render(node: ProseMirrorNode) {
    const mdastType = String(node.attrs.mdastType ?? "unknown");
    this.dom.dataset.vrProtectedBlock = mdastType;
    this.dom.dataset.vrSourceLine = String(node.attrs.sourceLine ?? 1);
    this.root.render(
      <RenderedProtectedMarkdownBlock
        source={String(node.attrs.rawSource ?? "")}
        mdastType={mdastType}
        renderContext={this.renderContextRef.current}
        onTaskToggle={this.toggleTask}
      />,
    );
  }

  private toggleTask = (item: ListItem, checked: boolean) => {
    const rawSource = String(this.node.attrs.rawSource ?? "");
    const nextSource = toggleTaskItemSource(rawSource, item, checked);
    if (nextSource === rawSource) return;
    const pos = this.getPos();
    if (typeof pos !== "number") return;
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, {
        ...this.node.attrs,
        rawSource: nextSource,
      }),
    );
  };

  private openSource = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a,button,input,select,textarea,[role='button']")) return;
    const line = Number(this.node.attrs.sourceLine ?? 1);
    if (!Number.isFinite(line) || line <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.renderContextRef.current.onSourceJump?.(line);
  };
}

function toggleTaskItemSource(source: string, item: ListItem, checked: boolean) {
  const start = item.position?.start.offset;
  if (typeof start !== "number") return source;
  const end = source.indexOf("\n", start);
  const lineEnd = end === -1 ? source.length : end;
  const line = source.slice(start, lineEnd);
  const nextLine = line.replace(
    /^(\s*(?:[-+*]|\d+[.)])\s+\[)[ xX](\])/,
    `$1${checked ? "x" : " "}$2`,
  );
  return nextLine === line ? source : source.slice(0, start) + nextLine + source.slice(lineEnd);
}

function replaceWholeDocumentWithMarkdown(view: EditorView, source: string) {
  const nextDoc = markdownToPmDoc(source);
  const transaction = view.state.tr
    .replaceWith(0, view.state.doc.content.size, nextDoc.content)
    .setDocAttribute("trailing", nextDoc.attrs.trailing ?? "");
  view.dispatch(transaction.setSelection(TextSelection.atEnd(transaction.doc)).scrollIntoView());
}

function searchMappingsFor(root: HTMLElement): { text: string; mappings: TextNodeMapping[] } {
  const visible = getVisibleTextNodes(root);
  let text = "";
  const mappings: TextNodeMapping[] = [];
  let previousBlock: Element | null = null;
  for (const mapping of visible) {
    const block = topLevelBlockFor(root, mapping.node);
    if (previousBlock && block && block !== previousBlock) text += "\n";
    const value = mapping.node.nodeValue ?? "";
    mappings.push({ node: mapping.node, start: text.length, end: text.length + value.length });
    text += value;
    previousBlock = block;
  }
  return { text, mappings };
}

function topLevelBlockFor(root: HTMLElement, node: Node): Element | null {
  let current = node.parentElement;
  let candidate: Element | null = null;
  while (current && current !== root) {
    candidate = current;
    current = current.parentElement;
  }
  return candidate;
}

export function MarkdownHybridEditor({
  text,
  onChange,
  onSave,
  onEditorReady,
  registerSearchProvider,
  documentPath,
  onOpenPath,
  onSourceJump,
}: Props) {
  const sourceHeadings = useMemo(() => outlineHeadingsFor(text), [text]);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latestTextRef = useRef(text);
  latestTextRef.current = text;
  const composingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onEditorReadyRef = useRef(onEditorReady);
  const renderContextRef = useRef<ProtectedRenderContext>({
    documentPath,
    onOpenPath,
    onSourceJump,
    sourceHeadings,
  });
  const searchStateRef = useRef<{ query: string; options: SearchOptions; activeIndex: number }>({
    query: "",
    options: { matchCase: false, wholeWord: false },
    activeIndex: -1,
  });

  useEffect(() => {
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onEditorReadyRef.current = onEditorReady;
    renderContextRef.current = { documentPath, onOpenPath, onSourceJump, sourceHeadings };
  }, [onChange, onSave, onEditorReady, documentPath, onOpenPath, onSourceJump, sourceHeadings]);

  const emitChange = useCallback((doc: ProseMirrorNode) => {
    onChangeRef.current(pmDocToMarkdown(doc));
  }, []);

  const runFind = useCallback((query: string, options: SearchOptions, requestedIndex = 0): SearchResult => {
    const view = viewRef.current;
    if (!view || !query) {
      clearHighlights();
      searchStateRef.current = { query, options, activeIndex: -1 };
      return EMPTY_SEARCH;
    }

    const { text: flatText, mappings } = searchMappingsFor(view.dom);
    const matches = findLiteralMatches(flatText, query, options);
    if (!matches.length) {
      clearHighlights();
      searchStateRef.current = { query, options, activeIndex: -1 };
      return EMPTY_SEARCH;
    }

    const activeIndex = ((requestedIndex % matches.length) + matches.length) % matches.length;
    const ranges = matches.map((match) => {
      const start = mapOffsetToDOM(mappings, match.start);
      const end = mapOffsetToDOM(mappings, match.end);
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    });
    applyHighlights(ranges, activeIndex);
    ranges[activeIndex]?.startContainer.parentElement?.scrollIntoView?.({ block: "center" });
    searchStateRef.current = { query, options, activeIndex };
    return { count: matches.length, activeIndex };
  }, []);

  const stepFind = useCallback(
    (direction: 1 | -1): SearchResult => {
      const state = searchStateRef.current;
      if (!state.query || state.activeIndex < 0) return EMPTY_SEARCH;
      return runFind(state.query, state.options, state.activeIndex + direction);
    },
    [runFind],
  );

  const refreshFind = useCallback(() => {
    const state = searchStateRef.current;
    if (state.query) runFind(state.query, state.options, state.activeIndex);
  }, [runFind]);

  const focusFromShell = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const view = viewRef.current;
    const target = event.target as HTMLElement | null;
    if (!view || target?.closest(".ProseMirror")) return;
    if (selectBlockFromLeftEdge(view.dom, event.nativeEvent, event.currentTarget)) return;
    event.preventDefault();
    view.focus();
  }, []);

  const createState = useCallback(
    (source: string) =>
      EditorState.create({
        doc: markdownToPmDoc(source),
        plugins: [
          history(),
          keymap({
            "Mod-s": () => {
              if (!onSaveRef.current) return false;
              onSaveRef.current();
              return true;
            },
            "Mod-z": undo,
            "Mod-y": redo,
            "Mod-Shift-z": redo,
          }),
          keymap(baseKeymap),
        ],
      }),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView(host, {
      state: createState(latestTextRef.current),
      nodeViews: {
        raw_block: (node, view, getPos) =>
          new RenderedRawBlockView(node, view, getPos as () => number | undefined, renderContextRef),
      },
      attributes: {
        role: "textbox",
        "aria-label": "Markdown Hybrid editor",
        "aria-multiline": "true",
        class: "vr-pm-markdown-doc",
      },
      handleDOMEvents: {
        mousedown: (nextView, event) => selectBlockFromLeftEdge(nextView.dom, event as MouseEvent),
        compositionstart: () => {
          composingRef.current = true;
          return false;
        },
        compositionend: (nextView) => {
          composingRef.current = false;
          queueMicrotask(() => {
            if (viewRef.current === nextView) emitChange(nextView.state.doc);
          });
          return false;
        },
        paste: (nextView, event) => {
          const clipboardEvent = event as ClipboardEvent;
          const pastedText = clipboardEvent.clipboardData?.getData("text/plain") ?? "";
          if (!pastedText || !shouldParseMarkdownPaste(pastedText)) return false;

          event.preventDefault();
          if (isBlankDoc(nextView.state.doc)) {
            replaceWholeDocumentWithMarkdown(nextView, pastedText);
            return true;
          }

          const pastedDoc = markdownToPmDoc(pastedText);
          nextView.dispatch(
            nextView.state.tr.replaceSelection(pastedDoc.slice(0, pastedDoc.content.size)).scrollIntoView(),
          );
          return true;
        },
      },
      dispatchTransaction(transaction) {
        const nextState = view.state.apply(transaction);
        view.updateState(nextState);
        if (transaction.docChanged && !composingRef.current && !view.composing) {
          emitChange(nextState.doc);
          queueMicrotask(refreshFind);
        }
      },
    });
    viewRef.current = view;
    onEditorReadyRef.current?.(view);
    return () => {
      if (viewRef.current === view) viewRef.current = null;
      onEditorReadyRef.current?.(null);
      clearHighlights();
      view.destroy();
    };
  }, [createState, emitChange, refreshFind]);

  useEffect(() => {
    if (!registerSearchProvider) return;
    const provider: SearchProvider = {
      kind: "markdown-preview",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: runFind,
      next: () => stepFind(1),
      prev: () => stepFind(-1),
      seek: (matchIndex) => {
        const state = searchStateRef.current;
        if (state.query) runFind(state.query, state.options, matchIndex);
      },
      close: () => {
        searchStateRef.current = {
          query: "",
          options: searchStateRef.current.options,
          activeIndex: -1,
        };
        clearHighlights();
      },
    };
    registerSearchProvider(provider);
    return () => {
      provider.close();
      registerSearchProvider(null);
    };
  }, [registerSearchProvider, runFind, stepFind]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || pmDocToMarkdown(view.state.doc) === text) return;
    view.updateState(createState(text));
    refreshFind();
  }, [createState, refreshFind, text]);

  return (
    <div className="h-full min-h-0 min-w-0 overflow-auto bg-ink">
      <div ref={hostRef} className="min-h-full px-8 py-6" onMouseDown={focusFromShell} />
    </div>
  );
}
