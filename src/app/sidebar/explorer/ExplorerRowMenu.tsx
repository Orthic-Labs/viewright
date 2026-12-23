// Right-click / "…" context menu for explorer tree rows (locations, listing entries, pinned rows)
// and recent rows: Open, Reveal in Finder/File Explorer, Pin/Unpin, Copy Path.
// Same chrome as the document tab menu (SidebarDocumentMenu): the shell's ContextMenu with the
// glass panel and compact rows.
import { useMemo } from "react";
import { ContextMenu, type MenuItem } from "@rightkit/react-shell/react";
import { isMac } from "@rightkit/document-core/platform";
import {
  useExplorerRowMenuModel,
  type ExplorerRowMenuActionId,
  type ExplorerRowMenuState,
} from "@rightkit/document-workspace";
import { compactMenuItemClass, menuPanelClass } from "../SidebarPrimitives";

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
  const { pinned } = menu;
  const { entries } = useExplorerRowMenuModel({
    menu,
    onTogglePin,
    onTogglePinDir,
    unavailableMessage: "This file is no longer available.",
  });
  const items = useMemo<MenuItem[]>(() => {
    const labels: Record<ExplorerRowMenuActionId, string> = {
      open: "Open",
      search: "Search in this folder",
      reveal: isMac() ? "Reveal in Finder" : "Reveal in File Explorer",
      pin: pinned ? "Unpin" : "Pin",
      "copy-path": "Copy Path",
    };
    return entries.map((entry) => ({ ...entry, label: labels[entry.id] }));
  }, [entries, pinned]);

  return (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={items}
      onClose={onClose}
      label={`${menu.name} options`}
      width={224}
      itemAs="button"
      showLead={false}
      renderItem={(item) => item.label}
      className={`${menuPanelClass} overflow-y-auto py-0.5`}
      scrimClassName="no-print"
      exitMs={80}
      exitClassName="vr-pop-exit"
      slots={{
        item: `${compactMenuItemClass} [&.is-active]:bg-ink/50 [&.is-active]:text-paper`,
        separator: "my-1 h-px bg-line",
      }}
    />
  );
}
