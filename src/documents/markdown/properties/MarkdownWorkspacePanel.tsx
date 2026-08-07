/**
 * Reachable Markdown authoring surfaces backed by one document core.
 *
 * This intentionally composes existing panels instead of recreating their
 * mutation paths: every change continues through the revisioned core bus.
 */

import { useState, type ReactNode } from "react";
import { MarkdownIssuesPanel } from "../analysis/MarkdownIssuesPanel";
import { useMarkdownAnalysis } from "../analysis/useMarkdownAnalysis";
import { MarkdownInsertMenu } from "../insert/MarkdownInsertMenu";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownPropertiesPanel } from "./MarkdownPropertiesPanel";
import { useMarkdownOutline } from "./useMarkdownOutline";
import type { OutlineNode } from "./markdownOutline";
import { MarkdownLinkPanel } from "../references/MarkdownLinkPanel";

type WorkspaceSurface = "issues" | "properties" | "outline" | "insert" | "links";

export function MarkdownWorkspacePanel({
  core,
  onJumpToRange,
  getInsertAt,
  caretOffset,
  documentPath,
  safeHtml,
  children,
}: {
  core: MarkdownDocumentCore;
  onJumpToRange: (range: { from: number; to: number }) => void;
  getInsertAt: () => number;
  caretOffset: number;
  documentPath?: string;
  safeHtml: boolean;
  children: ReactNode;
}): ReactNode {
  const [surface, setSurface] = useState<WorkspaceSurface | null>(null);
  const { analysis } = useMarkdownAnalysis({ core: surface === "issues" ? core : undefined, documentPath, safeHtml });
  const { nodes, activeNodeId } = useMarkdownOutline({ core: surface === "outline" ? core : undefined, caretOffset });
  const selectSurface = (next: WorkspaceSurface): void => {
    setSurface((current) => (current === next ? null : next));
  };

  return (
    <div className="flex h-full min-h-0 min-w-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          role="toolbar"
          aria-label="Markdown tools"
          className="no-print vr-chrome flex min-h-9 shrink-0 items-center gap-1 border-b border-line bg-panel-2 px-2 py-1 font-mono text-[11px] text-muted"
        >
          {!surface && <span className="mr-1 select-none text-paper">markdown</span>}
          <ToolButton item="insert" active={surface === "insert"} onSelect={selectSurface} />
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
          {(["issues", "outline", "properties", "links"] as const).map((item) => (
            <ToolButton key={item} item={item} active={surface === item} onSelect={selectSurface} />
          ))}
        </div>
        <div className="min-h-0 min-w-0 flex-1">{children}</div>
      </div>
      {surface && (
        <aside
          aria-label="Markdown inspector"
          className="vr-chrome flex min-h-0 w-72 max-w-[40%] shrink-0 flex-col border-l border-line bg-panel text-muted"
        >
          <header className="flex min-h-9 shrink-0 items-center justify-between border-b border-line px-3 font-mono text-[11px] text-paper">
            <span className="capitalize">{surface}</span>
            <button
              type="button"
              aria-label="Close Markdown inspector"
              title="Close Markdown inspector"
              onClick={() => setSurface(null)}
              className="vr-press vr-focus rounded px-2 py-1 text-muted hover:bg-ink hover:text-paper"
            >
              close
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
            {surface === "issues" && (
              <MarkdownIssuesPanel analysis={analysis} core={core} onJumpToRange={onJumpToRange} />
            )}
            {surface === "properties" && <MarkdownPropertiesPanel core={core} />}
            {surface === "outline" && (
              <MarkdownOutlineTree nodes={nodes} activeNodeId={activeNodeId} onJump={onJumpToRange} />
            )}
            {surface === "insert" && <MarkdownInsertMenu core={core} insertAt={getInsertAt()} />}
            {surface === "links" && (
              <MarkdownLinkPanel core={core} documentPath={documentPath} getInsertAt={getInsertAt} />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

function ToolButton({
  item,
  active,
  onSelect,
}: {
  item: WorkspaceSurface;
  active: boolean;
  onSelect: (item: WorkspaceSurface) => void;
}): ReactNode {
  const label = item[0].toUpperCase() + item.slice(1);
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={`${active ? "Close" : "Open"} ${item}`}
      onClick={() => onSelect(item)}
      className={`vr-press vr-focus rounded px-2 py-1 hover:bg-ink hover:text-paper ${active ? "bg-ink text-copper-hi" : ""}`}
    >
      {item}
    </button>
  );
}

function MarkdownOutlineTree({
  nodes,
  activeNodeId,
  onJump,
}: {
  nodes: readonly OutlineNode[];
  activeNodeId: string | null;
  onJump: (range: { from: number; to: number }) => void;
}): ReactNode {
  if (nodes.length === 0) return <div data-testid="markdown-outline-empty">No headings</div>;
  return (
    <nav aria-label="Document outline" data-testid="markdown-outline">
      {nodes.map((node) => (
        <OutlineItem key={node.id} node={node} activeNodeId={activeNodeId} onJump={onJump} />
      ))}
    </nav>
  );
}

function OutlineItem({
  node,
  activeNodeId,
  onJump,
}: {
  node: OutlineNode;
  activeNodeId: string | null;
  onJump: (range: { from: number; to: number }) => void;
}): ReactNode {
  return (
    <div className="min-w-0" style={{ paddingLeft: Math.max(0, node.level - 1) * 10 }}>
      <button
        type="button"
        aria-current={activeNodeId === node.id ? "location" : undefined}
        onClick={() => onJump(node.range)}
        className="w-full truncate text-left text-xs hover:text-paper"
      >
        {node.kind === "heading" ? `H${node.level} ` : ""}
        {node.title}
      </button>
      {node.children.map((child) => (
        <OutlineItem key={child.id} node={child} activeNodeId={activeNodeId} onJump={onJump} />
      ))}
    </div>
  );
}
