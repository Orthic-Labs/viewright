import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { LoadedDocument } from "../documents/types";
import type { FileEntry } from "../state/library";
import { FileTypeIcon } from "../documents/FileTypeIcon";
import { AppearanceMenu } from "../settings/AppearanceMenu";
import { revealInFileExplorer, setWindowCollapsed } from "../state/bridge";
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

export function Sidebar(props: Props) {
  const { openDocs, activePath, pinnedPaths, recents, titleFor, onReorderTabs, onCollapsedChange } = props;
  const pointerDrag = useRef<PointerTabDrag | null>(null);
  const widthDrag = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const suppressClickPath = useRef<string | null>(null);
  const collapsedRailRef = useRef<HTMLElement | null>(null);
  const collapsedHoveredPathRef = useRef<string | null>(null);
  const collapsedCloseRef = useRef<{ doc: LoadedDocument; top: number } | null>(null);
  // Debounce timer for hiding the X when the cursor leaves it, so moving from the tab wrapper
  // (which fires pointerleave as the cursor enters the X) doesn't make the X flicker off.
  const collapsedCloseHideTimer = useRef<number | null>(null);
  const [tabDragVisual, setTabDragVisual] = useState<TabDragVisual>(null);
  const [collapsedClose, _setCollapsedClose] = useState<{ doc: LoadedDocument; top: number } | null>(null);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [docMenu, setDocMenu] = useState<{ doc: LoadedDocument; x: number; y: number } | null>(null);
  const [filter, setFilter] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(initialSidebarWidth);
  // Manual open/close only — no hover auto-expand. Dual-read the old ReaderRight key once, then write
  // the ViewRight namespace.
  const [open, setOpen] = useState(() => (localStorage.getItem("vr.sidebar.pinned") ?? localStorage.getItem("rr.sidebar.pinned")) !== "0");
  const [compact, setCompact] = useState(isCompactSidebar);
  const collapsed = !open || compact;

  useEffect(() => {
    localStorage.setItem("vr.sidebar.pinned", open ? "1" : "0");
    localStorage.removeItem("rr.sidebar.pinned");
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
  const beginPointerTabDrag = (path: string) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture?.(event.pointerId);
    pointerDrag.current = { element, path, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
  };
  const pointerTabTarget = (event: PointerEvent, fromPath: string) => {
    const target = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el instanceof HTMLElement && el.dataset.vrTabPath) as HTMLElement | undefined;
    const to = target?.dataset.vrTabPath ?? null;
    if (!target || !to || to === fromPath || pinnedPaths.has(to) !== pinnedPaths.has(fromPath)) return null;
    const rect = target.getBoundingClientRect();
    const position: "before" | "after" = event.clientY > rect.top + rect.height / 2 ? "after" : "before";
    return { path: to, position };
  };
  const consumeSuppressedClick = (path: string, event: MouseEvent) => {
    if (suppressClickPath.current !== path) return false;
    event.preventDefault();
    event.stopPropagation();
    suppressClickPath.current = null;
    return true;
  };
  const setCollapsedClose = (next: { doc: LoadedDocument; top: number } | null) => {
    collapsedCloseRef.current = next;
    _setCollapsedClose(next);
  };
  const showCollapsedCloseFor = (doc: LoadedDocument, element: HTMLElement) => {
    const rail = collapsedRailRef.current;
    const railRect = rail?.getBoundingClientRect();
    const tabRect = element.getBoundingClientRect();
    // Ref = identity source-of-truth for the close action.
    collapsedHoveredPathRef.current = doc.path;
    setCollapsedClose({
      doc,
      top: railRect ? tabRect.top - railRect.top + tabRect.height / 2 : tabRect.top + tabRect.height / 2,
    });
  };
  // After the close button closes a tab, the surrounding tab list reflows and the cursor (which
  // is still at the same screen coordinates) may now sit over a different tab — or over empty
  // reader space. Without re-anchoring, the next click would land on whatever elementFromPoint
  // returns at the cursor, which is rarely the close button itself. Walk the DOM at the cursor and,
  // if it's a tab wrapper, show the X for that tab so the next click closes it.
  const reanchorCollapsedCloseAt = (clientX: number, clientY: number) => {
    const rail = collapsedRailRef.current;
    if (!rail) return;
    // Some test environments (jsdom) don't implement elementFromPoint. Bail out gracefully so
    // post-close re-anchoring is a best-effort enhancement, not a hard dependency.
    if (typeof document.elementFromPoint !== "function") return;
    const railRect = rail.getBoundingClientRect();
    // The X hangs outside the rail (left: 34–58 vs the 40px rail). If the cursor is in that
    // overhanging part, re-anchor to the tab at the same y by querying the rail's own x band.
    const probeX = Math.min(clientX, railRect.left + railRect.width / 2);
    const el = document.elementFromPoint(probeX, clientY);
    const tabEl = el?.closest?.("[data-vr-tab-path]") as HTMLElement | null;
    if (!tabEl) return;
    const path = tabEl.dataset.vrTabPath;
    if (!path) return;
    const doc = openDocs.find((d) => d.path === path);
    if (!doc) return;
    showCollapsedCloseFor(doc, tabEl);
  };
  const hideCollapsedClose = () => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
    collapsedHoveredPathRef.current = null;
    setCollapsedClose(null);
  };
  // Debounced hide: lets the cursor cross from a tab wrapper into the X (which lives as a sibling, so
  // the wrapper fires pointerleave the moment the cursor enters the X) without unmounting the X.
  const hideCollapsedCloseSoon = () => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
    collapsedCloseHideTimer.current = window.setTimeout(() => {
      collapsedCloseHideTimer.current = null;
      hideCollapsedClose();
    }, 80);
  };
  const cancelCollapsedCloseHide = () => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
  };

  useEffect(() => {
    if (!collapsedClose) return;
    if (!openDocs.some((doc) => doc.path === collapsedClose.doc.path)) setCollapsedClose(null);
  }, [collapsedClose, openDocs]);

  useEffect(() => {
    return () => {
      if (collapsedCloseHideTimer.current != null) {
        window.clearTimeout(collapsedCloseHideTimer.current);
        collapsedCloseHideTimer.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!collapsed) hideCollapsedClose();
  }, [collapsed, activePath]);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = pointerDrag.current;
      if (!drag) return;
      if (event.pointerId !== drag.pointerId) return;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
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
      suppressClickPath.current = drag.path;
      window.setTimeout(() => {
        if (suppressClickPath.current === drag.path) suppressClickPath.current = null;
      }, 0);
      const target = pointerTabTarget(event, drag.path);
      if (target) onReorderTabs(drag.path, target.path, target.position);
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

  const openDocumentMenu = (doc: LoadedDocument) => (event: MouseEvent) => {
    event.preventDefault();
    setPlusOpen(false);
    setRecentsOpen(false);
    setAppearanceOpen(false);
    setDocMenu({ doc, x: event.clientX, y: event.clientY });
  };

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
      <aside ref={collapsedRailRef} className="no-print vr-chrome relative z-30 flex w-10 shrink-0 flex-col items-center gap-1 overflow-visible bg-panel pb-3 transition-[width] duration-200 ease-out">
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
          className="mt-1 flex min-h-0 flex-1 flex-col items-stretch gap-1 self-stretch overflow-y-auto overflow-x-hidden"
        >
          {sorted.map((d) => {
            const active = d.path === activePath;
            return (
              <div
                key={d.path}
                className="group relative h-8 w-full overflow-visible"
                onPointerEnter={(event) => {
                  cancelCollapsedCloseHide();
                  showCollapsedCloseFor(d, event.currentTarget);
                }}
                onPointerLeave={() => {
                  // Keep the close button target stable unless we leave the tab target itself.
                  // The X is a sibling, so this also fires as the cursor crosses into it — the
                  // debounced hide gives the X's onPointerEnter a chance to cancel the timer.
                  hideCollapsedCloseSoon();
                }}
                onFocus={(event) => showCollapsedCloseFor(d, event.currentTarget)}
              >
              <button
                data-vr-tab-path={d.path}
                data-vr-tab-dragging={tabDragVisual?.fromPath === d.path ? "true" : undefined}
                data-vr-tab-drop-target={tabDragVisual?.toPath === d.path ? "true" : undefined}
                data-vr-tab-drop-position={tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined}
                onClick={(event) => {
                  if (consumeSuppressedClick(d.path, event)) return;
                  props.onActivate(d.path);
                }}
                onPointerDown={beginPointerTabDrag(d.path)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    props.onClose(d.path);
                  }
                }}
                onContextMenu={openDocumentMenu(d)}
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

        {collapsedClose && (
          <button
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();

              // State is the source-of-truth for which tab the X is anchored to; the ref is only
              // a hint updated by hover. Reading both at click time keeps stale-closure no-ops away.
              const current = collapsedCloseRef.current;
              const desiredPath = current?.doc.path ?? collapsedClose.doc.path;
              hideCollapsedClose();
              if (!desiredPath) return;
              if (!openDocs.some((d) => d.path === desiredPath)) return;
              const { clientX, clientY } = event;
              props.onClose(desiredPath);
              // After the close commits, the tab list reflows. Re-anchor the X to whatever tab is
              // now under the cursor so a follow-up click closes that tab without an extra move.
              // queueMicrotask runs after the current React commit, when A is removed and the new
              // tab has taken its place — so elementFromPoint reads the post-close DOM.
              queueMicrotask(() => reanchorCollapsedCloseAt(clientX, clientY));
            }}
            data-vr-tab-action
            aria-label={`Close ${titleFor(collapsedClose.doc)} from sidebar`}
            title={`Close ${titleFor(collapsedClose.doc)}`}
            style={{ top: collapsedClose.top }}
            onPointerEnter={() => {
              // X is a sibling of the tab wrapper, so pointerenter doesn't fire when the cursor is
              // already inside it on mount. Re-sync the ref from current state and cancel any
              // pending hide so the X stays put while the cursor sits on it.
              cancelCollapsedCloseHide();
              const current = collapsedCloseRef.current;
              if (current) collapsedHoveredPathRef.current = current.doc.path;
            }}
            onPointerLeave={() => {
              // Without this, the X (positioned at left-[34px], outside the rail) would persist when
              // the cursor leaves it into the reader pane — the tab wrapper's pointerleave already
              // fired when the cursor entered the X, and nothing else ever cleared it.
              hideCollapsedClose();
            }}
            className="vr-collapsed-tab-close vr-press vr-focus absolute left-[34px] z-[80] flex h-6 w-6 items-center justify-center rounded-lg bg-panel-2 text-[10px] text-paper/80 opacity-85 shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
          >
            <span className="vr-collapsed-tab-close-glyph" aria-hidden="true">
              &#x2715;
            </span>
          </button>
        )}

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
    );
  }

  return (
    <aside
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
          visibleDocs.map((d) => (
            <Row
              key={d.path}
              doc={d}
              title={titleFor(d)}
              active={d.path === activePath}
              pinned={pinnedPaths.has(d.path)}
              onActivate={props.onActivate}
              onClose={props.onClose}
              onTogglePin={props.onTogglePin}
              onPointerTabDragStart={beginPointerTabDrag(d.path)}
              onConsumeSuppressedClick={consumeSuppressedClick}
              dragging={tabDragVisual?.fromPath === d.path}
              dropTarget={tabDragVisual?.toPath === d.path}
              dropPosition={tabDragVisual?.toPath === d.path ? tabDragVisual.position : undefined}
              onContextMenu={openDocumentMenu(d)}
            />
          ))
        )}
      </div>

      {/* Footer — wordmark on the left, settings + appearance as icon buttons on the right. */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <span data-vr-sidebar-footer-brand className="min-w-0 truncate px-1 font-sans text-sm font-semibold text-paper">
          View<span className="text-copper">Right</span>
        </span>
        <div className="flex items-center gap-1">
        <button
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
        <button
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

function Row({
  doc,
  title,
  active,
  pinned,
  onActivate,
  onClose,
  onTogglePin,
  onPointerTabDragStart,
  onConsumeSuppressedClick,
  dragging,
  dropTarget,
  dropPosition,
  onContextMenu,
}: {
  doc: LoadedDocument;
  title: string;
  active: boolean;
  pinned: boolean;
  onActivate: (p: string) => void;
  onClose: (p: string) => void;
  onTogglePin: (p: string) => void;
  onPointerTabDragStart: (event: ReactPointerEvent) => void;
  onConsumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  dropPosition?: "before" | "after";
  onContextMenu: (event: MouseEvent) => void;
}) {
  return (
    <div
      data-vr-tab-path={doc.path}
      data-vr-tab-dragging={dragging ? "true" : undefined}
      data-vr-tab-drop-target={dropTarget ? "true" : undefined}
      data-vr-tab-drop-position={dropTarget ? dropPosition : undefined}
      data-vr-row-active={active ? "true" : undefined}
      onContextMenu={onContextMenu}
      onPointerDown={onPointerTabDragStart}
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
      <button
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
        <span className="truncate">{title}</span>
      </button>
      <span className="flex shrink-0 items-center gap-0.5">
        {doc.format !== "web" && (
          <button
            onClick={() => onTogglePin(doc.path)}
            data-vr-tab-action
            title={pinned ? "Unpin" : "Pin"}
            aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
            className={`vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-mono text-base ${
              pinned ? "text-paper" : "text-muted-2 opacity-80 hover:bg-ink/40 group-hover:opacity-100"
            }`}
          >
            {pinned ? "★" : "☆"}
          </button>
        )}
        <button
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
  const run = (fn: () => void | Promise<void>) => () => {
    void Promise.resolve(fn()).finally(onClose);
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div
        role="menu"
        aria-label={`${titleFor(doc)} tab options`}
        className="vr-pop no-print fixed z-[55] min-w-56 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl"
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
    <button
      role="menuitem"
      onClick={onClick}
      className={menuItemClass}
    >
      {children}
    </button>
  );
}

function Popover({ onClose, className, children }: { onClose: () => void; className: string; children: React.ReactNode }) {
  return (
    <>
      <div className="no-print fixed inset-0 z-30" onClick={onClose} />
      <div role="menu" className={`vr-pop no-print absolute z-40 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl ${className}`}>{children}</div>
    </>
  );
}

function PopItem({ onClick, title, children }: { onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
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
    <button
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
    <button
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
