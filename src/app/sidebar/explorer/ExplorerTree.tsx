// The explorer directory tree's rows: ARIA tree semantics and the shared row chrome (caret,
// folder/format icon, name, "…" button). Listing, watches and keyboard movement live in
// useExplorerTreeModel.
import {
  memo,
  useMemo,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { CaretDown } from "@phosphor-icons/react/dist/icons/CaretDown";
import { CaretRight } from "@phosphor-icons/react/dist/icons/CaretRight";
import { Cloud } from "@phosphor-icons/react/dist/icons/Cloud";
import { Desktop } from "@phosphor-icons/react/dist/icons/Desktop";
import { DotsThree } from "@phosphor-icons/react/dist/icons/DotsThree";
import { DownloadSimple } from "@phosphor-icons/react/dist/icons/DownloadSimple";
import { File } from "@phosphor-icons/react/dist/icons/File";
import { FileText } from "@phosphor-icons/react/dist/icons/FileText";
import { Folder } from "@phosphor-icons/react/dist/icons/Folder";
import { HardDrives } from "@phosphor-icons/react/dist/icons/HardDrives";
import { House } from "@phosphor-icons/react/dist/icons/House";
import type { DocFormat } from "@rightkit/document-core/documents/types";
import { hostAppName } from "@rightkit/document-core/host";
import {
  explorerEntrySpec,
  FileTypeIcon,
  pressExplorerRow,
  useExplorerRowMountLimit,
  useExplorerTreeModel,
  type ExplorerNodeSpec,
  type ExplorerRowActions as RowActions,
  type ExplorerTreeApi,
} from "@rightkit/document-workspace";

// ── View ───────────────────────────────────────────────────────────────────

interface TreeCtx {
  tree: ExplorerTreeApi;
  focusPath: string | null;
  firstPath: string | undefined;
  activePath: string | null;
  /** File the sidebar is scrolling to; its row is mounted with the first batch. */
  revealPath: string | null;
  openPaths: ReadonlySet<string>;
  actions: RowActions;
}

function locationIcon(icon: string | undefined): ReactNode {
  const props = { size: 15, weight: "regular" as const, "aria-hidden": true as const };
  switch (icon) {
    case "home":
      return <House {...props} />;
    case "desktop":
      return <Desktop {...props} />;
    case "documents":
      return <FileText {...props} />;
    case "downloads":
      return <DownloadSimple {...props} />;
    case "icloud":
    case "onedrive":
      return <Cloud {...props} />;
    case "volume":
    case "root":
      return <HardDrives {...props} />;
    default:
      return <Folder {...props} />;
  }
}

function nodeIcon(node: ExplorerNodeSpec): ReactNode {
  if (node.kind === "dir") {
    if (node.icon !== undefined) return locationIcon(node.icon);
    return <Folder size={15} weight="fill" aria-hidden />;
  }
  if (node.kind === "file") {
    return (
      <FileTypeIcon format={(node.format ?? "unknown") as DocFormat} path={node.path} size={22} />
    );
  }
  return <File size={15} weight="regular" aria-hidden />;
}

const TreeRow = memo(function TreeRow({
  node,
  depth,
  parentPath,
  expanded,
  selected,
  open,
  tabbed,
  actions,
}: {
  node: ExplorerNodeSpec;
  depth: number;
  parentPath: string | undefined;
  expanded: boolean;
  selected: boolean;
  open: boolean;
  tabbed: boolean;
  actions: RowActions;
}) {
  const expandable = node.kind === "dir";
  const unsupported = node.kind === "other";
  return (
    <div
      role="treeitem"
      aria-label={node.name}
      aria-description={open ? "Open in a tab" : undefined}
      aria-expanded={expandable ? expanded : undefined}
      aria-level={depth + 1}
      aria-selected={selected}
      aria-disabled={unsupported || undefined}
      data-vr-tree-path={node.path}
      data-vr-parent={parentPath}
      tabIndex={tabbed ? 0 : -1}
      title={unsupported ? `${node.path} — ${hostAppName()} can't open this file type` : node.path}
      className={`vr-x-row${unsupported ? " vr-x-dim" : ""}`}
      style={{ paddingLeft: 8 + depth * 14 }}
      onClick={() => pressExplorerRow(node, actions)}
      onFocus={() => actions.setFocusPath(node.path)}
      onContextMenu={(e) => {
        e.preventDefault();
        actions.onOpenMenu(node, e.clientX, e.clientY);
      }}
    >
      <span className="vr-x-caret" aria-hidden>
        {expandable ? (
          expanded ? (
            <CaretDown size={10} weight="regular" />
          ) : (
            <CaretRight size={10} weight="regular" />
          )
        ) : null}
      </span>
      <span className="vr-x-icn" aria-hidden>
        {nodeIcon(node)}
      </span>
      <span className="vr-x-name">{node.name}</span>
      {open && <span className="vr-x-open" title="Open in a tab" aria-hidden />}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Actions for ${node.name}`}
        className="vr-x-dots vr-press vr-focus"
        onClick={(e: ReactMouseEvent<HTMLButtonElement>) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          actions.onOpenMenu(node, r.right, r.bottom + 2);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          actions.onOpenMenu(node, r.right, r.bottom + 2);
        }}
      >
        <DotsThree size={14} weight="bold" aria-hidden />
      </button>
    </div>
  );
});

function ChildrenRows({ dir, depth, ctx }: { dir: string; depth: number; ctx: TreeCtx }) {
  const st = ctx.tree.dirs.get(dir);
  const pad = { paddingLeft: 24 + depth * 14 };
  const { total, limit } = useExplorerRowMountLimit(st, ctx.revealPath ?? ctx.activePath);
  if (!st || (st.status === "loading" && st.entries.length === 0)) {
    return (
      <div className="vr-x-empty" style={pad}>
        Loading…
      </div>
    );
  }
  if (st.status === "error") {
    return (
      <div className="vr-x-note" role="note" style={pad}>
        {st.message ?? "Couldn't list this folder."}
      </div>
    );
  }
  return (
    <>
      {st.entries.length === 0 && (
        <div className="vr-x-empty" style={pad}>
          Empty folder
        </div>
      )}
      {(limit < total ? st.entries.slice(0, limit) : st.entries).map((e) => (
        <ExplorerNode key={e.path} node={explorerEntrySpec(e)} depth={depth} parentPath={dir} ctx={ctx} />
      ))}
      {st.truncated && limit >= total && (
        <div className="vr-x-empty" style={pad}>
          … (more)
        </div>
      )}
    </>
  );
}

function ExplorerNode({
  node,
  depth,
  parentPath,
  ctx,
}: {
  node: ExplorerNodeSpec;
  depth: number;
  parentPath: string | undefined;
  ctx: TreeCtx;
}) {
  const expanded = node.kind === "dir" && ctx.tree.expanded.has(node.path);
  const selected = node.path === ctx.activePath;
  const open = !selected && node.kind !== "dir" && ctx.openPaths.has(node.path);
  const tabbed =
    ctx.focusPath === node.path || (ctx.focusPath == null && ctx.firstPath === node.path);
  return (
    <>
      <TreeRow
        node={node}
        depth={depth}
        parentPath={parentPath}
        expanded={expanded}
        selected={selected}
        open={open}
        tabbed={tabbed}
        actions={ctx.actions}
      />
      {expanded && (
        <div role="group">
          <ChildrenRows dir={node.path} depth={depth + 1} ctx={ctx} />
        </div>
      )}
    </>
  );
}

/** One ARIA tree (roving tabindex, arrow keys) over a set of root nodes. Used for the Locations
 *  section (roots = explorer_locations) and for the Pinned section (roots = pinned dirs+files). */
export function ExplorerTree({
  ariaLabel,
  roots,
  tree,
  activePath,
  revealPath = null,
  openPaths,
  onActivateRow,
  onOpenMenu,
}: {
  ariaLabel: string;
  roots: ExplorerNodeSpec[];
  tree: ExplorerTreeApi;
  activePath: string | null;
  /** File the sidebar is currently scrolling to (see ExplorerSections' active-file reveal). */
  revealPath?: string | null;
  openPaths: ReadonlySet<string>;
  /** Leaf activation — supported file rows only (dirs toggle internally). */
  onActivateRow: (node: ExplorerNodeSpec) => void;
  onOpenMenu: (node: ExplorerNodeSpec, x: number, y: number) => void;
}) {
  const { ref, focusPath, actions, onKeyDown } = useExplorerTreeModel({
    tree,
    onActivateRow,
    onOpenMenu,
  });

  const ctx: TreeCtx = useMemo(
    () => ({
      tree,
      focusPath,
      firstPath: roots[0]?.path,
      activePath,
      revealPath,
      openPaths,
      actions,
    }),
    [tree, focusPath, roots, activePath, revealPath, openPaths, actions],
  );

  return (
    <div role="tree" aria-label={ariaLabel} ref={ref} onKeyDown={onKeyDown} className="vr-x-tree">
      {/* Two locations can resolve to the same folder (e.g. Desktop falling back to Home), so
          the root key carries its position, not just the path. */}
      {roots.map((r, i) => (
        <ExplorerNode key={`${i}:${r.path}`} node={r} depth={0} parentPath={undefined} ctx={ctx} />
      ))}
    </div>
  );
}
