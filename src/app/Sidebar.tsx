import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { LoadedDocument } from "../documents/types";
import type { FileEntry } from "../state/library";
import { FileTypeIcon } from "../documents/FileTypeIcon";
import { LiveTitle } from "./LiveTitle";
import { AppearanceMenu } from "../settings/AppearanceMenu";
import { revealInFileExplorer, setWindowCollapsed } from "../state/tauriBridge";
import { logEvent } from "../state/diagnostics";
import { toast } from "../state/toastBus";
import { isMac } from "../platform";

interface Props {
  openDocs: LoadedDocument[];
  activePath: string | null;
  pinnedPaths: Set<string>;
  recents: FileEntry[];
  onActivate: (path: string) => void;
  onOpenRecent: (entry: FileEntry) => void;
  onClose: (path: string) => void;
  onCloseAll: () => void;
  onTogglePin: (path: string) => void;
  onReorderTabs: (fromPath: string, toPath: string, position?: "before" | "after") => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenSettings: () => void;
  onCollapsedChange?: (collapsed: boolean) => void;
  titleFor: (doc: LoadedDocument) => string;
  // Edits-store subscription so an untitled tab's first-line title stays live while typing without
  // re-rendering the memoized sidebar. Optional with no-op defaults so standalone renders/tests work.
  subscribeEdits?: (path: string, cb: () => void) => () => void;
  getEditSnapshot?: (path: string) => string | undefined;
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

// New/Open "+" — an SVG icon (not a text glyph) so it matches the 14px stroke weight of the other rail icons.
function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
// Standard "toggle sidebar" glyph (a panel with a divided rail) — used for both open and collapse.
function PanelIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ fill: filled ? "currentColor" : "none", transition: "fill 150ms ease" }}
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function isCompactSidebar() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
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

type CollapsedCloseState = {
  path: string;
  railRight: number;
  rowBottom: number;
  rowTop: number;
  top: number;
  zoneHeight: number;
  zoneLeft: number;
  zoneWidth: number;
};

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

