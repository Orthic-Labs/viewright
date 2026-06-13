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
  onNew: () => void;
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

export function Sidebar(props: Props) {
  const { openDocs, activePath, pinnedPaths, recents, titleFor, onReorderTabs, onCollapsedChange } = props;
  const pointerDrag = useRef<PointerTabDrag | null>(null);
  const suppressClickPath = useRef<string | null>(null);
  const [tabDragVisual, setTabDragVisual] = useState<TabDragVisual>(null);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [docMenu, setDocMenu] = useState<{ doc: LoadedDocument; x: number; y: number } | null>(null);
  const [filter, setFilter] = useState("");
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

  if (collapsed) {
    // Collapsed rail stays thin (48px) with a full-height divider line. On macOS the native traffic
    // lights are inset to the RIGHT of this line (see traffic_lights.rs, driven by the setWindowCollapsed
    // effect above), so the line never bisects them and the rail's top button sits just left of them.
    return (
      <aside className="no-print vr-chrome relative flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel pb-3 transition-[width] duration-200 ease-out">
        {/* Action icons at the TOP. No top padding: the first (toggle) button is h-8, so starting it at
            y=0 centers it on the macOS traffic lights' 16px line; the rest stack below with the gap. */}
        <RailBtn title={compact ? "Sidebar compact" : "Open sidebar"} onClick={() => setOpen(true)}>
          <PanelIcon />
        </RailBtn>
        <RailBtn title="New / Open" onClick={() => setPlusOpen((o) => !o)}>
          <PlusIcon />
        </RailBtn>
        <RailBtn title="Recent files" onClick={() => setRecentsOpen((o) => !o)}>
          <ClockIcon />
        </RailBtn>

        {plusOpen && <NewOpenMenu className="left-12 top-11 w-44" onClose={() => setPlusOpen(false)} onNew={props.onNew} onOpenDialog={props.onOpenDialog} onOpenUrl={props.onOpenUrl} onOpenClipboard={props.onOpenClipboard} />}
        {recentsOpen && <RecentsMenu className="left-12 top-20 w-56" onClose={() => setRecentsOpen(false)} recents={recents} onOpenRecent={props.onOpenRecent} />}

        {/* Open documents (tabs) BELOW the action group, with the active one marked by the copper bar. */}
        <div className="mt-1 flex min-h-0 flex-1 flex-col items-center gap-1 self-stretch overflow-y-auto overflow-x-hidden">
          {sorted.map((d) => {
            const active = d.path === activePath;
            return (
              <button
                key={d.path}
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
                className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded transition-[opacity,transform,box-shadow] ${
                  active ? "bg-ink/60 text-paper" : "text-muted hover:bg-ink/40 hover:text-paper"
                } ${tabDragVisual?.fromPath === d.path ? "scale-95 opacity-55" : ""} ${tabDragVisual?.toPath === d.path ? "ring-2 ring-copper/80 ring-offset-2 ring-offset-panel" : ""}`}
              >
                {active && tabDragVisual?.toPath !== d.path && tabDragVisual?.fromPath !== d.path && <span className="absolute left-0 top-1.5 h-5 w-[3px] rounded-r bg-copper" />}
                {tabDragVisual?.toPath === d.path && (
                  <span className={`absolute left-1 right-1 h-0.5 rounded-full bg-copper ${tabDragVisual.position === "after" ? "-bottom-1" : "-top-1"}`} />
                )}
                <FileTypeIcon format={d.format} path={d.path} size={18} />
              </button>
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
    );
  }

  return (
    <aside className="no-print vr-chrome flex w-64 shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 ease-out">
      {/* On macOS the native traffic lights sit top-left, so the action buttons go to the RIGHT edge
          (clearly separated from the lights) and the wordmark is dropped — the app name shows in the
          centered title when idle. The empty left half is a drag region. The header is a fixed 32px tall
          so the buttons' centers land on the lights' centerline (16px from the window top). Windows keeps
          the wordmark left, buttons right. */}
      <div
        data-tauri-drag-region
        className={`relative flex items-center px-4 ${isMac() ? "h-8 justify-end" : "py-3 justify-between"}`}
      >
        {!isMac() && (
          <span className="font-mono text-sm tracking-wide text-paper">
            View<span className="text-copper">Right</span>
          </span>
        )}
        <div className="flex items-center gap-1">
          <HeaderBtn title="New / Open" onClick={() => setPlusOpen((o) => !o)}>
            <PlusIcon />
          </HeaderBtn>
          <HeaderBtn title="Recent files" onClick={() => setRecentsOpen((o) => !o)}>
            <ClockIcon />
          </HeaderBtn>
          <HeaderBtn title="Collapse sidebar" onClick={() => setOpen(false)}>
            <PanelIcon />
          </HeaderBtn>
        </div>

        {plusOpen && <NewOpenMenu className="right-2 top-12 w-44" onClose={() => setPlusOpen(false)} onNew={props.onNew} onOpenDialog={props.onOpenDialog} onOpenUrl={props.onOpenUrl} onOpenClipboard={props.onOpenClipboard} />}
        {recentsOpen && <RecentsMenu className="right-2 top-12 w-56" onClose={() => setRecentsOpen(false)} recents={recents} onOpenRecent={props.onOpenRecent} />}
      </div>

      <div className="mt-1 min-h-0 flex-1 overflow-auto">
        <div className="px-4 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Open</div>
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

      {/* Footer — Settings (left, text) + appearance (right, icon) */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <button
          onClick={props.onOpenSettings}
          className="vr-press vr-focus flex items-center gap-1.5 rounded px-2 py-1 font-mono text-xs text-muted hover:bg-ink/40 hover:text-paper"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          Settings
        </button>
        <button
          onClick={() => setAppearanceOpen((o) => !o)}
          title="Appearance"
          aria-label="Appearance"
          className="vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none" />
          </svg>
        </button>
        {appearanceOpen && <AppearanceMenu onClose={() => setAppearanceOpen(false)} onMore={props.onOpenSettings} />}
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
  onNew: () => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
}) {
  return (
    <Popover onClose={onClose} className={className}>
      <PopItem onClick={pop(onNew, onClose)}>New text</PopItem>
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
      onContextMenu={onContextMenu}
      onPointerDown={onPointerTabDragStart}
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
        if (onConsumeSuppressedClick(doc.path, event)) return;
        onActivate(doc.path);
      }}
      className={`group relative flex items-center gap-1.5 py-1.5 pl-4 pr-2 transition-[opacity,transform,box-shadow] ${
        active ? "bg-ink/50 text-paper" : "text-paper/80 hover:bg-ink/30"
      } ${dragging ? "scale-[0.99] opacity-55" : ""} ${dropTarget ? "shadow-[inset_0_2px_0_var(--copper)] bg-copper/10" : ""}`}
    >
      {active && !dragging && !dropTarget && <span className="absolute left-0 top-0 h-full w-[3px] bg-copper" />}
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
      <div className="fixed inset-0 z-50" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div
        role="menu"
        aria-label={`${titleFor(doc)} tab options`}
        className="vr-pop fixed z-[55] min-w-56 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl"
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
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div role="menu" className={`vr-pop absolute z-40 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl ${className}`}>{children}</div>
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

function HeaderBtn({ title, bordered, onClick, children }: { title: string; bordered?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`vr-press vr-focus flex h-7 min-w-7 items-center justify-center rounded px-1 font-mono text-xs text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      }`}
    >
      {children}
    </button>
  );
}

function RailBtn({ title, bordered, onClick, children }: { title: string; bordered?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`vr-press vr-focus flex h-8 w-8 items-center justify-center rounded font-mono text-sm text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      }`}
    >
      {children}
    </button>
  );
}
