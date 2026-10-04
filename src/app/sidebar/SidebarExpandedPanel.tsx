// The expanded (non-collapsed) sidebar body: title bar with the collapse button, the documents list
// (filter input + tab rows), and the footer (wordmark + settings/appearance buttons + resize handle).
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K) — the
// expanded-state half of the "SidebarTabsList" shell slice.
import type { MouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { LoadedDocument } from "../../documents/types";
import type { FileEntry } from "../../state/library";
import { LiveTitle } from "../LiveTitle";
import { AppearanceMenu } from "../../settings/AppearanceMenu";
import { Gear } from "@phosphor-icons/react/dist/icons/Gear";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { Palette } from "@phosphor-icons/react/dist/icons/Palette";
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
  dirtyPaths,
  isDirty,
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
  subscribeDirty,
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
  dirtyPaths: ReadonlySet<string>;
  isDirty: (doc: LoadedDocument) => boolean;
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
  subscribeDirty: (path: string, cb: () => void) => () => void;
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
      className="no-print vr-chrome vr-sidebar-shell relative flex shrink-0 flex-col bg-panel"
      style={{ width: sidebarWidth }}
    >
      {/* On macOS the native traffic lights sit top-left, so the collapse button goes to the RIGHT edge
          (clearly separated from the lights). The empty left side remains a drag region. */}
      <div
        data-vr-sidebar-titlebar
        data-tauri-drag-region
        className="relative flex h-[52px] items-center justify-end px-3"
      >
        <HeaderBtn title="Collapse sidebar" onClick={() => setOpen(false)}>
          <PanelIcon />
        </HeaderBtn>
      </div>

      <div
        data-vr-sidebar-documents-shell
        className="mt-1 flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div
          data-vr-sidebar-documents-header
          className="flex items-center justify-between px-4 py-1"
        >
          <div className="font-sans text-[11px] font-semibold text-muted-2">Documents</div>
          <div className="-mr-1 flex items-center gap-1">
            {sorted.length >= 2 && onSearchAll && (
              <HeaderBtn title="Search contents of open documents" onClick={onSearchAll}>
                <MagnifyingGlass size={14} weight="regular" />
              </HeaderBtn>
            )}
            <HeaderBtn title="New or open document" onClick={() => setPlusOpen((o) => !o)}>
              <PlusIcon />
            </HeaderBtn>
            <HeaderBtn title="Recent documents" onClick={() => setRecentsOpen((o) => !o)}>
              <ClockIcon />
            </HeaderBtn>
          </div>
          {plusOpen && (
            <NewOpenMenu
              className="right-3 top-[4.25rem] w-44"
              onClose={() => setPlusOpen(() => false)}
              onNew={onNew}
              onOpenDialog={onOpenDialog}
              onOpenUrl={onOpenUrl}
              onOpenClipboard={onOpenClipboard}
            />
          )}
          {recentsOpen && (
            <RecentsMenu
              className="right-3 top-[4.25rem] w-56"
              onClose={() => setRecentsOpen(() => false)}
              recents={recents}
              onOpenRecent={onOpenRecent}
              onClearRecents={onClearRecents}
            />
          )}
        </div>
        {sorted.length > 4 && (
          <div className="px-3 pb-1.5">
            <div className="flex items-center gap-1.5 rounded-full border border-line bg-panel-2 px-2.5 transition-colors focus-within:border-copper/60">
              <MagnifyingGlass
                size={12}
                weight="regular"
                aria-hidden="true"
                className="shrink-0 text-muted-2"
              />
              <input
                data-vr-filter-input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setFilter("")}
                aria-label="Filter open documents"
                placeholder="Filter names…"
                className="vr-focus min-w-0 flex-1 rounded-full bg-transparent py-1 font-sans text-xs text-paper placeholder:text-muted-2"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter("")}
                  aria-label="Clear document filter"
                  title="Clear"
                  className="vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-sans text-xs text-muted hover:bg-ink/40 hover:text-paper"
                >
                  &#x2715;
                </button>
              )}
            </div>
          </div>
        )}
        <div
          data-vr-sidebar-documents-list
          className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [direction:rtl] [&>*]:[direction:ltr]"
        >
          {sorted.length === 0 ? (
            <div className="px-4 py-1 font-sans text-xs text-muted-2">No documents open.</div>
          ) : visibleDocs.length === 0 ? (
            <div className="px-4 py-1 font-sans text-xs text-muted-2">No matches.</div>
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
                      <LiveTitle
                        doc={d}
                        compute={titleFor}
                        subscribeEdits={subscribeEdits}
                        getEditSnapshot={getEditSnapshot}
                      />
                    ) : (
                      title
                    )
                  }
                  dirty={dirtyPaths.has(d.path) || isDirty(d)}
                  subscribeDirty={subscribeDirty}
                  isDirty={isDirty}
                  active={active}
                  pinned={pinnedPaths.has(d.path)}
                  onActivate={onActivate}
                  onClose={onClose}
                  onTogglePin={onTogglePin}
                  onPointerDragStart={onReorderTabsBeginDrag}
                  onConsumeSuppressedClick={consumeSuppressedClick}
                  dragging={tabDragVisual?.fromPath === d.path}
                  dropTarget={tabDragVisual?.toPath === d.path}
                  dropPosition={
                    tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined
                  }
                  onContextMenu={openDocumentMenu}
                />
              );
            })
          )}
        </div>
      </div>

      {/* Footer — wordmark on the left, settings + appearance as icon buttons on the right. */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <span
          data-vr-sidebar-footer-brand
          className="min-w-0 truncate px-1 [font-family:var(--font-wordmark)] text-xl leading-none tracking-[0.01em] text-paper"
        >
          View<span className="text-copper">Right</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            data-vr-tooltip="Settings"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Gear size={14} weight="regular" />
          </button>
          <button
            type="button"
            onClick={() => setAppearanceOpen((o) => !o)}
            title="Theme"
            aria-label="Theme"
            aria-haspopup="dialog"
            aria-expanded={appearanceOpen}
            data-vr-tooltip="Theme"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Palette size={14} weight="regular" />
          </button>
        </div>
        {appearanceOpen && (
          <AppearanceMenu onClose={() => setAppearanceOpen(() => false)} onMore={onOpenSettings} />
        )}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={Math.round(sidebarWidth)}
        aria-valuetext={`${Math.round(sidebarWidth)} pixels wide`}
        onPointerDown={startWidthResize}
        onKeyDown={(event) => {
          // Arrow keys resize through the SAME drag state machine the pointer path uses:
          // a plain-object pointerdown (its currentTarget lacks setPointerCapture, so the
          // capture call is skipped), then real pointermove/pointerup events so the window
          // listeners apply, clamp, and persist the delta exactly as a mouse drag would.
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          if (typeof PointerEvent === "undefined") return;
          event.preventDefault();
          const step = event.key === "ArrowRight" ? 16 : -16;
          const x = event.currentTarget.getBoundingClientRect().left;
          startWidthResize({
            preventDefault() {},
            currentTarget: {},
            pointerId: -1,
            clientX: x,
          } as unknown as ReactPointerEvent<HTMLDivElement>);
          window.dispatchEvent(
            new PointerEvent("pointermove", { pointerId: -1, clientX: x + step }),
          );
          window.dispatchEvent(new PointerEvent("pointerup", { pointerId: -1 }));
        }}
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