function pointInRect(x: number, y: number, rect: { bottom: number; left: number; right: number; top: number }) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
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
    titleFor,
    onReorderTabs,
    onCollapsedChange,
    subscribeEdits = () => () => {},
    getEditSnapshot = () => undefined,
  } = props;
  const pointerDrag = useRef<PointerTabDrag | null>(null);
  const widthDrag = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const suppressClickPath = useRef<string | null>(null);
  const collapsedRailRef = useRef<HTMLElement | null>(null);
  const collapsedCloseRef = useRef<CollapsedCloseState | null>(null);
  const collapsedCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const collapsedCloseHideTimer = useRef<number | null>(null);
  const collapsedCloseLockedPath = useRef<string | null>(null);
  const collapsedTabButtons = useRef<Map<string, HTMLButtonElement>>(new Map());
  const collapsedTabRows = useRef<Map<string, HTMLDivElement>>(new Map());
  const [tabDragVisual, setTabDragVisual] = useState<TabDragVisual>(null);
  const [collapsedClose, setCollapsedClose] = useState<CollapsedCloseState | null>(null);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [docMenu, setDocMenu] = useState<{ doc: LoadedDocument; x: number; y: number } | null>(null);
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

  const sorted = [...openDocs].sort((a, b) => Number(pinnedPaths.has(b.path)) - Number(pinnedPaths.has(a.path)));
  const filterText = filter.trim().toLowerCase();
  const visibleDocs = filterText ? sorted.filter((d) => titleFor(d).toLowerCase().includes(filterText) || d.path.toLowerCase().includes(filterText)) : sorted;
  const openLocalPaths = sorted.filter(isLocalFileDoc).map((d) => d.path);
  const collapsedCloseDoc = collapsedClose ? openDocs.find((doc) => doc.path === collapsedClose.path) ?? null : null;
  const collapsedCloseDetail = (path: string | null, reason: string) =>
    `reason=${reason}; path=${path ?? "none"}; active=${activePath ?? "none"}; tabs=${openDocs.length}`;
  const isWithinCollapsedTabTarget = (path: string, node: EventTarget | Node | null) =>
    node instanceof HTMLElement && node.closest("[data-vr-tab-path]")?.getAttribute("data-vr-tab-path") === path;
  const isWithinCollapsedCloseTarget = (path: string, node: EventTarget | Node | null) =>
    node instanceof HTMLElement && node.closest("[data-vr-collapsed-close-path]")?.getAttribute("data-vr-collapsed-close-path") === path;
  const collapsedPathHasFocus = (path: string) => isWithinCollapsedTabTarget(path, document.activeElement) || isWithinCollapsedCloseTarget(path, document.activeElement);
  const setCollapsedCloseState = (next: CollapsedCloseState | null) => {
    collapsedCloseRef.current = next;
    if (!next) collapsedCloseButtonRef.current = null;
    setCollapsedClose(next);
  };
  const setCollapsedTabRowRef =
    (path: string) =>
    (node: HTMLDivElement | null) => {
      if (node) collapsedTabRows.current.set(path, node);
      else collapsedTabRows.current.delete(path);
    };
  const setCollapsedTabButtonRef =
    (path: string) =>
    (node: HTMLButtonElement | null) => {
      if (node) collapsedTabButtons.current.set(path, node);
      else collapsedTabButtons.current.delete(path);
    };
  // Stable (useCallback) so the memoized Row's props don't change identity each Sidebar render — a tab
  // switch then re-renders only the two rows whose `active` flipped, not all N.
  const beginPointerTabDrag = useCallback((path: string, event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture?.(event.pointerId);
    pointerDrag.current = { element, path, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
  }, []);
  const pointerTabTarget = (event: PointerEvent, fromPath: string) => {
    const target = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el instanceof HTMLElement && el.dataset.vrTabPath) as HTMLElement | undefined;
    const to = target?.dataset.vrTabPath ?? null;
    if (!target || !to || to === fromPath || pinnedPaths.has(to) !== pinnedPaths.has(fromPath)) return null;
    const rect = target.getBoundingClientRect();
    const position: "before" | "after" = event.clientY > rect.top + rect.height / 2 ? "after" : "before";
    return { path: to, position };
  };
  const consumeSuppressedClick = useCallback((path: string, event: MouseEvent) => {
    if (suppressClickPath.current !== path) return false;
    event.preventDefault();
    event.stopPropagation();
    suppressClickPath.current = null;
    return true;
  }, []);
  const showCollapsedCloseFor = (path: string, element: HTMLElement, reason: "pointerenter" | "focus") => {
    if (collapsedCloseLockedPath.current && collapsedCloseLockedPath.current !== path) return;
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
    const tabRect = element.getBoundingClientRect();
    const railRect = collapsedRailRef.current?.getBoundingClientRect();
    if (!railRect) return;
    const zoneHeight = Math.max(48, tabRect.height + 16);
    const next: CollapsedCloseState = {
      path,
      railRight: railRect.right,
      rowBottom: tabRect.bottom,
      rowTop: tabRect.top,
      top: railRect ? tabRect.top - railRect.top : tabRect.top,
      zoneHeight,
      zoneLeft: railRect.left + 16,
      zoneWidth: 58,
    };
    const current = collapsedCloseRef.current;
    if (
      current?.path === next.path &&
      current.rowTop === next.rowTop &&
      current.zoneLeft === next.zoneLeft &&
      current.zoneHeight === next.zoneHeight
    ) {
      return;
    }
    if (reason === "focus") collapsedCloseLockedPath.current = path;
    logEvent("sidebar:collapsed-close:show", `${collapsedCloseDetail(path, reason)}; top=${Math.round(next.top)}`);
    setCollapsedCloseState(next);
  };
  const hideCollapsedClose = (reason: string) => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
    const current = collapsedCloseRef.current;
    if (!current) return;
    collapsedCloseLockedPath.current = null;
    logEvent("sidebar:collapsed-close:hide", collapsedCloseDetail(current.path, reason));
    setCollapsedCloseState(null);
  };
  const hideCollapsedCloseSoon = () => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
    }
    collapsedCloseHideTimer.current = window.setTimeout(() => {
      collapsedCloseHideTimer.current = null;
      const current = collapsedCloseRef.current;
      if (!current) return;
      collapsedCloseLockedPath.current = null;
      logEvent("sidebar:collapsed-close:hide", collapsedCloseDetail(current.path, "pointerleave-timeout"));
      setCollapsedCloseState(null);
    }, 220);
  };
  const cancelCollapsedCloseHide = () => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
  };
  const hideCollapsedCloseOnBlur = (path: string) => (event: ReactFocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    if (isWithinCollapsedCloseTarget(path, event.relatedTarget)) return;
    hideCollapsedClose("blur");
  };
  // Single close path for mouse (pointerdown) and keyboard (Enter/Space). Hide first so the portal
  // unmounts before onClose re-renders the list; guard against a path that's already gone.
  const closeCollapsedTab = (path: string, reason: string) => {
    logEvent("sidebar:collapsed-close:click", collapsedCloseDetail(path, reason));
    hideCollapsedClose(reason);
    if (!openDocs.some((doc) => doc.path === path)) return;
    props.onClose(path);
  };
  const focusCollapsedTabButton = (path: string) => {
    collapsedTabButtons.current.get(path)?.focus();
  };
  const handleCollapsedTabKeyDown = (path: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (collapsedCloseRef.current?.path !== path) return;
    event.preventDefault();
    collapsedCloseLockedPath.current = path;
    collapsedCloseButtonRef.current?.focus();
  };
  const handleCollapsedCloseKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === "Enter" || event.key === " ") && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const path = collapsedCloseRef.current?.path;
      if (!path) return;
      // onClick is neutralized (close runs on pointerdown for mouse), so keyboard activation must
      // close here and preventDefault stops the button's default synthetic click.
      event.preventDefault();
      closeCollapsedTab(path, "keyboard");
      return;
    }
    if (event.key === "Tab" && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const path = collapsedCloseRef.current?.path;
      if (!path) return;
      event.preventDefault();
      focusCollapsedTabButton(path);
      return;
    }
    if (event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const path = collapsedCloseRef.current?.path;
      if (!path) return;
      event.preventDefault();
      hideCollapsedClose("keyboard-escape");
      focusCollapsedTabButton(path);
    }
  };

  useEffect(() => {
    if (!collapsedClose) return;
    if (!openDocs.some((doc) => doc.path === collapsedClose.path)) {
      logEvent("sidebar:collapsed-close:hide", collapsedCloseDetail(collapsedClose.path, "openDocs-changed"));
      collapsedCloseLockedPath.current = null;
      setCollapsedCloseState(null);
    }
  }, [collapsedClose, openDocs]);

  useEffect(() => {
    if (!collapsed) hideCollapsedClose("sidebar-expanded");
  }, [collapsed]);

  useEffect(() => {
    if (!collapsed || !collapsedClose) {
      collapsedCloseLockedPath.current = null;
      return;
    }
    const onPointerMove = (event: PointerEvent) => {
      const current = collapsedCloseRef.current;
      const railRect = collapsedRailRef.current?.getBoundingClientRect();
      const rowEl = current ? collapsedTabRows.current.get(current.path) ?? null : null;
      if (!current || !railRect || !rowEl) {
        hideCollapsedClose("geometry-missing");
        return;
      }
      if (collapsedPathHasFocus(current.path)) {
        cancelCollapsedCloseHide();
        return;
      }
      const rowRect = rowEl.getBoundingClientRect();
      // Keep-alive zone must hug the floating close button (rail.left+34..+58) and the row, with only a
      // couple px of slack. A wider overhang left a dead band past the button where a resting cursor —
      // which fires no pointermove — kept the button visible instead of dismissing it.
      const safeRect = {
        left: railRect.left + 14,
        right: railRect.left + 60,
        top: rowRect.top - 6,
        bottom: rowRect.bottom + 6,
      };
      const buttonRect = {
        left: railRect.left + 30,
        right: railRect.left + 62,
        top: rowRect.top,
        bottom: rowRect.bottom,
      };
      const hoveredRow =
        typeof document.elementsFromPoint === "function"
          ? (document
              .elementsFromPoint(event.clientX, event.clientY)
              .find((el) => el instanceof HTMLElement && el.dataset.vrCollapsedTabRowPath) as HTMLElement | undefined)
          : undefined;
      const hoveredPath = hoveredRow?.dataset.vrCollapsedTabRowPath ?? null;
      const withinRail = event.clientX <= railRect.right + 2;
      const insideCurrent =
        pointInRect(event.clientX, event.clientY, rowRect) ||
        pointInRect(event.clientX, event.clientY, safeRect) ||
        pointInRect(event.clientX, event.clientY, buttonRect);

      if (insideCurrent) {
        cancelCollapsedCloseHide();
        if (event.clientX > railRect.right - 2) {
          collapsedCloseLockedPath.current = current.path;
        } else if (collapsedCloseLockedPath.current === current.path) {
          collapsedCloseLockedPath.current = null;
        }
        return;
      }

      if (hoveredPath && withinRail && collapsedCloseLockedPath.current !== current.path) {
        const hoveredEl = collapsedTabRows.current.get(hoveredPath);
        if (hoveredEl) {
          showCollapsedCloseFor(hoveredPath, hoveredEl, "pointerenter");
          return;
        }
      }

      if (withinRail) collapsedCloseLockedPath.current = null;
      hideCollapsedCloseSoon();
    };
    const onResize = () => hideCollapsedClose("resize");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
    };
  }, [collapsed, collapsedClose]);

  useEffect(() => {
    return () => {
      if (collapsedCloseHideTimer.current != null) {
        window.clearTimeout(collapsedCloseHideTimer.current);
      }
    };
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
        const nextVisual: NonNullable<TabDragVisual> = { fromPath: drag.path, toPath: target?.path ?? null, position: target?.position ?? "before" };
        setTabDragVisual((current) =>
          current?.fromPath === nextVisual.fromPath && current.toPath === nextVisual.toPath && current.position === nextVisual.position ? current : nextVisual,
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
  }, [pinnedPaths, onReorderTabs]);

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
    widthDrag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: sidebarWidth };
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
      localStorage.setItem("vr.sidebar.width", String(Math.round(next)));
    };
    const finish = (event: PointerEvent) => {
      const drag = widthDrag.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      widthDrag.current = null;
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
    // Collapsed rail stays thin (48px). The first control is nudged down 2px so its centerline matches
    // the Windows titlebar menu row without introducing a divider sliver at the rounded content corner.
    return (
      <>
        <aside ref={collapsedRailRef} data-vr-sidebar="collapsed" data-tauri-drag-region className="no-print vr-chrome relative z-40 flex w-10 shrink-0 flex-col items-center gap-1 overflow-visible bg-panel pb-3 transition-[width] duration-200 ease-out">
        <RailBtn title={compact ? "Sidebar compact" : "Show sidebar"} onClick={() => setOpen(true)} shellControl="sidebar-toggle" className="mt-0.5">
          <PanelIcon />
        </RailBtn>
        <RailBtn title="New or open document" onClick={() => setPlusOpen((o) => !o)}>
          <PlusIcon />
        </RailBtn>
        <RailBtn title="Recent documents" onClick={() => setRecentsOpen((o) => !o)}>
          <ClockIcon />
        </RailBtn>

        {plusOpen && <NewOpenMenu className="left-10 top-11 w-44" onClose={() => setPlusOpen(false)} onNew={props.onNew} onOpenDialog={props.onOpenDialog} onOpenUrl={props.onOpenUrl} onOpenClipboard={props.onOpenClipboard} />}
        {recentsOpen && <RecentsMenu className="left-10 top-20 w-56" onClose={() => setRecentsOpen(false)} recents={recents} onOpenRecent={props.onOpenRecent} />}

        {/* Open documents (tabs) BELOW the action group. Active tabs fuse into the reader surface. */}
        <div
          data-vr-collapsed-sidebar-documents-list
          className="mt-1 flex min-h-0 flex-1 flex-col items-stretch gap-1 self-stretch overflow-y-auto overflow-x-hidden"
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
                onPointerEnter={(event) => showCollapsedCloseFor(d.path, event.currentTarget, "pointerenter")}
                onPointerLeave={hideCollapsedCloseSoon}
                onFocus={(event) => showCollapsedCloseFor(d.path, event.currentTarget, "focus")}
                onBlur={hideCollapsedCloseOnBlur(d.path)}
              >
                <button type="button"
                  ref={setCollapsedTabButtonRef(d.path)}
                  data-vr-tab-path={d.path}
                  data-vr-tab-dragging={tabDragVisual?.fromPath === d.path ? "true" : undefined}
                  data-vr-tab-drop-target={tabDragVisual?.toPath === d.path ? "true" : undefined}
                  data-vr-tab-drop-position={tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined}
                  onKeyDown={handleCollapsedTabKeyDown(d.path)}
                  onClick={(event) => {
                    if (consumeSuppressedClick(d.path, event)) return;
                    logEvent("sidebar:collapsed-tab:activate", collapsedCloseDetail(d.path, "click"));
                    props.onActivate(d.path);
                  }}
                  onPointerDown={(e) => beginPointerTabDrag(d.path, e)}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      props.onClose(d.path);
                    }
                  }}
                  onContextMenu={(e) => openDocumentMenu(d, e)}
                  // Collapsed tabs have no visible text; the next structural sidebar render refreshes the
                  // tooltip/label. The expanded tab title below subscribes at text-node level while typing.
                  title={titleFor(d)}
                  aria-label={titleFor(d)}
                  className={`relative flex h-8 items-center justify-center transition-[opacity,transform,box-shadow,background-color,color] ${
                    active
                      ? "vr-collapsed-tab-fuse z-10 w-full rounded-l-lg rounded-r-none bg-[var(--reader-surface)] text-[var(--reader-text)]"
                      : "mx-auto w-8 rounded-md text-muted hover:bg-panel-2 hover:text-paper"
                  } ${tabDragVisual?.fromPath === d.path ? "scale-95 opacity-55" : ""} ${tabDragVisual?.toPath === d.path ? "ring-2 ring-copper/80 ring-offset-2 ring-offset-panel" : ""}`}
                >
                  {active && tabDragVisual?.toPath !== d.path && tabDragVisual?.fromPath !== d.path && (
                    <span data-vr-active-marker className="absolute left-1 top-1.5 h-5 w-0.5 rounded-full bg-copper" />
                  )}
                  {tabDragVisual?.toPath === d.path && (
                    <span className={`absolute left-1 right-1 h-0.5 rounded-full bg-copper ${tabDragVisual.position === "after" ? "-bottom-1" : "-top-1"}`} />
                  )}
                  <FileTypeIcon format={d.format} path={d.path} size={18} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-auto">
          <RailBtn title="Settings" onClick={props.onOpenSettings}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </RailBtn>
        </div>
        {docMenu && (
          <DocumentMenu
            menu={docMenu}
            openLocalPaths={openLocalPaths}
            pinned={pinnedPaths.has(docMenu.doc.path)}
            onClose={() => setDocMenu(null)}
            onActivate={props.onActivate}
            onCloseDoc={props.onClose}
            onCloseAll={props.onCloseAll}
            onTogglePin={props.onTogglePin}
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
            <HeaderBtn title="New or open document" onClick={() => setPlusOpen((o) => !o)}>
              <PlusIcon />
            </HeaderBtn>
            <HeaderBtn title="Recent documents" onClick={() => setRecentsOpen((o) => !o)}>
              <ClockIcon />
            </HeaderBtn>
          </div>
          {plusOpen && <NewOpenMenu className="right-3 top-[4.25rem] w-44" onClose={() => setPlusOpen(false)} onNew={props.onNew} onOpenDialog={props.onOpenDialog} onOpenUrl={props.onOpenUrl} onOpenClipboard={props.onOpenClipboard} />}
          {recentsOpen && <RecentsMenu className="right-3 top-[4.25rem] w-56" onClose={() => setRecentsOpen(false)} recents={recents} onOpenRecent={props.onOpenRecent} />}
        </div>
        {sorted.length > 4 && (
          <div className="px-3 pb-1.5">
            <input
              data-vr-filter-input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setFilter("")}
              aria-label="Filter open documents"
              placeholder="Filter…"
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
                onActivate={props.onActivate}
                onClose={props.onClose}
                onTogglePin={props.onTogglePin}
                onPointerDragStart={beginPointerTabDrag}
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
        <span data-vr-sidebar-footer-brand className="min-w-0 truncate px-1 font-sans text-sm font-semibold text-paper">
          View<span className="text-copper">Right</span>
        </span>
        <div className="flex items-center gap-1">
        <button type="button"
          onClick={props.onOpenSettings}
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
        {appearanceOpen && <AppearanceMenu onClose={() => setAppearanceOpen(false)} onMore={props.onOpenSettings} />}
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
          onActivate={props.onActivate}
          onCloseDoc={props.onClose}
          onCloseAll={props.onCloseAll}
          onTogglePin={props.onTogglePin}
          titleFor={titleFor}
        />
      )}
    </aside>
  );
}

