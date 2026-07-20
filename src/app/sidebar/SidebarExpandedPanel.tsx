// The expanded (non-collapsed) sidebar body: title bar with the collapse button, the documents list
// (filter input + tab rows), and the footer (wordmark + settings/appearance buttons + resize handle).
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K) — the
// expanded-state half of the "SidebarTabsList" shell slice.
import type { MouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { LoadedDocument } from "../../documents/types";
import type { FileEntry } from "../../state/library";
import { LiveTitle } from "../LiveTitle";
import { AppearanceMenu } from "../../settings/AppearanceMenu";
import { isMac } from "../../platform";
import { ClockIcon, PanelIcon, PlusIcon } from "./SidebarIcons";
import { HeaderBtn } from "./SidebarPrimitives";
import { DocumentMenu } from "./SidebarDocumentMenu";
import { NewOpenMenu, RecentsMenu } from "./SidebarMenus";
import { Row } from "./SidebarRow";

type TabDragVisual = {
  fromPath: string;
  toPath: string | null;
  position: "before" | "after";
} | null;

export function SidebarExpandedPanel({
  activePath,
  appearanceOpen,
  docMenu,
  filter,
  getEditSnapshot,
  onActivate,
  onClose,
  onCloseAll,
  onNew,
  onOpenClipboard,
  onOpenDialog,
  onOpenRecent,
  onClearRecents,
  onOpenSettings,
  onSearchAll,
  onOpenUrl,
  onReorderTabsBeginDrag,
  onTogglePin,
  openDocumentMenu,
  openLocalPaths,
  pinnedPaths,
  plusOpen,
  recents,
  recentsOpen,
  sidebarWidth,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
  sorted,
  startWidthResize,
  subscribeEdits,
  tabDragVisual,
  titleFor,
  visibleDocs,
  consumeSuppressedClick,
  setAppearanceOpen,
  setDocMenu,
  setFilter,
  setOpen,
  setPlusOpen,
  setRecentsOpen,
}: {
  activePath: string | null;
  appearanceOpen: boolean;
  docMenu: { doc: LoadedDocument; x: number; y: number } | null;
  filter: string;
  getEditSnapshot: (path: string) => string | undefined;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onCloseAll: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenClipboard: () => void;
  onOpenDialog: () => void;
  onOpenRecent: (entry: FileEntry) => void;
  onClearRecents: () => void;
  onOpenSettings: () => void;
  onSearchAll?: () => void;
  onOpenUrl: () => void;
  onReorderTabsBeginDrag: (path: string, event: ReactPointerEvent) => void;
  onTogglePin: (path: string) => void;
  openDocumentMenu: (doc: LoadedDocument, event: MouseEvent) => void;
  openLocalPaths: string[];
  pinnedPaths: Set<string>;
  plusOpen: boolean;
  recents: FileEntry[];
  recentsOpen: boolean;
  sidebarWidth: number;
  SIDEBAR_MIN_WIDTH: number;
  SIDEBAR_MAX_WIDTH: number;
  sorted: LoadedDocument[];
  startWidthResize: (event: ReactPointerEvent<HTMLDivElement>) => void;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  tabDragVisual: TabDragVisual;
  titleFor: (doc: LoadedDocument) => string;
  visibleDocs: LoadedDocument[];
  consumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  setAppearanceOpen: (updater: (open: boolean) => boolean) => void;
  setDocMenu: (menu: { doc: LoadedDocument; x: number; y: number } | null) => void;
  setFilter: (value: string) => void;
  setOpen: (open: boolean) => void;
  setPlusOpen: (updater: (open: boolean) => boolean) => void;
  setRecentsOpen: (updater: (open: boolean) => boolean) => void;
}): ReactNode {
  return (
    <aside
      data-vr-sidebar="expanded"
      className="no-print vr-chrome relative flex shrink-0 flex-col bg-panel transition-[width] duration-200 ease-out"
      style={{ width: sidebarWidth }}
    >
      {/* On macOS the native traffic lights sit top-left, so the collapse button goes to the RIGHT edge
          (clearly separated from the lights). The empty left side remains a drag region. */}
      <div
        data-vr-sidebar-titlebar
        data-tauri-drag-region
        className={`relative flex items-center justify-end px-3 ${isMac() ? "h-8" : "h-9"}`}
      >
        <HeaderBtn title="Collapse sidebar" onClick={() => setOpen(false)}>
          <PanelIcon />
        </HeaderBtn>
      </div>

      <div data-vr-sidebar-documents-list className="mt-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div data-vr-sidebar-documents-header className="flex items-center justify-between px-4 py-1">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Documents</div>
          <div className="-mr-1 flex items-center gap-1">
            {sorted.length >= 2 && onSearchAll && (
              <HeaderBtn title="Search contents of open documents" onClick={onSearchAll}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="6" />
                  <path d="m16 16 4 4" />
                </svg>
              </HeaderBtn>
            )}
            <HeaderBtn title="New or open document" onClick={() => setPlusOpen((o) => !o)}>
              <PlusIcon />
            </HeaderBtn>
            <HeaderBtn title="Recent documents" onClick={() => setRecentsOpen((o) => !o)}>
              <ClockIcon />
            </HeaderBtn>
          </div>
          {plusOpen && <NewOpenMenu className="right-3 top-[4.25rem] w-44" onClose={() => setPlusOpen(() => false)} onNew={onNew} onOpenDialog={onOpenDialog} onOpenUrl={onOpenUrl} onOpenClipboard={onOpenClipboard} />}
          {recentsOpen && <RecentsMenu className="right-3 top-[4.25rem] w-56" onClose={() => setRecentsOpen(() => false)} recents={recents} onOpenRecent={onOpenRecent} onClearRecents={onClearRecents} />}
        </div>
        {sorted.length > 4 && (
          <div className="px-3 pb-1.5">
            <input
              data-vr-filter-input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setFilter("")}
              aria-label="Filter open documents"
              placeholder="Filter names…"
              className="vr-focus w-full rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-paper placeholder:text-muted-2 focus:border-copper/60"
            />
          </div>
        )}
        {sorted.length === 0 ? (
          <div className="px-4 py-1 font-mono text-xs text-muted-2">No documents open.</div>
        ) : visibleDocs.length === 0 ? (
          <div className="px-4 py-1 font-mono text-xs text-muted-2">No matches.</div>
        ) : (
          visibleDocs.map((d) => {
            const active = d.path === activePath;
            const title = titleFor(d);
            return (
              <Row
                key={d.path}
                doc={d}
                title={title}
                titleNode={
                  active && d.path.startsWith("untitled:") ? (
                    <LiveTitle doc={d} compute={titleFor} subscribeEdits={subscribeEdits} getEditSnapshot={getEditSnapshot} />
                  ) : (
                    title
                  )
                }
                active={active}
                pinned={pinnedPaths.has(d.path)}
                onActivate={onActivate}
                onClose={onClose}
                onTogglePin={onTogglePin}
                onPointerDragStart={onReorderTabsBeginDrag}
                onConsumeSuppressedClick={consumeSuppressedClick}
                dragging={tabDragVisual?.fromPath === d.path}
                dropTarget={tabDragVisual?.toPath === d.path}
                dropPosition={tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined}
                onContextMenu={openDocumentMenu}
              />
            );
          })
        )}
      </div>

      {/* Footer — wordmark on the left, settings + appearance as icon buttons on the right. */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <span data-vr-sidebar-footer-brand className="min-w-0 truncate px-1 [font-family:var(--font-wordmark)] text-xl leading-none tracking-[0.01em] text-paper">
          View<span className="text-copper">Right</span>
        </span>
        <div className="flex items-center gap-1">
        <button type="button"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Settings"
          data-vr-tooltip="Settings"
          data-vr-tooltip-side="top"
          className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
        <button type="button"
          onClick={() => setAppearanceOpen((o) => !o)}
          title="Appearance"
          aria-label="Appearance"
          data-vr-tooltip="Appearance"
          data-vr-tooltip-side="top"
          className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none" />
          </svg>
        </button>
        </div>
        {appearanceOpen && <AppearanceMenu onClose={() => setAppearanceOpen(() => false)} onMore={onOpenSettings} />}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={Math.round(sidebarWidth)}
        onPointerDown={startWidthResize}
        className="absolute bottom-0 right-0 top-0 z-30 w-2 translate-x-1 cursor-col-resize"
        title="Resize sidebar"
      />
      {docMenu && (
        <DocumentMenu
          menu={docMenu}
          openLocalPaths={openLocalPaths}
          pinned={pinnedPaths.has(docMenu.doc.path)}
          onClose={() => setDocMenu(null)}
          onActivate={onActivate}
          onCloseDoc={onClose}
          onCloseAll={onCloseAll}
          onTogglePin={onTogglePin}
          titleFor={titleFor}
        />
      )}
    </aside>
  );
}
