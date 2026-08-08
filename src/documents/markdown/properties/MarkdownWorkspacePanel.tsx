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
  const { analysis } = useMarkdownAnalysis({
    core: surface === "issues" ? core : undefined,
    documentPath,
    safeHtml,
  });
  const { nodes, activeNodeId } = useMarkdownOutline({
    core: surface === "outline" ? core : undefined,
    caretOffset,
  });
  const selectSurface = (next: WorkspaceSurface): void => {
    setSurface((current) => (current === next ? null : next));
  };

  return (
    <div className="flex h-full min-h-0 min-w-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          role="toolbar"
          aria-label="Markdown tools"
          className="no-print vr-chrome flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-panel-2 px-3 text-muted [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <span className="mr-1 flex shrink-0 select-none items-center pr-2 text-paper">
            <span className="grid h-6 min-w-7 place-items-center rounded border border-copper/50 bg-copper/10 font-mono text-[9px] tracking-wide">
              MD
            </span>
          </span>
          <span aria-hidden="true" className="mr-1 h-5 w-px shrink-0 bg-line" />
          <ToolButton item="insert" active={surface === "insert"} onSelect={selectSurface} />
          {(["issues", "outline", "properties", "links"] as const).map((item) => (
            <ToolButton key={item} item={item} active={surface === item} onSelect={selectSurface} />
          ))}
        </div>
        <div className="min-h-0 min-w-0 flex-1">{children}</div>
      </div>
      {surface && (
        <aside
          aria-label="Markdown inspector"
          className="vr-chrome flex min-h-0 w-80 max-w-[42%] shrink-0 flex-col border-l border-line bg-panel text-muted shadow-[-10px_0_30px_rgba(0,0,0,0.12)]"
        >
          <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <div className="flex items-center gap-2 font-sans text-xs font-semibold text-paper">
              <ToolIcon item={surface} />
              <span className="capitalize">{surface}</span>
            </div>
            <button
              type="button"
              aria-label="Close Markdown inspector"
              title="Close Markdown inspector"
              onClick={() => setSurface(null)}
              className="vr-press vr-focus grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-ink hover:text-paper"
            >
              <svg
                viewBox="0 0 16 16"
                aria-hidden
                className="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <path d="m4 4 8 8M12 4l-8 8" />
              </svg>
            </button>
          </header>
          <div
            className={`min-h-0 flex-1 overflow-y-auto text-xs ${surface === "insert" ? "p-0" : "p-3"}`}
          >
            {surface === "issues" && (
              <MarkdownIssuesPanel analysis={analysis} core={core} onJumpToRange={onJumpToRange} />
            )}
            {surface === "properties" && <MarkdownPropertiesPanel core={core} />}
            {surface === "outline" && (
              <MarkdownOutlineTree
                nodes={nodes}
                activeNodeId={activeNodeId}
                onJump={onJumpToRange}
              />
            )}
            {surface === "insert" && <MarkdownInsertMenu core={core} insertAt={getInsertAt()} />}
            {surface === "links" && (
              <MarkdownLinkPanel
                core={core}
                documentPath={documentPath}
                getInsertAt={getInsertAt}
              />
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
      className={`vr-press vr-focus grid h-8 w-8 shrink-0 place-items-center rounded-md border ${
        active
          ? "border-copper/60 bg-copper/15 text-paper shadow-sm"
          : "border-transparent text-muted hover:border-line hover:bg-ink/70 hover:text-paper"
      }`}
    >
      <ToolIcon item={item} />
    </button>
  );
}

const TOOL_ICON_PATHS: Record<WorkspaceSurface, string> = {
  insert: "M8 3v10M3 8h10",
  issues: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M8 5v3.5M8 11h.01",
  outline: "M3 4h2M3 8h2M3 12h2M7 4h6M7 8h6M7 12h6",
  properties: "M3 4h4M10 4h3M3 8h7M12 8h1M3 12h2M8 12h5M8.5 3v2M11 7v2M6.5 11v2",
  links:
    "M6.5 9.5 9.5 6.5M7 4.5 8.5 3A2.5 2.5 0 0 1 12 6.5L10.5 8M9 11.5 7.5 13A2.5 2.5 0 0 1 4 9.5L5.5 8",
};

function ToolIcon({ item }: { item: WorkspaceSurface }): ReactNode {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={TOOL_ICON_PATHS[item]} />
    </svg>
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