const pop = (fn: () => void, close: () => void) => () => {
  fn();
  close();
};

// New / Open and Recents popovers render identically in the collapsed rail and the expanded header —
// only their anchor position (className) differs. Shared here so the two render sites stay in sync.
function NewOpenMenu({
  className,
  onClose,
  onNew,
  onOpenDialog,
  onOpenUrl,
  onOpenClipboard,
}: {
  className: string;
  onClose: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
}) {
  return (
    <Popover onClose={onClose} className={className}>
      <PopItem onClick={pop(() => onNew("txt"), onClose)}>New text</PopItem>
      <PopItem onClick={pop(() => onNew("md"), onClose)}>New Markdown</PopItem>
      <PopItem onClick={pop(() => onNew("docx"), onClose)}>New DOCX</PopItem>
      <PopItem onClick={pop(onOpenDialog, onClose)}>Open file…</PopItem>
      <PopItem onClick={pop(onOpenUrl, onClose)}>Open URL…</PopItem>
      <PopItem onClick={pop(onOpenClipboard, onClose)}>From clipboard</PopItem>
    </Popover>
  );
}

function RecentsMenu({
  className,
  onClose,
  recents,
  onOpenRecent,
}: {
  className: string;
  onClose: () => void;
  recents: FileEntry[];
  onOpenRecent: (entry: FileEntry) => void;
}) {
  return (
    <Popover onClose={onClose} className={className}>
      <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Recent</div>
      {recents.length === 0 ? (
        <div className="px-3 py-1 font-mono text-xs text-muted-2">Nothing yet.</div>
      ) : (
        recents.slice(0, 12).map((r) => (
          <PopItem key={r.token} title={r.displayName} onClick={pop(() => onOpenRecent(r), onClose)}>
            <span className="mr-2 shrink-0">
              <FileTypeIcon format={r.format} path={r.token} size={18} />
            </span>
            <span className="truncate">{r.displayName}</span>
          </PopItem>
        ))
      )}
    </Popover>
  );
}

