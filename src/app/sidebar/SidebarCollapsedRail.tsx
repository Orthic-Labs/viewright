// The collapsed (thin 48px) sidebar rail: action buttons (toggle/new/recents), the vertical stack of
// icon-only tab buttons, the settings button, and the floating "close X" portal that appears next to
// a hovered/focused collapsed tab (state machine lives in useSidebarCollapsedClose).
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K) — the
// collapsed-state half of the "SidebarTabsList" shell slice.
import { createPortal } from "react-dom";
import type {
  KeyboardEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from "react";
import type { LoadedDocument } from "../../documents/types";
import type { FileEntry } from "../../state/library";
import { Gear } from "@phosphor-icons/react/dist/icons/Gear";
import { FileTypeIcon } from "../../documents/FileTypeIcon";
import { ClockIcon, PanelIcon, PlusIcon } from "./SidebarIcons";
import { RailBtn } from "./SidebarPrimitives";
import { DocumentMenu } from "./SidebarDocumentMenu";
import { NewOpenMenu, RecentsMenu } from "./SidebarMenus";
import type { CollapsedCloseState } from "./useSidebarCollapsedClose";
import { useTabDirty } from "./SidebarRow";
import { SidebarTabFuseCurves } from "./SidebarTabFuseCurves";

type TabDragVisual = {
  fromPath: string;
  toPath: string | null;
  position: "before" | "after";
} | null;

function CollapsedTabButton({
  active,
  beginPointerTabDrag,
  consumeSuppressedClick,
  d,
  dirtyHint,
  handleCollapsedTabKeyDown,
  isDirty,
  logEvent,
  onActivate,
  onClose,
  onContextMenu,
  setCollapsedTabButtonRef,
  subscribeDirty,
  tabDragVisual,
  titleFor,
  collapsedCloseDetail,
}: {
  active: boolean;
  beginPointerTabDrag: (path: string, event: ReactPointerEvent) => void;
  consumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  d: LoadedDocument;
  dirtyHint: boolean;
  handleCollapsedTabKeyDown: (path: string) => (event: KeyboardEvent<HTMLButtonElement>) => void;
  isDirty: (doc: LoadedDocument) => boolean;
  logEvent: (event: string, detail: string) => void;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onContextMenu: (event: MouseEvent) => void;
  setCollapsedTabButtonRef: (path: string) => (node: HTMLButtonElement | null) => void;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  tabDragVisual: TabDragVisual;
  titleFor: (doc: LoadedDocument) => string;
  collapsedCloseDetail: (path: string, reason: string) => string;
}) {
  const dirty = useTabDirty(d, dirtyHint, isDirty, subscribeDirty);
  const title = titleFor(d);
  const label = `${title}${dirty ? " — Unsaved edits" : ""}`;
  return (
    <button
      type="button"
      ref={setCollapsedTabButtonRef(d.path)}
      data-vr-tab-path={d.path}
      data-vr-tab-dragging={tabDragVisual?.fromPath === d.path ? "true" : undefined}
      data-vr-tab-drop-target={tabDragVisual?.toPath === d.path ? "true" : undefined}
      data-vr-tab-drop-position={
        tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined
      }
      onKeyDown={handleCollapsedTabKeyDown(d.path)}
      onClick={(event) => {
        if (consumeSuppressedClick(d.path, event)) return;
        logEvent("sidebar:collapsed-tab:activate", collapsedCloseDetail(d.path, "click"));
        onActivate(d.path);
      }}
      onPointerDown={(event) => beginPointerTabDrag(d.path, event)}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault();
          onClose(d.path);
        }
      }}
      onContextMenu={onContextMenu}
      title={title}
      aria-label={label}
      className={`relative flex h-8 items-center justify-center transition-[opacity,transform,box-shadow,background-color,color] ${
        active
          ? "vr-collapsed-tab-fuse z-10 w-full rounded-l-lg rounded-r-none bg-[var(--reader-surface)] text-[var(--reader-text)]"
          : "mx-auto w-8 rounded-md text-muted hover:bg-panel-2 hover:text-paper"
      } ${tabDragVisual?.fromPath === d.path ? "scale-95 opacity-55" : ""} ${tabDragVisual?.toPath === d.path ? "ring-2 ring-copper/80 ring-offset-2 ring-offset-panel" : ""}`}
    >
      {active && <SidebarTabFuseCurves size={9} />}
      {dirty && (
        <span
          data-vr-tab-dirty-indicator
          aria-hidden="true"
          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-copper"
        />
      )}
      {active && tabDragVisual?.toPath !== d.path && tabDragVisual?.fromPath !== d.path && (
        <span
          data-vr-active-marker
          className="absolute left-1 top-1.5 h-5 w-0.5 rounded-full bg-copper"
        />
      )}
      {tabDragVisual?.toPath === d.path && (
        <span
          className={`absolute left-1 right-1 h-0.5 rounded-full bg-copper ${tabDragVisual.position === "after" ? "-bottom-1" : "-top-1"}`}
        />
      )}
      {/* The icon has its own role="img" + label; the button's aria-label already names the tab. */}
      <span aria-hidden className="flex">
        <FileTypeIcon format={d.format} path={d.path} size={21} />
      </span>
    </button>
  );
}

