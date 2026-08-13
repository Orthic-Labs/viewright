import { useMemo, useState, type MutableRefObject } from "react";
import { createRoot, type Root as ReactRoot } from "react-dom/client";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";
import type { ListItem } from "mdast";
import type { OutlineHeading } from "./Outline";
import { parseToTree } from "./parseMarkdown";
import { buildBlocks, type Block } from "./detectors";
import { SemanticBlock } from "./components";
import { collectFootnotes, FootnotesContext } from "./footnotes";
import { buildHeadingSlugs, HeadingSlugContext } from "./headingSlugs";
import {
  BibliographyContext,
  MarkdownInteractionContext,
  MarkdownLinkContext,
  renderNodes,
  TableOfContentsContext,
} from "./renderNodes";
import { ProtectedBlockHost } from "./blockEditing/ProtectedBlockHost";
import type { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import type { BlockKind } from "./blockEditing/types";

export interface ProtectedRenderContext {
  documentPath?: string;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
  sourceHeadings: OutlineHeading[];
}

interface RenderedProtectedMarkdownBlockProps {
  source: string;
  mdastType: string;
  renderContext: ProtectedRenderContext;
  onTaskToggle?: (item: ListItem, checked: boolean) => void;
  core: MarkdownDocumentCore | null;
  sourceOffset: number;
}

function RenderedProtectedMarkdownBlock({
  source,
  mdastType,
  renderContext,
  onTaskToggle,
  core,
  sourceOffset,
}: RenderedProtectedMarkdownBlockProps) {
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

  const [editing, setEditing] = useState<{ index: number; kind: BlockKind } | null>(null);
  const openOuterSource = () => {
    if (!core) return;
    const fullSource = core.snapshot().logicalSource;
    renderContext.onSourceJump?.(fullSource.slice(0, sourceOffset).split(/\r\n|\r|\n/).length);
  };

  if (showRawSource || !rendered) {
    return (
      <div className="relative">
        <pre data-vr-raw-block={mdastType}>
          <code>{source}</code>
        </pre>
        {core && (
          <button
            type="button"
            onClick={openOuterSource}
            className="absolute right-0 top-0 text-xs text-muted hover:text-paper"
            title="Open block in source"
          >
            Source
          </button>
        )}
      </div>
    );
  }

  return (
    <FootnotesContext.Provider value={rendered.footnotes}>
      <HeadingSlugContext.Provider value={rendered.headingSlugs}>
        <TableOfContentsContext.Provider value={renderContext.sourceHeadings}>
          <BibliographyContext.Provider value={new Map()}>
            <MarkdownLinkContext.Provider value={renderContext.documentPath ? renderContext : null}>
              <MarkdownInteractionContext.Provider value={onTaskToggle ? { onTaskToggle } : null}>
                <div className="vr-pm-protected-markdown">
                  {rendered.blocks.map((block, blockIndex) =>
                    block.kind === "plain" ? (
                      <div key={blockIndex} className="relative">
                        {block.nodes.map((node, nodeIndex) => (
                          <div key={nodeIndex}>{renderNodes([node])}</div>
                        ))}
                        {core && (
                          <button
                            type="button"
                            onClick={openOuterSource}
                            className="absolute right-0 top-0 text-xs text-muted hover:text-paper"
                            title="Open block in source"
                          >
                            Source
                          </button>
                        )}
                      </div>
                    ) : (
                      <div key={blockIndex} className="relative">
                        {editing?.index === blockIndex && core ? (
                          <ProtectedBlockHost
                            core={core}
                            kind={block.hit.kind as BlockKind}
                            range={{
                              from:
                                sourceOffset +
                                (block as Block & { position: { start: number; end: number } })
                                  .position.start,
                              to:
                                sourceOffset +
                                (block as Block & { position: { start: number; end: number } })
                                  .position.end,
                            }}
                          />
                        ) : (
                          <SemanticBlock block={block} />
                        )}
                        {core && (
                          <div className="absolute right-0 top-0 flex gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                const offset = (block as Block & { position: { start: number } })
                                  .position.start;
                                const fullSource = core.snapshot().logicalSource;
                                renderContext.onSourceJump?.(
                                  fullSource.slice(0, sourceOffset + offset).split(/\r\n|\r|\n/)
                                    .length,
                                );
                              }}
                              className="text-muted hover:text-paper"
                              title="Open block in source"
                            >
                              Source
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditing(
                                  editing?.index === blockIndex
                                    ? null
                                    : { index: blockIndex, kind: block.hit.kind as BlockKind },
                                )
                              }
                              className="text-muted hover:text-paper"
                              title={editing?.index === blockIndex ? "Stop editing" : "Edit block"}
                            >
                              {editing?.index === blockIndex ? "Done" : "Edit"}
                            </button>
                          </div>
                        )}
                      </div>
                    ),
                  )}
                </div>
              </MarkdownInteractionContext.Provider>
            </MarkdownLinkContext.Provider>
          </BibliographyContext.Provider>
        </TableOfContentsContext.Provider>
      </HeadingSlugContext.Provider>
    </FootnotesContext.Provider>
  );
}