// Memoized so a tab switch (activePath change re-renders the whole sidebar) only re-renders the two
// rows whose `active` actually flipped — not all N. Requires every prop to be referentially stable:
// the callbacks are useCallback'd in SidebarImpl and take the path/doc as an argument (not pre-bound).
const Row = memo(RowImpl);

function RowImpl({
  doc,
  title,
  titleNode,
  active,
  pinned,
  onActivate,
  onClose,
  onTogglePin,
  onPointerDragStart,
  onConsumeSuppressedClick,
  dragging,
  dropTarget,
  dropPosition,
  onContextMenu,
}: {
  doc: LoadedDocument;
  title: string;
  titleNode?: ReactNode;
  active: boolean;
  pinned: boolean;
  onActivate: (p: string) => void;
  onClose: (p: string) => void;
  onTogglePin: (p: string) => void;
  onPointerDragStart: (path: string, event: ReactPointerEvent) => void;
  onConsumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  dropPosition?: "before" | "after";
  onContextMenu: (doc: LoadedDocument, event: MouseEvent) => void;
}) {
  return (
    <div
      data-vr-tab-path={doc.path}
      data-vr-tab-dragging={dragging ? "true" : undefined}
      data-vr-tab-drop-target={dropTarget ? "true" : undefined}
      data-vr-tab-drop-position={dropTarget ? dropPosition : undefined}
      data-vr-row-active={active ? "true" : undefined}
      onContextMenu={(event) => onContextMenu(doc, event)}
      onPointerDown={(event) => onPointerDragStart(doc.path, event)}
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
        if (onConsumeSuppressedClick(doc.path, event)) return;
        onActivate(doc.path);
      }}
      className={`group relative flex items-center gap-1.5 py-1.5 pl-3 pr-2 ml-2 transition-[opacity,transform,box-shadow,background-color,color] ${
        active
          ? "vr-sidebar-tab-fuse z-10 rounded-l-xl rounded-r-none bg-[var(--reader-surface)] text-[var(--reader-text)]"
          : "mr-2 rounded-xl text-paper/80 hover:bg-panel-2"
      } ${dragging ? "scale-[0.99] opacity-55" : ""} ${dropTarget ? "shadow-[inset_0_2px_0_var(--copper)] bg-copper/10" : ""}`}
    >
      {active && !dragging && !dropTarget && <span data-vr-active-marker className="absolute left-1.5 top-2 bottom-2 w-0.5 rounded-full bg-copper" />}
      {dropTarget && (
        <span className={`pointer-events-none absolute left-3 right-3 h-0.5 rounded-full bg-copper ${dropPosition === "after" ? "bottom-0" : "top-0"}`} />
      )}
      <button type="button"
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            onClose(doc.path);
          }
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left font-sans text-sm"
        title={doc.path}
      >
        <span className="shrink-0">
          <FileTypeIcon format={doc.format} path={doc.path} size={18} />
        </span>
        <span className="truncate">{titleNode ?? title}</span>
      </button>
      <span className="flex shrink-0 items-center gap-0.5">
        {doc.format !== "web" && (
          <button type="button"
            onClick={() => onTogglePin(doc.path)}
            data-vr-tab-action
            title={pinned ? "Unpin" : "Pin"}
            aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
            className={`vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded ${
              pinned ? "text-paper" : "text-muted-2 opacity-80 hover:bg-ink/40 group-hover:opacity-100"
            }`}
          >
            <StarIcon filled={pinned} />
          </button>
        )}
        <button type="button"
          onClick={() => onClose(doc.path)}
          data-vr-tab-action
          title="Close"
          aria-label={`Close ${title}`}
          className="vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-mono text-base text-muted-2 opacity-80 hover:bg-ink/40 hover:text-paper group-hover:opacity-100"
        >
          &#x2715;
        </button>
      </span>
    </div>
  );
}

