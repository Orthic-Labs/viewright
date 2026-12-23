// Horizontal open-document tab strip for the fused titlebar (Part A of the
// tabs+explorer redesign — see docs/design/viewright-tabs-explorer-brief.md and the
// visual spec docs/design/viewright-tabs-explorer.html). `docs` (App's openDocs order)
// IS the tab order — the strip is a view of that state, never a second source of truth.
// The active tab fuses into the page with the concave bottom-corner curves from
// TabFuseCurves; inactive tabs sit on the chrome band with quiet hairline separators.
// Styles: src/styles/tabs.css (imported below so the strip carries its own CSS).
import {
  memo,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { CaretLeft } from "@phosphor-icons/react/dist/icons/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/icons/CaretRight";
import { Cards } from "@phosphor-icons/react/dist/icons/Cards";
import { X } from "@phosphor-icons/react/dist/icons/X";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { isUntitled } from "@rightkit/document-core/documents/types";
import { shortcutLabel, isMac } from "@rightkit/document-core/platform";
import {
  FileTypeIcon,
  previewExcerpt,
  tabAuxClick,
  tabClick,
  tabDomId,
  tabLocation,
  useTabDirty,
  useTabStripModel,
  type TabStripProps,
} from "@rightkit/document-workspace";
import { LiveTitle } from "../LiveTitle";
import { TabContextMenu } from "./TabContextMenu";
import { TabPreview } from "./TabPreview";
import "../../styles/tabs.css";
import "./tabStripExtras.css";
import { TabFuseCurves } from "./TabFuseCurves";
import { TabOverview } from "./TabOverview";

export type { TabStripProps };

// Memoized for the same reason Sidebar/Toolbar are: App re-renders far more often than
// the strip's inputs change (every keystroke). All props arrive pre-stabilized via the
// integrator's useMemo.
export const TabStrip = memo(TabStripImpl);

function TabStripImpl(props: TabStripProps) {
  const {
    docs,
    activePath,
    sidebarCollapsed,
    onActivate,
    onRequestClose,
    onCloseAll,
    onTogglePin,
    pinnedPaths,
    openLocalPaths,
    titleFor,
    isDirty,
    dirtyPaths,
    subscribeDirty,
    subscribeEdits,
    getEditSnapshot,
    computeTitle,
    overviewOpen,
    onOverviewOpenChange,
    onClosePaths,
  } = props;
  const overviewBtnRef = useRef<HTMLButtonElement>(null);
  const {
    listRef,
    rovingPath,
    draggingPath,
    dropTarget,
    docMenu,
    closeDocMenu,
    pinnedTabs,
    pinLimitReached,
    menuOpenBeside,
    menuCloseSplit,
    previewDoc,
    previewPos,
    closeWithPointer,
    onStripPointerLeave,
    beginPointerTabDrag,
    consumeSuppressedClick,
    onWheel,
    onScroll,
    onListKeyDown,
    onTabFocused,
    onTabBlurred,
    onHoverStart,
    cancelHoverPreview,
    openDocMenu,
    closeOthersOf,
    toggleTabPin,
    closeMenuRight,
    scrollTabs,
  } = useTabStripModel(props);
  const mac = isMac();

  return (
    <div className="vr-tabstrip" data-tauri-drag-region>
      {/* With the sidebar collapsed its rail is narrower than the macOS traffic lights; this
          spacer keeps the strip clear of them. Sidebar actions live in the rail, not here. */}
      {sidebarCollapsed && mac && (
        <div className="vr-tabstrip-lead-lights" data-tauri-drag-region />
      )}
      {/* Tab overview sits at the strip's start, beside the sidebar control, never at the far
          right where it crowded the tabs. */}
      <div className="vr-tabstrip-ov" data-tauri-drag-region>
        <button
          ref={overviewBtnRef}
          type="button"
          className="vr-ov-btn vr-press vr-focus"
          onClick={() => onOverviewOpenChange(!overviewOpen)}
          title={`Show all tabs (${shortcutLabel("mod+shift+a")})`}
          aria-label="Show all tabs"
          aria-haspopup="dialog"
          aria-expanded={overviewOpen}
        >
          <Cards size={15} weight="regular" />
          {docs.length > 3 && <span className="vr-ov-count">{docs.length}</span>}
        </button>
      </div>
      <button
        type="button"
        className="vr-tab-arrow vr-tab-arrow-start vr-press vr-focus"
        onClick={() => scrollTabs(-1)}
        title="Scroll tabs left"
        aria-label="Scroll tabs left"
        tabIndex={-1}
      >
        <CaretLeft size={13} weight="bold" />
      </button>
      {/* Horizontal scroller (drag region in its gaps). It shrinks to its tabs, so the "+"
          after it follows the last tab and, once tabs overflow, sits just past the strip's
          faded end — tabs never slide underneath it. */}
      <div
        ref={listRef}
        className="vr-tabs"
        data-tauri-drag-region
        onWheel={onWheel}
        onScroll={onScroll}
        onKeyDown={onListKeyDown}
        onPointerLeave={onStripPointerLeave}
      >
        <div
          role="tablist"
          aria-label="Open documents"
          aria-orientation="horizontal"
          className="vr-tabs-list"
        >
          {docs.map((doc, index) => (
            <Tab
              key={doc.tabKey ?? doc.path}
              doc={doc}
              // The first tab's left curve would sit on the sidebar edge while it is open.
              leftCurve={!(index === 0 && !sidebarCollapsed)}
              title={titleFor(doc)}
              titleNode={
                isUntitled(doc.path) ? (
                  <LiveTitle
                    doc={doc}
                    compute={computeTitle}
                    subscribeEdits={subscribeEdits}
                    getEditSnapshot={getEditSnapshot}
                  />
                ) : undefined
              }
              isDirty={isDirty}
              dirtyHint={dirtyPaths.has(doc.path)}
              subscribeDirty={subscribeDirty}
              active={doc.path === activePath}
              tabbable={doc.path === rovingPath}
              dragging={draggingPath === doc.path}
              dropPosition={dropTarget?.toPath === doc.path ? dropTarget.position : undefined}
              pinned={pinnedTabs.has(doc.path)}
              onActivate={onActivate}
              onPointerClose={closeWithPointer}
              onPointerDragStart={beginPointerTabDrag}
              onConsumeSuppressedClick={consumeSuppressedClick}
              onContextMenu={openDocMenu}
              onFocused={onTabFocused}
              onBlurred={onTabBlurred}
              onHoverStart={onHoverStart}
              onHoverEnd={cancelHoverPreview}
            />
          ))}
        </div>
      </div>
      <button
        type="button"
        className="vr-tab-arrow vr-tab-arrow-end vr-press vr-focus"
        onClick={() => scrollTabs(1)}
        title="Scroll tabs right"
        aria-label="Scroll tabs right"
        tabIndex={-1}
      >
        <CaretRight size={13} weight="bold" />
      </button>
      <div className="vr-tabstrip-fill" data-tauri-drag-region />
      {overviewOpen && (
        <TabOverview
          docs={docs}
          activePath={activePath}
          titleFor={titleFor}
          isDirty={isDirty}
          dirtyPaths={dirtyPaths}
          subscribeDirty={subscribeDirty}
          subscribeEdits={subscribeEdits}
          getEditSnapshot={getEditSnapshot}
          computeTitle={computeTitle}
          onActivate={onActivate}
          onClosePaths={onClosePaths}
          onClose={() => onOverviewOpenChange(false)}
          returnFocusRef={overviewBtnRef}
        />
      )}
      {docMenu && (
        <TabContextMenu
          menu={docMenu}
          openLocalPaths={openLocalPaths}
          pinned={pinnedTabs.has(docMenu.doc.path)}
          pinLimitReached={pinLimitReached}
          sidebarPinned={pinnedPaths.has(docMenu.doc.path)}
          onOpenBeside={menuOpenBeside}
          onCloseSplit={menuCloseSplit}
          onClose={closeDocMenu}
          onActivate={onActivate}
          onCloseDoc={onRequestClose}
          onCloseOthers={closeOthersOf}
          onCloseRight={closeMenuRight}
          onCloseAll={onCloseAll}
          onTogglePin={toggleTabPin}
          onToggleSidebarPin={onTogglePin}
          titleFor={titleFor}
        />
      )}
      {previewDoc && previewPos && (
        <TabPreview
          doc={previewDoc}
          title={titleFor(previewDoc)}
          dirty={isDirty(previewDoc)}
          excerpt={previewExcerpt(previewDoc, getEditSnapshot(previewDoc.path))}
          left={previewPos.left}
          top={previewPos.top}
        />
      )}
    </div>
  );
}

const Tab = memo(TabImpl);

// One tab: format icon tile + name (masked fade, no ellipsis) + dirty dot + close ×.
// Document-keyed id (tabDomId) pairs with the document pane's aria-labelledby, so the pane's
// label names the selected tab even when tabs reorder.
function TabImpl({
  doc,
  title,
  titleNode,
  isDirty,
  dirtyHint,
  subscribeDirty,
  active,
  tabbable,
  dragging,
  dropPosition,
  leftCurve,
  pinned,
  onActivate,
  onPointerClose,
  onPointerDragStart,
  onConsumeSuppressedClick,
  onContextMenu,
  onFocused,
  onBlurred,
  onHoverStart,
  onHoverEnd,
}: {
  doc: LoadedDocument;
  title: string;
  titleNode?: ReactNode;
  isDirty: (doc: LoadedDocument) => boolean;
  dirtyHint: boolean;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  active: boolean;
  tabbable: boolean;
  dragging: boolean;
  dropPosition?: "before" | "after";
  leftCurve: boolean;
  /** A pinned tab is a narrow slot with only its file tile; it is not closed by middle-click. */
  pinned: boolean;
  onActivate: (path: string) => void;
  /** Close from the pointer (×): the strip keeps widths while it lasts. */
  onPointerClose: (path: string) => void;
  onPointerDragStart: (path: string, event: ReactPointerEvent) => void;
  onConsumeSuppressedClick: (path: string, event: ReactMouseEvent) => boolean;
  onContextMenu: (doc: LoadedDocument, event: ReactMouseEvent) => void;
  onFocused: (path: string) => void;
  onBlurred: (relatedTarget: EventTarget | null) => void;
  onHoverStart: (path: string) => void;
  onHoverEnd: () => void;
}) {
  const dirty = useTabDirty(doc, dirtyHint, isDirty, subscribeDirty);
  const accessibleTitle = `${title}${dirty ? " — Unsaved edits" : ""}`;
  const tooltip = tabLocation(doc);
  const classes = [
    "vr-tab",
    active ? "vr-tab-active" : "",
    dirty ? "vr-tab-dirty" : "",
    dragging ? "vr-tab-dragging" : "",
    pinned ? "vr-tab-pinned" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      role="tab"
      id={tabDomId(doc)}
      aria-selected={active}
      aria-controls="vr-doc-pane"
      aria-label={accessibleTitle}
      tabIndex={tabbable ? 0 : -1}
      title={tooltip}
      data-vr-tab
      data-vr-tab-path={doc.path}
      data-vr-tab-active={active || undefined}
      data-vr-tab-pinned={pinned || undefined}
      className={classes}
      onPointerDown={(event) => {
        onHoverEnd();
        onPointerDragStart(doc.path, event);
      }}
      onPointerEnter={() => onHoverStart(doc.path)}
      onPointerLeave={onHoverEnd}
      onClick={(event) => tabClick(event, doc.path, onConsumeSuppressedClick, onActivate)}
      onAuxClick={(event) => tabAuxClick(event, doc.path, pinned, onPointerClose)}
      onContextMenu={(event) => onContextMenu(doc, event)}
      onFocus={() => onFocused(doc.path)}
      onBlur={(event) => onBlurred(event.relatedTarget)}
    >
      {active && <TabFuseCurves size={12} left={leftCurve} />}
      <span className="vr-tab-ficon" aria-hidden="true">
        <FileTypeIcon format={doc.format} path={doc.path} size={24} />
      </span>
      {pinned && dirty && (
        <span
          className="vr-tab-dot vr-tab-pinned-dot"
          data-vr-tab-dirty-indicator=""
          aria-hidden="true"
        />
      )}
      {!pinned && (
        <>
          <span className="vr-tab-name">{titleNode ?? title}</span>
          <span className="vr-tab-dot" data-vr-tab-dirty-indicator={dirty || undefined} />
          <button
            type="button"
            data-vr-tab-action
            tabIndex={-1}
            className="vr-tab-x vr-press vr-focus"
            aria-label={`Close ${title}`}
            title="Close"
            onClick={(event) => {
              event.stopPropagation();
              onPointerClose(doc.path);
            }}
          >
            <X size={12} weight="bold" />
          </button>
        </>
      )}
      {dropPosition && (
        <span className="vr-tab-dropbar" data-pos={dropPosition} aria-hidden="true" />
      )}
    </div>
  );
}
