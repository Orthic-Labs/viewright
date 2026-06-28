import { useMemo, type MutableRefObject } from "react";
import { createRoot, type Root as ReactRoot } from "react-dom/client";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";
import type { ListItem } from "mdast";
import type { OutlineHeading } from "./Outline";
import { parseToTree } from "./parseMarkdown";
import { buildBlocks } from "./detectors";
import { SemanticBlock } from "./components";
import { collectFootnotes, FootnotesContext } from "./footnotes";
import { buildHeadingSlugs, HeadingSlugContext } from "./headingSlugs";
import {
  MarkdownInteractionContext,
  MarkdownLinkContext,
  renderNodes,
  TableOfContentsContext,
} from "./renderNodes";

export interface ProtectedRenderContext {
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

export class RenderedRawBlockView implements NodeView {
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