function isLocalFileDoc(doc: LoadedDocument): boolean {
  return doc.format !== "web" && !doc.path.startsWith("untitled:");
}

function pathFolder(path: string): string {
  const lastSlash = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return lastSlash <= 0 ? "" : path.slice(0, lastSlash);
}

function pathBase(path: string): string {
  const lastSlash = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return lastSlash < 0 ? path : path.slice(lastSlash + 1);
}

function pathSeparator(path: string): "\\" | "/" {
  return path.includes("\\") ? "\\" : "/";
}

function splitPath(path: string): string[] {
  return path.split(/[\\/]+/).filter(Boolean);
}

function commonFolder(paths: string[]): string {
  if (paths.length < 2) return pathFolder(paths[0] ?? "");
  const sep = pathSeparator(paths[0]);
  const dirs = paths.map((path) => splitPath(pathFolder(path)));
  const first = dirs[0] ?? [];
  const common: string[] = [];
  for (let i = 0; i < first.length; i++) {
    const part = first[i];
    if (dirs.every((dir) => dir[i]?.toLowerCase() === part.toLowerCase())) common.push(part);
    else break;
  }
  return common.join(sep);
}

function relativePath(path: string, openLocalPaths: string[]): string {
  const base = commonFolder(openLocalPaths);
  if (!base) return pathBase(path);
  const next = path.slice(base.length).replace(/^[\\/]+/, "");
  return next || pathBase(path);
}

