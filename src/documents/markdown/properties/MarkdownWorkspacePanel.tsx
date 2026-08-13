/**
 * Reachable Markdown authoring surfaces backed by one document core.
 *
 * This intentionally composes existing panels instead of recreating their
 * mutation paths: every change continues through the revisioned core bus.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ListBullets } from "@phosphor-icons/react/dist/icons/ListBullets";
import { LinkSimple } from "@phosphor-icons/react/dist/icons/LinkSimple";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/icons/SlidersHorizontal";
import { TreeStructure } from "@phosphor-icons/react/dist/icons/TreeStructure";
import { WarningCircle } from "@phosphor-icons/react/dist/icons/WarningCircle";
import { X } from "@phosphor-icons/react/dist/icons/X";
import type { Icon } from "@phosphor-icons/react";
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
  chromeHidden = false,
  children,
  captureSelection,
  selection,
  onInsertImage,
  getEditorView,
}: {
  core: MarkdownDocumentCore;
  onJumpToRange: (range: { from: number; to: number }) => void;
  getInsertAt: () => number;
  caretOffset: number;
  documentPath?: string;
  safeHtml: boolean;
  /** Hide the toolbar + inspector while keeping children mounted in the SAME tree position —
   *  the source drawer sets this instead of unmounting the panel, so the hybrid editor never
   *  remounts on a preview/source toggle. `surface` survives, restoring the inspector on return. */
  chromeHidden?: boolean;
  children: ReactNode;
  captureSelection?: () => void;
  selection?: { anchor: number; head: number };
  onInsertImage?: () => void;
  getEditorView?: () => import("prosemirror-view").EditorView | null;
}): ReactNode {
  const [surface, setSurface] = useState<WorkspaceSurface | null>(null);
  const activeSurface = chromeHidden ? null : surface;
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeSurface triggers re-measure when surface changes while chrome visible
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || chromeHidden) {
      setToolbarHeight(0);
      return;
    }
    const measure = () => setToolbarHeight(el.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chromeHidden, activeSurface]);
  const { analysis } = useMarkdownAnalysis({
    core: activeSurface === "issues" ? core : undefined,
    documentPath,
    safeHtml,
  });
  const { nodes, activeNodeId } = useMarkdownOutline({
    core: activeSurface === "outline" ? core : undefined,
    caretOffset,
  });
  const toolButtonRefs = useRef<Partial<Record<WorkspaceSurface, HTMLButtonElement | null>>>({});
  const selectSurface = (next: WorkspaceSurface): void => {
    setSurface((current) => (current === next ? null : next));
  };
  const closeSurface = (): void => {
    const trigger = surface ? toolButtonRefs.current[surface] : null;
    setSurface(null);
    trigger?.focus();
  };
  // "Latest ref" so the effect below can stay mounted/unmounted purely on
  // whether a panel is open, without resubscribing on every render.
  const closeSurfaceRef = useRef(closeSurface);
  closeSurfaceRef.current = closeSurface;

  // Escape closes the open inspector and returns focus to the tool button that
  // opened it. The listener is only attached while a panel is open — when closed,
  // it must not exist at all, so Escape keeps reaching the FindBar and modal
  // dialogs that also own that key.
  useEffect(() => {
    if (!activeSurface) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeSurfaceRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeSurface]);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey)
      )
        return;
      if (event.altKey || event.shiftKey || activeSurface === "links") return;
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLElement && target.matches("input,textarea,select")) return;
      event.preventDefault();
      captureSelection?.();
      setSurface("links");
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [activeSurface, captureSelection]);

  const contentInset = chromeHidden || toolbarHeight === 0 ? 0 : toolbarHeight + 12;
  const inspectorTop = chromeHidden || toolbarHeight === 0 ? 64 : toolbarHeight + 24;
  return (
    <div className="relative min-h-full min-w-0">
      <div className="sticky top-0 z-20 h-0 w-full">
        {!chromeHidden && (
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label="Markdown tools"
            className={`no-print vr-chrome pointer-events-auto absolute right-3 top-3 z-20 flex flex-row items-center gap-1 rounded-xl border border-line bg-panel-2/90 p-1 text-muted shadow-lg backdrop-blur-sm transition-opacity focus-within:opacity-100 hover:opacity-100 ${
              activeSurface ? "opacity-100" : "opacity-70"
            }`}
          >
            <ToolButton
              item="insert"
              active={surface === "insert"}
              onSelect={selectSurface}
              buttonRef={(el) => {
                toolButtonRefs.current.insert = el;
              }}
              captureSelection={captureSelection}
            />
            {(["issues", "outline", "properties", "links"] as const).map((item) => (
              <ToolButton
                key={item}
                item={item}
                active={surface === item}
                onSelect={selectSurface}
                buttonRef={(el) => {
                  toolButtonRefs.current[item] = el;
                }}
                captureSelection={captureSelection}
              />
            ))}
          </div>
        )}

        {activeSurface && (
          <aside
            aria-label="Markdown inspector"
            style={{ top: inspectorTop }}
            className="vr-chrome pointer-events-auto absolute right-3 top-16 z-20 flex max-h-[calc(100vh-10rem)] w-80 max-w-[calc(100%-1.5rem)] min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-panel/95 text-muted shadow-xl backdrop-blur-sm"
          >
            <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
              <div className="flex items-center gap-2 font-sans text-xs font-semibold text-paper">
                <ToolIcon item={activeSurface} size={16} />
                <span className="capitalize">{activeSurface}</span>
              </div>
              <button
                type="button"
                aria-label="Close Markdown inspector"
                title="Close Markdown inspector"
                onClick={closeSurface}
                className="vr-press vr-focus grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-ink hover:text-paper"
              >
                <X size={14} weight="regular" aria-hidden />
              </button>
            </header>
            <div
              className={`min-h-0 flex-1 overflow-y-auto text-xs ${activeSurface === "insert" ? "p-0" : "p-3"}`}
            >
              {activeSurface === "issues" && (
                <MarkdownIssuesPanel
                  analysis={analysis}
                  core={core}
                  onJumpToRange={onJumpToRange}
                />
              )}
              {activeSurface === "properties" && <MarkdownPropertiesPanel core={core} />}
              {activeSurface === "outline" && (
                <MarkdownOutlineTree
                  nodes={nodes}
                  activeNodeId={activeNodeId}
                  onJump={onJumpToRange}
                />
              )}
              {activeSurface === "insert" && (
                <MarkdownInsertMenu
                  core={core}
                  insertAt={getInsertAt()}
                  onInsertImage={onInsertImage}
                  getEditorView={getEditorView}
                />
              )}
              {activeSurface === "links" && (
                <MarkdownLinkPanel
                  core={core}
                  documentPath={documentPath}
                  getInsertAt={getInsertAt}
                  selection={selection}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      <div
        className="min-h-full min-w-0"
        style={contentInset ? { paddingTop: contentInset } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

function ToolButton({
  item,
  active,
  onSelect,
  buttonRef,
  captureSelection,
}: {
  item: WorkspaceSurface;
  active: boolean;
  onSelect: (item: WorkspaceSurface) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  captureSelection?: () => void;
}): ReactNode {
  const label = item[0].toUpperCase() + item.slice(1);
  return (
    <button
      ref={buttonRef}
      onPointerDown={(event) => {
        event.preventDefault();
        captureSelection?.();
      }}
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
      <ToolIcon item={item} active={active} size={16} />
    </button>
  );
}

const TOOL_ICONS: Record<WorkspaceSurface, Icon> = {
  insert: ListBullets,
  issues: WarningCircle,
  outline: TreeStructure,
  properties: SlidersHorizontal,
  links: LinkSimple,
};

function ToolIcon({
  item,
  active,
  size,
}: {
  item: WorkspaceSurface;
  active?: boolean;
  size: number;
}): ReactNode {
  const IconComponent = TOOL_ICONS[item];
  return <IconComponent size={size} weight={active ? "fill" : "regular"} aria-hidden />;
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