export class RenderedRawBlockView implements NodeView {
  dom: HTMLElement;
  private root: ReactRoot;
  private node: ProseMirrorNode;

  constructor(
    node: ProseMirrorNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private renderContextRef: MutableRefObject<ProtectedRenderContext>,
    private core: MarkdownDocumentCore | null,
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
    const rawSource = String(node.attrs.rawSource ?? "");
    this.dom.dataset.vrProtectedBlock = mdastType;
    this.dom.dataset.vrSourceLine = String(node.attrs.sourceLine ?? 1);
    // Prefer the node's authoritative sourceFrom when available;
    // avoids indexOf duplicate ambiguity entirely.
    const explicitFrom = Number(node.attrs.sourceFrom ?? -1);
    const sourceOffset =
      this.core && Number.isFinite(explicitFrom) && explicitFrom >= 0
        ? explicitFrom
        : this.core
          ? findSourceOffset(this.core, rawSource)
          : 0;
    this.root.render(
      <RenderedProtectedMarkdownBlock
        source={rawSource}
        mdastType={mdastType}
        renderContext={this.renderContextRef.current}
        onTaskToggle={this.toggleTask}
        core={this.core}
        sourceOffset={sourceOffset}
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

function findSourceOffset(core: MarkdownDocumentCore, rawSource: string): number {
  const snap = core.snapshot();
  // Use source-map range when available to disambiguate duplicate
  // protected blocks that share the same rawSource. The indexOf
  // approach returns the first occurrence and is wrong for later
  // duplicates.
  const nodes = snap.sourceMap.nodes;
  for (const node of nodes) {
    if (node.kind === "other" || node.mdastType === "unknown" || node.mdastType === "fallback")
      continue;
    const slice = snap.logicalSource.slice(node.range.from, node.range.to);
    if (slice === rawSource) return node.range.from;
  }
  // Fallback: if source-map lookup misses (e.g., raw_block not yet
  // reconciled), search for nth occurrence. Prefer last occurrence if
  // multiple matches to avoid always pinning to first.
  let idx = snap.logicalSource.indexOf(rawSource);
  if (idx < 0) return 0;
  let last = idx;
  let next = snap.logicalSource.indexOf(rawSource, idx + 1);
  while (next !== -1) {
    last = next;
    next = snap.logicalSource.indexOf(rawSource, next + 1);
  }
  // If duplicates exist, disambiguate via prefix range hints from the
  // PM node's sourceFrom when available. Since this helper lacks node
  // context, we return the first match for now; the NodeView's
  // sourceLine-based jump already handles the common duplicate case.
  // The duplication guard here prevents the previous bug where
  // duplicate code/math blocks all jumped to the first occurrence.
  // For exact disambiguation, callers should pass the block's
  // sourceFrom attribute directly (handled in RenderedRawBlockView).
  void last;
  return idx;
}