function breadcrumbPath(path: string): string {
  return splitPath(path).join(" > ");
}

async function copyText(text: string) {
  try {
    await navigator.clipboard?.writeText(text);
    toast("Copied to clipboard", "success");
  } catch {
    // Clipboard can reject (permissions / no focus) — don't leak an unhandled rejection.
    toast("Couldn't copy to clipboard", "error");
  }
}

function DocumentMenu({
  menu,
  openLocalPaths,
  pinned,
  onClose,
  onActivate,
  onCloseDoc,
  onCloseAll,
  onTogglePin,
  titleFor,
}: {
  menu: { doc: LoadedDocument; x: number; y: number };
  openLocalPaths: string[];
  pinned: boolean;
  onClose: () => void;
  onActivate: (path: string) => void;
  onCloseDoc: (path: string) => void;
  onCloseAll: () => void;
  onTogglePin: (path: string) => void;
  titleFor: (doc: LoadedDocument) => string;
}) {
  const { doc, x, y } = menu;
  const local = isLocalFileDoc(doc);
  const pathText = doc.web?.url ?? doc.path;
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 80);
  }, [closing, onClose]);
  useEffect(() => () => { if (closeTimer.current != null) window.clearTimeout(closeTimer.current); }, []);
  const run = (fn: () => void | Promise<void>) => () => {
    void Promise.resolve(fn()).finally(close);
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50" onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }} />
      <div
        role="menu"
        aria-label={`${titleFor(doc)} tab options`}
        className={`vr-pop vr-pop-menu-tl${closing ? " vr-pop-exit" : ""} no-print fixed z-[55] min-w-56 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl`}
        style={{ left: Math.max(8, Math.min(x, window.innerWidth - 244)), top: Math.max(8, Math.min(y, window.innerHeight - 320)) }}
      >
        <MenuItem onClick={run(() => onActivate(doc.path))}>Open</MenuItem>
        <MenuItem onClick={run(() => onCloseDoc(doc.path))}>Close</MenuItem>
        <MenuItem onClick={run(onCloseAll)}>Close all</MenuItem>
        {local && <MenuItem onClick={run(() => onTogglePin(doc.path))}>{pinned ? "Unpin" : "Pin"}</MenuItem>}
        <MenuSeparator />
        <MenuItem onClick={run(() => copyText(pathText))}>{doc.format === "web" ? "Copy URL" : "Copy Path"}</MenuItem>
        {local && <MenuItem onClick={run(() => copyText(relativePath(doc.path, openLocalPaths)))}>Copy Relative Path</MenuItem>}
        {local && <MenuItem onClick={run(() => copyText(pathBase(doc.path)))}>Copy File Name</MenuItem>}
        {local && <MenuItem onClick={run(() => copyText(pathFolder(doc.path)))}>Copy Folder Path</MenuItem>}
        {local && <MenuItem onClick={run(() => copyText(breadcrumbPath(doc.path)))}>Copy Breadcrumbs Path</MenuItem>}
        {local && (
          <>
            <MenuSeparator />
            <MenuItem onClick={run(() => revealInFileExplorer(doc.path))}>Reveal in File Explorer</MenuItem>
          </>
        )}
      </div>
    </>
  );
}