export function SidebarCollapsedRail({
  activePath,
  beginPointerTabDrag,
  cancelCollapsedCloseHide,
  collapsedClose,
  collapsedCloseButtonRef,
  collapsedCloseDetail,
  collapsedCloseDoc,
  collapsedRailRef,
  compact,
  consumeSuppressedClick,
  dirtyPaths,
  closeCollapsedTab,
  docMenu,
  handleCollapsedCloseKeyDown,
  handleCollapsedTabKeyDown,
  hideCollapsedClose,
  hideCollapsedCloseOnBlur,
  hideCollapsedCloseSoon,
  isWithinCollapsedTabTarget,
  logEvent,
  onActivate,
  onClose,
  onCloseAll,
  onNew,
  onOpenClipboard,
  onOpenDialog,
  onOpenRecent,
  onClearRecents,
  onOpenSettings,
  onOpenUrl,
  onTogglePin,
  openDocumentMenu,
  openLocalPaths,
  pinnedPaths,
  plusOpen,
  recents,
  recentsOpen,
  setCollapsedTabButtonRef,
  setCollapsedTabRowRef,
  setDocMenu,
  setOpen,
  setPlusOpen,
  setRecentsOpen,
  showCollapsedCloseFor,
  sorted,
  subscribeDirty,
  tabDragVisual,
  titleFor,
  isDirty,
}: {
  activePath: string | null;
  beginPointerTabDrag: (path: string, event: ReactPointerEvent) => void;
  cancelCollapsedCloseHide: () => void;
  collapsedClose: CollapsedCloseState | null;
  collapsedCloseButtonRef: RefObject<HTMLButtonElement | null>;
  collapsedCloseDetail: (path: string | null, reason: string) => string;
  collapsedCloseDoc: LoadedDocument | null;
  collapsedRailRef: RefObject<HTMLElement | null>;
  compact: boolean;
  consumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  dirtyPaths: ReadonlySet<string>;
  closeCollapsedTab: (path: string, reason: string) => void;
  docMenu: { doc: LoadedDocument; x: number; y: number } | null;
  handleCollapsedCloseKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  handleCollapsedTabKeyDown: (
    path: string,
  ) => (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  hideCollapsedClose: (reason: string) => void;
  hideCollapsedCloseOnBlur: (path: string) => (event: React.FocusEvent<HTMLDivElement>) => void;
  hideCollapsedCloseSoon: () => void;
  isWithinCollapsedTabTarget: (path: string, node: EventTarget | Node | null) => boolean;
  logEvent: (event: string, detail: string) => void;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onCloseAll: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenClipboard: () => void;
  onOpenDialog: () => void;
  onOpenRecent: (entry: FileEntry) => void;
  onClearRecents: () => void;
  onOpenSettings: () => void;
  onOpenUrl: () => void;
  onTogglePin: (path: string) => void;
  openDocumentMenu: (doc: LoadedDocument, event: MouseEvent) => void;
  openLocalPaths: string[];
  pinnedPaths: Set<string>;
  plusOpen: boolean;
  recents: FileEntry[];
  recentsOpen: boolean;
  setCollapsedTabButtonRef: (path: string) => (node: HTMLButtonElement | null) => void;
  setCollapsedTabRowRef: (path: string) => (node: HTMLDivElement | null) => void;
  setDocMenu: (menu: { doc: LoadedDocument; x: number; y: number } | null) => void;
  setOpen: (open: boolean) => void;
  setPlusOpen: (updater: (open: boolean) => boolean) => void;
  setRecentsOpen: (updater: (open: boolean) => boolean) => void;
  showCollapsedCloseFor: (
    path: string,
    element: HTMLElement,
    reason: "pointerenter" | "focus",
  ) => void;
  sorted: LoadedDocument[];
  subscribeDirty: (path: string, cb: () => void) => () => void;
  tabDragVisual: TabDragVisual;
  titleFor: (doc: LoadedDocument) => string;
  isDirty: (doc: LoadedDocument) => boolean;
}): ReactNode {
  // Collapsed rail stays thin (48px). The first control is nudged down 2px so its centerline matches
  // the Windows titlebar menu row without introducing a divider sliver at the rounded content corner.
  return (
    <>
      <aside
        ref={collapsedRailRef}
        data-vr-sidebar="collapsed"
        data-tauri-drag-region
        className="no-print vr-chrome vr-sidebar-shell relative z-40 flex w-10 shrink-0 flex-col items-center gap-1 overflow-visible bg-panel pb-3"
      >
        <RailBtn
          title={compact ? "Sidebar compact" : "Show sidebar"}
          onClick={() => setOpen(true)}
          shellControl="sidebar-toggle"
          className="mt-0.5"
        >
          <PanelIcon />
        </RailBtn>
        <RailBtn title="New or open document" onClick={() => setPlusOpen((o) => !o)}>
          <PlusIcon />
        </RailBtn>
        <RailBtn title="Recent documents" onClick={() => setRecentsOpen((o) => !o)}>
          <ClockIcon />
        </RailBtn>

        {plusOpen && (
          <NewOpenMenu
            className="left-10 top-11 w-44"
            onClose={() => setPlusOpen(() => false)}
            onNew={onNew}
            onOpenDialog={onOpenDialog}
            onOpenUrl={onOpenUrl}
            onOpenClipboard={onOpenClipboard}
          />
        )}
        {recentsOpen && (
          <RecentsMenu
            className="left-10 top-20 w-56"
            onClose={() => setRecentsOpen(() => false)}
            recents={recents}
            onOpenRecent={onOpenRecent}
            onClearRecents={onClearRecents}
          />
        )}

        {/* Open documents (tabs) BELOW the action group. Active tabs fuse into the reader surface. */}
        <div
          data-vr-collapsed-sidebar-documents-list
          className="mt-1 flex min-h-0 flex-1 flex-col items-stretch gap-1 self-stretch overflow-y-auto overflow-x-hidden [direction:rtl] [&>*]:[direction:ltr]"
          onScroll={() => hideCollapsedClose("scroll")}
        >
          {sorted.map((d) => {
            const active = d.path === activePath;
            return (
              <div
                key={d.path}
                ref={setCollapsedTabRowRef(d.path)}
                data-vr-collapsed-tab-row-path={d.path}
                className="group relative h-8 w-full overflow-visible"
                onPointerEnter={(event) =>
                  showCollapsedCloseFor(d.path, event.currentTarget, "pointerenter")
                }
                onPointerLeave={hideCollapsedCloseSoon}
                onFocus={(event) => showCollapsedCloseFor(d.path, event.currentTarget, "focus")}
                onBlur={hideCollapsedCloseOnBlur(d.path)}
              >
                <CollapsedTabButton
                  active={active}
                  beginPointerTabDrag={beginPointerTabDrag}
                  collapsedCloseDetail={collapsedCloseDetail}
                  consumeSuppressedClick={consumeSuppressedClick}
                  d={d}
                  dirtyHint={dirtyPaths.has(d.path)}
                  handleCollapsedTabKeyDown={handleCollapsedTabKeyDown}
                  isDirty={isDirty}
                  logEvent={logEvent}
                  onActivate={onActivate}
                  onClose={onClose}
                  onContextMenu={(event) => openDocumentMenu(d, event)}
                  setCollapsedTabButtonRef={setCollapsedTabButtonRef}
                  subscribeDirty={subscribeDirty}
                  tabDragVisual={tabDragVisual}
                  titleFor={titleFor}
                />
              </div>
            );
          })}
        </div>

        <div className="mt-auto">
          <RailBtn title="Settings" onClick={onOpenSettings}>
            <Gear size={14} weight="regular" />
          </RailBtn>
        </div>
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
      {collapsedClose &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-vr-collapsed-close-path={collapsedClose.path}
            data-vr-collapsed-close-zone
            onPointerEnter={cancelCollapsedCloseHide}
            onPointerLeave={hideCollapsedCloseSoon}
            onFocus={cancelCollapsedCloseHide}
            onBlur={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              if (isWithinCollapsedTabTarget(collapsedClose.path, event.relatedTarget)) return;
              hideCollapsedClose("close-button-blur");
            }}
            style={{
              left: `${collapsedClose.zoneLeft}px`,
              top: `${collapsedClose.rowTop - (collapsedClose.zoneHeight - (collapsedClose.rowBottom - collapsedClose.rowTop)) / 2}px`,
              width: `${collapsedClose.zoneWidth}px`,
              height: `${collapsedClose.zoneHeight}px`,
            }}
            className="pointer-events-none fixed z-[90]"
          >
            <button
              ref={collapsedCloseButtonRef}
              type="button"
              data-vr-tab-action
              data-vr-collapsed-close-path={collapsedClose.path}
              onKeyDown={handleCollapsedCloseKeyDown}
              onPointerDown={(event) => {
                // Primary button only — pointerdown also fires for right/middle click, where the
                // committed onClick path never closed. Mirror beginPointerTabDrag's guard.
                if (event.button !== 0) return;
                // Close on the first committed press: this X lives in a portal the hover/blur state
                // machine can tear down between pointerdown and click, so a real click is sometimes
                // lost. pointerdown lands before retargeting can steal it.
                event.preventDefault();
                event.stopPropagation();
                closeCollapsedTab(collapsedClose.path, "pointerdown");
              }}
              onClick={(event) => {
                // pointerdown already closed it; neutralize the trailing mouse click so it can't
                // reactivate the tab or reader. Keyboard Enter/Space closes via onKeyDown.
                event.preventDefault();
                event.stopPropagation();
              }}
              aria-label={`Close ${collapsedCloseDoc ? titleFor(collapsedCloseDoc) : collapsedClose.path} from sidebar`}
              title={`Close ${collapsedCloseDoc ? titleFor(collapsedCloseDoc) : collapsedClose.path}`}
              className="pointer-events-auto vr-collapsed-tab-close vr-press vr-focus absolute left-[18px] top-1/2 flex h-6 w-6 items-center justify-center rounded-lg bg-panel-2 text-[10px] text-paper/80 opacity-85 shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
            >
              <span className="vr-collapsed-tab-close-glyph" aria-hidden="true">
                &#x2715;
              </span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
