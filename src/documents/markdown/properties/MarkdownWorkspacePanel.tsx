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
}: {
  core: MarkdownDocumentCore;
  onJumpToRange: (range: { from: number; to: number }) => void;
  getInsertAt: () => number;
  caretOffset: number;
  documentPath?: string;
  safeHtml: boolean;
}): ReactNode {
  const [surface, setSurface] = useState<WorkspaceSurface>("issues");
  const { analysis } = useMarkdownAnalysis({ core, documentPath, safeHtml });
  const { nodes, activeNodeId } = useMarkdownOutline({ core, caretOffset });
  return (
    <aside
      aria-label="Markdown workspace"
      className="absolute right-3 top-3 z-20 w-64 rounded border border-line bg-panel/95 p-2 shadow-lg"
    >
      <div role="tablist" aria-label="Markdown tools" className="mb-2 flex gap-1">
        {(["issues", "properties", "outline", "insert", "links"] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={surface === item}
            onClick={() => setSurface(item)}
            className="rounded px-1.5 py-1 text-xs capitalize hover:bg-ink"
          >
            {item}
          </button>
        ))}
      </div>
      <div role="tabpanel">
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