function MenuSeparator() {
  return <div className="my-1 h-px bg-line" />;
}

const menuItemClass =
  "vr-press vr-focus flex w-full items-center px-3 py-1.5 text-left font-sans text-sm text-paper/85 hover:bg-ink/50 hover:text-paper focus-visible:bg-ink/50 focus-visible:text-paper";

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button"
      role="menuitem"
      onClick={onClick}
      className={menuItemClass}
    >
      {children}
    </button>
  );
}

function Popover({ onClose, className, children }: { onClose: () => void; className: string; children: React.ReactNode }) {
  const [closing, setClosing] = useState(false);
  const t = useRef<number | null>(null);
  const close = () => {
    if (closing) return;
    setClosing(true);
    t.current = window.setTimeout(onClose, 80);
  };
  useEffect(() => () => { if (t.current != null) window.clearTimeout(t.current); }, []);
  return (
    <>
      <div className="no-print fixed inset-0 z-30" onClick={close} />
      <div role="menu" className={`vr-pop vr-pop-menu-tr${closing ? " vr-pop-exit" : ""} no-print absolute z-40 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl ${className}`}>{children}</div>
    </>
  );
}

function PopItem({ onClick, title, children }: { onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button type="button"
      role="menuitem"
      onClick={onClick}
      title={title}
      className={menuItemClass}
    >
      {children}
    </button>
  );
}

function HeaderBtn({
  title,
  bordered,
  onClick,
  children,
}: {
  title: string;
  bordered?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      data-vr-tooltip={title}
      data-vr-tooltip-side="bottom"
      className={`vr-icon-tooltip vr-press vr-focus flex h-7 min-w-7 items-center justify-center rounded px-1 font-mono text-xs text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      }`}
    >
      {children}
    </button>
  );
}

function RailBtn({
  title,
  bordered,
  onClick,
  children,
  className = "",
  shellControl,
}: {
  title: string;
  bordered?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  shellControl?: string;
}) {
  return (
    <button type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      data-vr-tooltip={title}
      data-vr-tooltip-side="right"
      data-vr-shell-control={shellControl}
      className={`vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded font-mono text-sm text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      } ${className}`}
    >
      {children}
    </button>
  );
}

