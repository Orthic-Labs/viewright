// Right-click / "…" context menu for explorer tree rows (locations, listing entries, pinned rows)
// and recent rows: Open, Reveal in Finder/File Explorer, Pin/Unpin, Copy Path.
// Same chrome as the document tab menu (SidebarDocumentMenu): floating panel, modal dismiss,
// compact MenuItems.
import { useRef } from "react";
import { explorerReveal } from "../../../state/explorer";
import { isMac } from "../../../platform";
import { MenuItem, MenuSeparator } from "../SidebarPrimitives";
import { copyText } from "../SidebarPathUtils";
import { floatingPanelStyle, useDismiss, useModalDismiss } from "@rightkit/platform-ui/headless";

export interface ExplorerRowMenuState {
  x: number;
  y: number;
  name: string;
  path: string;
  isDir: boolean;
  /** Row kind ("dir" | format id | "other") — drives which items are offered. */
  kind: string;
  pinned: boolean;
  /** Show Pin/Unpin. Hidden for "other" files: their paths carry no broker grant, so the backend
   *  toggle_pin would refuse them anyway. */
  canPin: boolean;
  /** "Open" handler — expand for dirs, open/activate for files. Absent for "other" rows. */
  onOpen?: () => void;
}

export function ExplorerRowMenu({
  menu,
  onClose,
  onTogglePin,
  onTogglePinDir,
}: {
  menu: ExplorerRowMenuState;
  onClose: () => void;
  onTogglePin: (path: string) => void;
  onTogglePinDir: (path: string, label: string) => void;
}) {
  // Escape closes (window capture, stopPropagation only); the exit plays before onClose.
  const { closing, close } = useModalDismiss(onClose, { escape: true, preventDefault: false });
  const scrimRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Outside click on the scrim and a context-menu gesture on the scrim close it.
  useDismiss(() => close(), {
    escape: false,
    outside: "click-target",
    container: panelRef,
    backdrop: scrimRef,
    outsideContextMenu: true,
    imeGuard: false,
  });
  // Items run first and the menu closes after the action's promise settles (a double-click runs twice).
  const run = (fn: () => void | Promise<void>) => () => {
    void Promise.resolve(fn()).finally(close);
  };
  const position = floatingPanelStyle({
    x: menu.x,
    y: menu.y,
    width: 224,
    estimatedHeight: 180,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });

  return (
    <>
      <div ref={scrimRef} className="no-print fixed inset-0 z-50" />
      <div
        ref={panelRef}
        role="menu"
        aria-label={`${menu.name} options`}
        className={`vr-pop vr-pop-menu-tl${closing ? " vr-pop-exit" : ""} no-print vr-glass-panel fixed z-[55] overflow-x-hidden overflow-y-auto rounded-lg py-0.5`}
        style={position}
      >
        {menu.onOpen && (
          <MenuItem compact onClick={run(menu.onOpen)}>
            Open
          </MenuItem>
        )}
        <MenuItem compact onClick={run(() => explorerReveal(menu.path))}>
          {isMac() ? "Reveal in Finder" : "Reveal in File Explorer"}
        </MenuItem>
        {menu.canPin && (
          <MenuItem
            compact
            onClick={run(() =>
              menu.isDir ? onTogglePinDir(menu.path, menu.name) : onTogglePin(menu.path),
            )}
          >
            {menu.pinned ? "Unpin" : "Pin"}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem compact onClick={run(() => copyText(menu.path))}>
          Copy Path
        </MenuItem>
      </div>
    </>
  );
}
