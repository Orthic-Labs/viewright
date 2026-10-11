// Right-click / "..." context menu for a single document tab (Open, Close, Close all, Pin, Copy
// Path variants, Reveal in Finder/File Explorer). Rendered from both the collapsed rail and the
// expanded tab list in Sidebar.tsx.
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K).
import { useRef } from "react";
import type { LoadedDocument } from "../../documents/types";
import { revealInFileExplorer } from "../../state/tauriBridge";
import { isMac } from "../../platform";
import { MenuItem, MenuSeparator } from "./SidebarPrimitives";
import {
  breadcrumbPath,
  copyText,
  isLocalFileDoc,
  pathBase,
  pathFolder,
  relativePath,
} from "./SidebarPathUtils";
import { floatingPanelStyle, useDismiss, useExitTransition } from "@rightkit/platform-ui/headless";

export function DocumentMenu({
  menu,
  openLocalPaths,
  pinned,
  onClose,
  onActivate,
  onCloseDoc,
  onCloseOthers,
  onCloseRight,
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
  /** Rendered only when provided (tab-strip lane): close every other tab. */
  onCloseOthers?: () => void;
  /** Rendered only when provided (tab-strip lane): close tabs to the right of this one. */
  onCloseRight?: () => void;
  onCloseAll: () => void;
  onTogglePin: (path: string) => void;
  titleFor: (doc: LoadedDocument) => string;
}) {
  const { doc, x, y } = menu;
  const local = isLocalFileDoc(doc);
  const pathText = doc.web?.url ?? doc.path;
  // Items run first and the menu closes after the action's promise settles (a double-click runs twice).
  // A rejected action still rejects its own promise (unhandled, as before); a sync throw keeps the menu open.
  const exit = useExitTransition({
    closeAfter: "settled",
    onActionWhileClosing: "run",
    onSyncThrow: "propagate",
    closeOn: "first-settled",
    dismissWhilePending: "exit",
    onClosed: onClose,
  });
  const closing = exit.closing;
  const close = () => void exit.close();
  const run = (fn: () => void | Promise<void>) => () => void exit.close(fn);
  const scrimRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Outside click on the scrim and a context-menu gesture on the scrim close it. Escape is not handled here.
  useDismiss(() => close(), {
    escape: false,
    outside: "click-target",
    container: panelRef,
    backdrop: scrimRef,
    outsideContextMenu: true,
    imeGuard: false,
  });
  const position = floatingPanelStyle({
    x,
    y,
    width: 224,
    estimatedHeight: 320,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });

  return (
    <>
      <div ref={scrimRef} className="no-print fixed inset-0 z-50" />
      <div
        ref={panelRef}
        role="menu"
        aria-label={`${titleFor(doc)} tab options`}
        className={`vr-pop vr-pop-menu-tl${closing ? " vr-pop-exit" : ""} no-print vr-glass-panel fixed z-[55] overflow-x-hidden overflow-y-auto rounded-lg py-0.5`}
        style={position}
      >
        <MenuItem compact onClick={run(() => onActivate(doc.path))}>
          Open
        </MenuItem>
        <MenuItem compact onClick={run(() => onCloseDoc(doc.path))}>
          Close
        </MenuItem>
        {onCloseOthers && (
          <MenuItem compact onClick={run(onCloseOthers)}>
            Close other tabs
          </MenuItem>
        )}
        {onCloseRight && (
          <MenuItem compact onClick={run(onCloseRight)}>
            Close tabs to the right
          </MenuItem>
        )}
        <MenuItem compact onClick={run(onCloseAll)}>
          Close all
        </MenuItem>
        {local && (
          <MenuItem compact onClick={run(() => onTogglePin(doc.path))}>
            {pinned ? "Unpin" : "Pin"}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem compact onClick={run(() => copyText(pathText))}>
          {doc.format === "web" ? "Copy URL" : "Copy Path"}
        </MenuItem>
        {local && (
          <MenuItem compact onClick={run(() => copyText(relativePath(doc.path, openLocalPaths)))}>
            Copy Relative Path
          </MenuItem>
        )}
        {local && (
          <MenuItem compact onClick={run(() => copyText(pathBase(doc.path)))}>
            Copy File Name
          </MenuItem>
        )}
        {local && (
          <MenuItem compact onClick={run(() => copyText(pathFolder(doc.path)))}>
            Copy Folder Path
          </MenuItem>
        )}
        {local && (
          <MenuItem compact onClick={run(() => copyText(breadcrumbPath(doc.path)))}>
            Copy Breadcrumbs Path
          </MenuItem>
        )}
        {local && (
          <>
            <MenuSeparator />
            <MenuItem compact onClick={run(() => revealInFileExplorer(doc.path))}>
              {isMac() ? "Reveal in Finder" : "Reveal in File Explorer"}
            </MenuItem>
          </>
        )}
      </div>
    </>
  );
}
