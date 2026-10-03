import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { LoadedDocument } from "../documents/types";
import type { FileEntry } from "../state/library";
import { setWindowCollapsed } from "../state/tauriBridge";
import { logEvent } from "../state/diagnostics";
import { isLocalFileDoc } from "./sidebar/SidebarPathUtils";
import { useSidebarCollapsedClose } from "./sidebar/useSidebarCollapsedClose";
import { SidebarCollapsedRail } from "./sidebar/SidebarCollapsedRail";
import { SidebarExpandedPanel } from "./sidebar/SidebarExpandedPanel";

interface Props {
  openDocs: LoadedDocument[];
  activePath: string | null;
  pinnedPaths: Set<string>;
  recents: FileEntry[];
  onActivate: (path: string) => void;
  onOpenRecent: (entry: FileEntry) => void;
  onClearRecents?: () => void;
  onClose: (path: string) => void;
  onCloseAll: () => void;
  onTogglePin: (path: string) => void;
  onReorderTabs: (fromPath: string, toPath: string, position?: "before" | "after") => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenSettings: () => void;
  onSearchAll?: () => void;
  onCollapsedChange?: (collapsed: boolean) => void;
  titleFor: (doc: LoadedDocument) => string;
  // Edits-store subscription so an untitled tab's first-line title stays live while typing without
  // re-rendering the memoized sidebar. Optional with no-op defaults so standalone renders/tests work.
  subscribeEdits?: (path: string, cb: () => void) => () => void;
  getEditSnapshot?: (path: string) => string | undefined;
  subscribeDirty?: (path: string, cb: () => void) => () => void;
  isDirty?: (doc: LoadedDocument) => boolean;
  dirtyPaths?: ReadonlySet<string>;
}

function isCompactSidebar() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 640px)").matches
  );
}

type PointerTabDrag = {
  element: HTMLElement;
  moved: boolean;
  path: string;
  pointerId: number;
  startX: number;
  startY: number;
};

type TabDragVisual = {
  fromPath: string;
  toPath: string | null;
  position: "before" | "after";
} | null;

const SIDEBAR_DEFAULT_WIDTH = 256;
const SIDEBAR_MIN_WIDTH = 224;
const SIDEBAR_MAX_WIDTH = 420;
const SIDEBAR_COLLAPSE_WIDTH = 80;

function initialSidebarWidth() {
  if (typeof localStorage === "undefined") return SIDEBAR_DEFAULT_WIDTH;
  const raw = localStorage.getItem("vr.sidebar.width");
  if (raw == null) return SIDEBAR_DEFAULT_WIDTH;
  const stored = Number(raw);
  if (!Number.isFinite(stored)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, stored));
}

// Memoized: App re-renders on every keystroke (edits state), but the sidebar's inputs
// (openDocs/activePath/pinnedPaths/recents/titleFor + stable callbacks) don't change on a keystroke,
// so it must skip that re-render instead of re-running its sort/filter + reconciling every tab row.
export const Sidebar = memo(SidebarImpl);

