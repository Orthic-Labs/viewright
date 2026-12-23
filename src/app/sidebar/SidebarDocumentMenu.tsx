// Right-click / "..." context menu for a single document tab (Open, Close, Close all, Pin, Copy
// Path variants, Reveal in Finder/File Explorer). Rendered from both the collapsed rail and the
// expanded tab list in Sidebar.tsx. The shell's ContextMenu owns keyboard, dismissal (scrim press,
// context-menu gesture), focus return and viewport fit; the host app supplies the rows and the look.
import { useMemo } from "react";
import { ContextMenu, type MenuItem } from "@rightkit/react-shell/react";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { isMac } from "@rightkit/document-core/platform";
import { useSidebarDocumentMenuModel, type SidebarDocumentMenuActionId } from "@rightkit/document-workspace";
import { compactMenuItemClass, menuPanelClass } from "./SidebarPrimitives";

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
  const { x, y, doc } = menu;
  const { entries, isWeb } = useSidebarDocumentMenuModel({
    menu,
    openLocalPaths,
    pinned,
    onActivate,
    onCloseDoc,
    onCloseOthers,
    onCloseRight,
    onCloseAll,
    onTogglePin,
  });
  const items: MenuItem[] = useMemo(() => {
    const labels: Record<SidebarDocumentMenuActionId, string> = {
      open: "Open",
      close: "Close",
      "close-others": "Close other tabs",
      "close-right": "Close tabs to the right",
      "close-all": "Close all",
      pin: pinned ? "Unpin" : "Pin",
      "copy-path": isWeb ? "Copy URL" : "Copy Path",
      "copy-relative": "Copy Relative Path",
      "copy-name": "Copy File Name",
      "copy-folder": "Copy Folder Path",
      "copy-breadcrumbs": "Copy Breadcrumbs Path",
      reveal: isMac() ? "Reveal in Finder" : "Reveal in File Explorer",
    };
    return entries.map((entry) => ({ ...entry, label: labels[entry.id] }));
  }, [entries, pinned, isWeb]);

  return (
    <ContextMenu
      x={x}
      y={y}
      items={items}
      onClose={onClose}
      label={`${titleFor(doc)} tab options`}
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
