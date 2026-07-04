// Right-click / "..." context menu for a single document tab (Open, Close, Close all, Pin, Copy
// Path variants, Reveal in File Explorer). Rendered from both the collapsed rail and the expanded
// tab list in Sidebar.tsx.
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K).
import { useCallback, useEffect, useRef, useState } from "react";
import type { LoadedDocument } from "../../documents/types";
import { revealInFileExplorer } from "../../state/tauriBridge";
import { MenuItem, MenuSeparator } from "./SidebarPrimitives";
import { breadcrumbPath, copyText, isLocalFileDoc, pathBase, pathFolder, relativePath } from "./SidebarPathUtils";

export function DocumentMenu({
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