function SidebarImpl(props: Props) {
  const {
    openDocs,
    activePath,
    pinnedPaths,
    recents,
    onClearRecents = () => {},
    titleFor,
    onReorderTabs,
    onCollapsedChange,
    subscribeEdits = () => () => {},
    getEditSnapshot = () => undefined,
    subscribeDirty = subscribeEdits,
    isDirty = () => false,
    dirtyPaths = new Set(),
  } = props;
  const pointerDrag = useRef<PointerTabDrag | null>(null);
  const widthDrag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    lastWidth?: number;
  } | null>(null);
  const suppressClickPath = useRef<string | null>(null);
  const [tabDragVisual, setTabDragVisual] = useState<TabDragVisual>(null);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [docMenu, setDocMenu] = useState<{ doc: LoadedDocument; x: number; y: number } | null>(
    null,
  );
  const [filter, setFilter] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(initialSidebarWidth);
  // Manual open/close only — no hover auto-expand.
  const [open, setOpen] = useState(() => localStorage.getItem("vr.sidebar.pinned") !== "0");
  const [compact, setCompact] = useState(isCompactSidebar);
  const collapsed = !open || compact;
  useEffect(() => {
    localStorage.setItem("vr.sidebar.pinned", open ? "1" : "0");
  }, [open]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Ctrl+E (App dispatches this) toggles the sidebar from anywhere in the app.
  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    window.addEventListener("viewright:toggle-sidebar", toggle);
    return () => window.removeEventListener("viewright:toggle-sidebar", toggle);
  }, []);

  // Keep the native window in sync with the collapsed state so macOS insets the traffic lights past the
  // thin rail's divider line when collapsed, and returns them to the corner when expanded.
  useEffect(() => {
    onCollapsedChange?.(collapsed);
    void setWindowCollapsed(collapsed);
  }, [collapsed, onCollapsedChange]);

  const sorted = [...openDocs].sort(
    (a, b) => Number(pinnedPaths.has(b.path)) - Number(pinnedPaths.has(a.path)),
  );
  const filterText = filter.trim().toLowerCase();
  const visibleDocs = filterText
    ? sorted.filter(
        (d) =>
          titleFor(d).toLowerCase().includes(filterText) ||
          d.path.toLowerCase().includes(filterText),
      )
    : sorted;
  const openLocalPaths = sorted.filter(isLocalFileDoc).map((d) => d.path);
  const {
    collapsedClose,
    collapsedCloseButtonRef,
    collapsedCloseDetail,
    collapsedCloseDoc,
    collapsedRailRef,
    cancelCollapsedCloseHide,
    closeCollapsedTab,
    handleCollapsedCloseKeyDown,
    handleCollapsedTabKeyDown,
    hideCollapsedClose,
    hideCollapsedCloseOnBlur,
    hideCollapsedCloseSoon,
    isWithinCollapsedTabTarget,
    setCollapsedTabButtonRef,
    setCollapsedTabRowRef,
    showCollapsedCloseFor,
  } = useSidebarCollapsedClose({ activePath, collapsed, onClose: props.onClose, openDocs });
  // Stable (useCallback) so the memoized Row's props don't change identity each Sidebar render — a tab
  // switch then re-renders only the two rows whose `active` flipped, not all N.
  const beginPointerTabDrag = useCallback((path: string, event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture?.(event.pointerId);
    pointerDrag.current = {
      element,
      path,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }, []);
  const pointerTabTarget = useCallback(
    (event: PointerEvent, fromPath: string) => {
      const target = document
        .elementsFromPoint(event.clientX, event.clientY)
        .find((el) => el instanceof HTMLElement && el.dataset.vrTabPath) as HTMLElement | undefined;
      const to = target?.dataset.vrTabPath ?? null;
      if (!target || !to || to === fromPath || pinnedPaths.has(to) !== pinnedPaths.has(fromPath))
        return null;
      const rect = target.getBoundingClientRect();
      const position: "before" | "after" =
        event.clientY > rect.top + rect.height / 2 ? "after" : "before";
      return { path: to, position };
    },
    [pinnedPaths],
  );
  const consumeSuppressedClick = useCallback((path: string, event: MouseEvent) => {
    if (suppressClickPath.current !== path) return false;
    event.preventDefault();
    event.stopPropagation();
    suppressClickPath.current = null;
    return true;
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = pointerDrag.current;
      if (!drag) return;
      if (event.pointerId !== drag.pointerId) return;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 8) {
        drag.moved = true;
        document.body.style.userSelect = "none";
        const target = pointerTabTarget(event, drag.path);
        const nextVisual: NonNullable<TabDragVisual> = {
          fromPath: drag.path,
          toPath: target?.path ?? null,
          position: target?.position ?? "before",
        };
        setTabDragVisual((current) =>
          current?.fromPath === nextVisual.fromPath &&
          current.toPath === nextVisual.toPath &&
          current.position === nextVisual.position
            ? current
            : nextVisual,
        );
        event.preventDefault();
      }
    };
    const onUp = (event: PointerEvent) => {
      const drag = pointerDrag.current;
      pointerDrag.current = null;
      if (!drag) return;
      drag.element.releasePointerCapture?.(drag.pointerId);
      document.body.style.userSelect = "";
      setTabDragVisual(null);
      if (!drag?.moved) return;
      event.preventDefault();
      // Only swallow the click when the drag lands on a REAL reorder target. A small jitter past the
      // threshold with no target should still let the tab ACTIVATE — otherwise a slightly-imprecise
      // click is eaten and the tab won't select (the "tab activation is buggy/laggy" report).
      const target = pointerTabTarget(event, drag.path);
      if (target) {
        suppressClickPath.current = drag.path;
        window.setTimeout(() => {
          if (suppressClickPath.current === drag.path) suppressClickPath.current = null;
        }, 0);
        onReorderTabs(drag.path, target.path, target.position);
      }
    };
    const onCancel = (event: PointerEvent) => {
      const drag = pointerDrag.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      pointerDrag.current = null;
      drag.element.releasePointerCapture?.(drag.pointerId);
      document.body.style.userSelect = "";
      setTabDragVisual(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      document.body.style.userSelect = "";
      setTabDragVisual(null);
    };
  }, [onReorderTabs, pointerTabTarget]);

  const openDocumentMenu = useCallback((doc: LoadedDocument, event: MouseEvent) => {
    event.preventDefault();
    setPlusOpen(false);
    setRecentsOpen(false);
    setAppearanceOpen(false);
    setDocMenu({ doc, x: event.clientX, y: event.clientY });
  }, []);

  const startWidthResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    widthDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: sidebarWidth,
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = widthDrag.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const raw = drag.startWidth + event.clientX - drag.startX;
      if (raw <= SIDEBAR_COLLAPSE_WIDTH) {
        setOpen(false);
        return;
      }
      const next = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, raw));
      setSidebarWidth(next);
      drag.lastWidth = next;
    };
    const finish = (event: PointerEvent) => {
      const drag = widthDrag.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      widthDrag.current = null;
      if (drag.lastWidth !== undefined)
        localStorage.setItem("vr.sidebar.width", String(Math.round(drag.lastWidth)));
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (widthDrag.current) {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      widthDrag.current = null;
    };
  }, []);

  if (collapsed) {
    return (
      <SidebarCollapsedRail
        activePath={activePath}
        beginPointerTabDrag={beginPointerTabDrag}
        cancelCollapsedCloseHide={cancelCollapsedCloseHide}
        collapsedClose={collapsedClose}
        collapsedCloseButtonRef={collapsedCloseButtonRef}
        collapsedCloseDetail={collapsedCloseDetail}
        collapsedCloseDoc={collapsedCloseDoc}
        collapsedRailRef={collapsedRailRef}
        compact={compact}
        consumeSuppressedClick={consumeSuppressedClick}
        closeCollapsedTab={closeCollapsedTab}
        docMenu={docMenu}
        handleCollapsedCloseKeyDown={handleCollapsedCloseKeyDown}
        handleCollapsedTabKeyDown={handleCollapsedTabKeyDown}
        hideCollapsedClose={hideCollapsedClose}
        hideCollapsedCloseOnBlur={hideCollapsedCloseOnBlur}
        hideCollapsedCloseSoon={hideCollapsedCloseSoon}
        isWithinCollapsedTabTarget={isWithinCollapsedTabTarget}
        logEvent={logEvent}
        onActivate={props.onActivate}
        onClose={props.onClose}
        onCloseAll={props.onCloseAll}
        onNew={props.onNew}
        onOpenClipboard={props.onOpenClipboard}
        onOpenDialog={props.onOpenDialog}
        onOpenRecent={props.onOpenRecent}
        onClearRecents={onClearRecents}
        onOpenSettings={props.onOpenSettings}
        onOpenUrl={props.onOpenUrl}
        onTogglePin={props.onTogglePin}
        openDocumentMenu={openDocumentMenu}
        openLocalPaths={openLocalPaths}
        pinnedPaths={pinnedPaths}
        plusOpen={plusOpen}
        recents={recents}
        recentsOpen={recentsOpen}
        setCollapsedTabButtonRef={setCollapsedTabButtonRef}
        setCollapsedTabRowRef={setCollapsedTabRowRef}
        setDocMenu={setDocMenu}
        setOpen={setOpen}
        setPlusOpen={setPlusOpen}
        setRecentsOpen={setRecentsOpen}
        showCollapsedCloseFor={showCollapsedCloseFor}
        sorted={sorted}
        tabDragVisual={tabDragVisual}
        titleFor={titleFor}
        dirtyPaths={dirtyPaths}
        subscribeDirty={subscribeDirty}
        isDirty={isDirty}
      />
    );
  }

  return (
    <SidebarExpandedPanel
      activePath={activePath}
      appearanceOpen={appearanceOpen}
      docMenu={docMenu}
      filter={filter}
      getEditSnapshot={getEditSnapshot}
      onActivate={props.onActivate}
      onClose={props.onClose}
      onCloseAll={props.onCloseAll}
      onNew={props.onNew}
      onOpenClipboard={props.onOpenClipboard}
      onOpenDialog={props.onOpenDialog}
      onOpenRecent={props.onOpenRecent}
      onClearRecents={onClearRecents}
      onOpenSettings={props.onOpenSettings}
      onSearchAll={props.onSearchAll}
      onOpenUrl={props.onOpenUrl}
      onReorderTabsBeginDrag={beginPointerTabDrag}
      onTogglePin={props.onTogglePin}
      openDocumentMenu={openDocumentMenu}
      openLocalPaths={openLocalPaths}
      pinnedPaths={pinnedPaths}
      plusOpen={plusOpen}
      recents={recents}
      recentsOpen={recentsOpen}
      sidebarWidth={sidebarWidth}
      SIDEBAR_MIN_WIDTH={SIDEBAR_MIN_WIDTH}
      SIDEBAR_MAX_WIDTH={SIDEBAR_MAX_WIDTH}
      sorted={sorted}
      startWidthResize={startWidthResize}
      subscribeEdits={subscribeEdits}
      tabDragVisual={tabDragVisual}
      titleFor={titleFor}
      visibleDocs={visibleDocs}
      consumeSuppressedClick={consumeSuppressedClick}
      dirtyPaths={dirtyPaths}
      subscribeDirty={subscribeDirty}
      isDirty={isDirty}
      setAppearanceOpen={setAppearanceOpen}
      setDocMenu={setDocMenu}
      setFilter={setFilter}
      setOpen={setOpen}
      setPlusOpen={setPlusOpen}
      setRecentsOpen={setRecentsOpen}
    />
  );
}
