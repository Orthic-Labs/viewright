import { useEffect, useState } from "react";
import type { LoadedDocument } from "../documents/types";
import type { FileEntry } from "../state/library";
import { FileTypeIcon } from "../documents/FileTypeIcon";
import { AppearanceMenu } from "../settings/AppearanceMenu";

interface Props {
  openDocs: LoadedDocument[];
  activePath: string | null;
  pinnedPaths: Set<string>;
  recents: FileEntry[];
  onActivate: (path: string) => void;
  onOpenRecent: (entry: FileEntry) => void;
  onClose: (path: string) => void;
  onTogglePin: (path: string) => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onNew: () => void;
  onOpenSettings: () => void;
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
// Standard "toggle sidebar" glyph (a panel with a divided rail) — used for both open and collapse.
function PanelIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

export function Sidebar(props: Props) {
  const { openDocs, activePath, pinnedPaths, recents, titleFor } = props;
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  // Manual open/close only — no hover auto-expand. Persisted across sessions (key kept for back-compat).
  const [open, setOpen] = useState(() => localStorage.getItem("rr.sidebar.pinned") !== "0");

  useEffect(() => {
    localStorage.setItem("rr.sidebar.pinned", open ? "1" : "0");
  }, [open]);

  const sorted = [...openDocs].sort((a, b) => Number(pinnedPaths.has(b.path)) - Number(pinnedPaths.has(a.path)));

  if (!open) {
    return (
      <aside className="no-print relative flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-3">
        {/* Action icons at the TOP — the same set that sits in a row once expanded, just stacked here. */}
        <RailBtn title="Open sidebar" onClick={() => setOpen(true)}>
          <PanelIcon />
        </RailBtn>
        <RailBtn title="New / Open" bordered onClick={() => setPlusOpen((o) => !o)}>
          +
        </RailBtn>
        <RailBtn title="Recent files" onClick={() => setRecentsOpen((o) => !o)}>
          <ClockIcon />
        </RailBtn>

        {plusOpen && (
          <Popover onClose={() => setPlusOpen(false)} className="left-12 top-2 w-44">
            <PopItem onClick={pop(props.onNew, () => setPlusOpen(false))}>New text</PopItem>
            <PopItem onClick={pop(props.onOpenDialog, () => setPlusOpen(false))}>Open file…</PopItem>
            <PopItem onClick={pop(props.onOpenUrl, () => setPlusOpen(false))}>Open URL…</PopItem>
          </Popover>
        )}
        {recentsOpen && (
          <Popover onClose={() => setRecentsOpen(false)} className="left-12 top-2 w-56">
            <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Recent</div>
            {recents.length === 0 ? (
              <div className="px-3 py-1 font-mono text-xs text-muted-2">Nothing yet.</div>
            ) : (
              recents.slice(0, 12).map((r) => (
                <PopItem key={r.path} title={r.displayName} onClick={pop(() => props.onOpenRecent(r), () => setRecentsOpen(false))}>
                  <span className="mr-2 shrink-0">
                    <FileTypeIcon format={r.format} size={18} />
                  </span>
                  <span className="truncate">{r.displayName}</span>
                </PopItem>
              ))
            )}
          </Popover>
        )}

        {/* Open documents (tabs) BELOW the action group, with the active one marked by the copper bar. */}
        <div className="mt-1 flex min-h-0 flex-1 flex-col items-center gap-1 self-stretch overflow-y-auto overflow-x-hidden">
          {sorted.map((d) => {
            const active = d.path === activePath;
            return (
              <button
                key={d.path}
                onClick={() => props.onActivate(d.path)}
                title={titleFor(d)}
                aria-label={titleFor(d)}
                className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded ${
                  active ? "bg-ink/60 text-copper-hi" : "text-muted hover:bg-ink/40 hover:text-paper"
                }`}
              >
                {active && <span className="absolute left-0 top-1.5 h-5 w-[3px] rounded-r bg-copper" />}
                <FileTypeIcon format={d.format} size={18} />
              </button>
            );
          })}
        </div>

        <div className="mt-auto">
          <RailBtn title="Settings" onClick={props.onOpenSettings}>
            &#x2699;
          </RailBtn>
        </div>
      </aside>
    );
  }

  return (
    <aside className="no-print flex w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div className="relative flex items-center justify-between px-4 py-3">
        <span className="font-mono text-sm tracking-wide text-paper">
          View<span className="text-accent2">.</span>Right
        </span>
        <div className="flex items-center gap-1">
          <HeaderBtn title="New / Open" bordered onClick={() => setPlusOpen((o) => !o)}>
            +
          </HeaderBtn>
          <HeaderBtn title="Recent files" onClick={() => setRecentsOpen((o) => !o)}>
            <ClockIcon />
          </HeaderBtn>
          <HeaderBtn title="Collapse sidebar" onClick={() => setOpen(false)}>
            <PanelIcon />
          </HeaderBtn>
        </div>

        {plusOpen && (
          <Popover onClose={() => setPlusOpen(false)} className="right-2 top-12 w-44">
            <PopItem onClick={pop(props.onNew, () => setPlusOpen(false))}>New text</PopItem>
            <PopItem onClick={pop(props.onOpenDialog, () => setPlusOpen(false))}>Open file…</PopItem>
            <PopItem onClick={pop(props.onOpenUrl, () => setPlusOpen(false))}>Open URL…</PopItem>
          </Popover>
        )}
        {recentsOpen && (
          <Popover onClose={() => setRecentsOpen(false)} className="right-2 top-12 w-56">
            <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Recent</div>
            {recents.length === 0 ? (
              <div className="px-3 py-1 font-mono text-xs text-muted-2">Nothing yet.</div>
            ) : (
              recents.slice(0, 12).map((r) => (
                <PopItem key={r.path} title={r.displayName} onClick={pop(() => props.onOpenRecent(r), () => setRecentsOpen(false))}>
                  <span className="mr-2 shrink-0">
                    <FileTypeIcon format={r.format} size={18} />
                  </span>
                  <span className="truncate">{r.displayName}</span>
                </PopItem>
              ))
            )}
          </Popover>
        )}
      </div>

      <div className="mt-1 min-h-0 flex-1 overflow-auto">
        <div className="px-4 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Open</div>
        {sorted.length === 0 ? (
          <div className="px-4 py-1 font-mono text-xs text-muted-2">No documents open.</div>
        ) : (
          sorted.map((d) => (
            <Row
              key={d.path}
              doc={d}
              title={titleFor(d)}
              active={d.path === activePath}
              pinned={pinnedPaths.has(d.path)}
              onActivate={props.onActivate}
              onClose={props.onClose}
              onTogglePin={props.onTogglePin}
            />
          ))
        )}
      </div>

      {/* Footer — Settings (left, text) + appearance (right, icon) */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <button
          onClick={props.onOpenSettings}
          className="flex items-center gap-1.5 rounded px-2 py-1 font-mono text-xs text-muted hover:text-copper-hi"
        >
          <span className="text-sm">&#x2699;</span> Settings
        </button>
        <button
          onClick={() => setAppearanceOpen((o) => !o)}
          title="Appearance"
          aria-label="Appearance"
          className="flex h-7 w-7 items-center justify-center rounded text-sm text-muted hover:bg-ink/40 hover:text-copper-hi"
        >
          &#x25D0;
        </button>
        {appearanceOpen && <AppearanceMenu onClose={() => setAppearanceOpen(false)} onMore={props.onOpenSettings} />}
      </div>
    </aside>
  );
}

const pop = (fn: () => void, close: () => void) => () => {
  fn();
  close();
};

function Row({
  doc,
  title,
  active,
  pinned,
  onActivate,
  onClose,
  onTogglePin,
}: {
  doc: LoadedDocument;
  title: string;
  active: boolean;
  pinned: boolean;
  onActivate: (p: string) => void;
  onClose: (p: string) => void;
  onTogglePin: (p: string) => void;
}) {
  return (
    <div
      className={`group relative flex items-center gap-2 py-1.5 pl-4 pr-2 ${
        active ? "bg-ink/50 text-copper-hi" : "text-paper/80 hover:bg-ink/30"
      }`}
    >
      {active && <span className="absolute left-0 top-0 h-full w-[3px] bg-copper" />}
      <button onClick={() => onActivate(doc.path)} className="flex min-w-0 flex-1 items-center gap-2 text-left font-sans text-sm" title={doc.path}>
        <span className="shrink-0">
          <FileTypeIcon format={doc.format} size={18} />
        </span>
        <span className="truncate">{title}</span>
      </button>
      {doc.format !== "web" && (
        <button
          onClick={() => onTogglePin(doc.path)}
          title={pinned ? "Unpin" : "Pin"}
          aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
          className={`font-mono text-xs ${pinned ? "text-copper" : "text-muted-2 opacity-60 group-hover:opacity-100"}`}
        >
          {pinned ? "★" : "☆"}
        </button>
      )}
      <button
        onClick={() => onClose(doc.path)}
        title="Close"
        aria-label={`Close ${title}`}
        className="font-mono text-xs text-muted-2 opacity-60 hover:text-paper group-hover:opacity-100"
      >
        &#x2715;
      </button>
    </div>
  );
}

function Popover({ onClose, className, children }: { onClose: () => void; className: string; children: React.ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className={`absolute z-40 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl ${className}`}>{children}</div>
    </>
  );
}

function PopItem({ onClick, title, children }: { onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="flex w-full items-center px-3 py-1.5 text-left font-sans text-sm text-paper/85 hover:bg-ink/40 hover:text-copper-hi"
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
      className={`flex h-6 min-w-6 items-center justify-center rounded px-1 font-mono text-xs text-muted hover:text-copper-hi ${
        bordered ? "border border-line hover:border-copper" : "hover:bg-ink/40"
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
      className={`flex h-7 w-7 items-center justify-center rounded font-mono text-sm text-muted hover:text-copper-hi ${
        bordered ? "border border-line hover:border-copper" : "hover:bg-ink/40"
      }`}
    >
      {children}
    </button>
  );
}
