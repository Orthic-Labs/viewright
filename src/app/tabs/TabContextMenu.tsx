// Context menu for one tab in the title-bar strip: the tab actions (close, pin, open beside) plus the
// path and reveal rows. The shell's ContextMenu owns keyboard, dismissal, focus return and viewport fit.
import { useMemo } from "react";
import { ContextMenu, type MenuItem } from "@rightkit/react-shell/react";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { isMac } from "@rightkit/document-core/platform";
import { useTabContextMenuModel, type TabMenuEntryId } from "@rightkit/document-workspace";
import { compactMenuItemClass, menuPanelClass } from "../sidebar/SidebarPrimitives";

export interface TabContextMenuProps {
  menu: { doc: LoadedDocument; x: number; y: number };
  openLocalPaths: string[];
  /** The tab is pinned to the strip. */
  pinned: boolean;
  /** Pinning another tab would pass the stored limit, so the pin row is disabled. */
  pinLimitReached: boolean;
  /** The sidebar's pinned-file list (a separate, persisted list of files). */
  sidebarPinned: boolean;
  /** Open beside is offered when provided; the strip omits it when there is no second document. */
  onOpenBeside?: (path: string) => void;
  /** Set when this document is one side of a split view. Ends the split and keeps `keepPath` open as the
   *  single page. */
  onCloseSplit?: (keepPath: string) => void;
  onClose: () => void;
  onActivate: (path: string) => void;
  onCloseDoc: (path: string) => void;
  onCloseOthers: (path: string) => void;
  onCloseRight: (path: string) => void;
  onCloseAll: () => void;
  onTogglePin: (path: string) => void;
  onToggleSidebarPin: (path: string) => void;
  titleFor: (doc: LoadedDocument) => string;
}

export function TabContextMenu({
  menu,
  openLocalPaths,
  pinned,
  pinLimitReached,
  sidebarPinned,
  onOpenBeside,
  onCloseSplit,
  onClose,
  onActivate,
  onCloseDoc,
  onCloseOthers,
  onCloseRight,
  onCloseAll,
  onTogglePin,
  onToggleSidebarPin,
  titleFor,
}: TabContextMenuProps) {
  const { doc, x, y } = menu;
  const { isWeb, entries } = useTabContextMenuModel({
    doc,
    openLocalPaths,
    onActivate,
    onCloseDoc,
    onCloseOthers,
    onCloseRight,
    onCloseAll,
    onTogglePin,
    onToggleSidebarPin,
    onOpenBeside,
    onCloseSplit,
    pinned,
    pinLimitReached,
  });
  const items: MenuItem[] = useMemo(() => {
    const labels: Record<TabMenuEntryId, string> = {
      open: "Open",
      close: "Close",
      "close-others": "Close other tabs",
      "close-right": "Close tabs to the right",
      "close-all": "Close all",
      "pin-tab": pinned ? "Unpin tab" : pinLimitReached ? "Pin tab (limit reached)" : "Pin tab",
      "open-beside": "Open beside",
      "close-split": "Show single page",
      "pin-sidebar": sidebarPinned ? "Unpin from sidebar" : "Pin to sidebar",
      "copy-path": isWeb ? "Copy URL" : "Copy Path",
      "copy-relative": "Copy Relative Path",
      "copy-name": "Copy File Name",
      "copy-folder": "Copy Folder Path",
      "copy-breadcrumbs": "Copy Breadcrumbs Path",
      reveal: isMac() ? "Reveal in Finder" : "Reveal in File Explorer",
    };
    return entries.map((entry) => ({ ...entry, label: labels[entry.id] }));
  }, [entries, isWeb, pinned, pinLimitReached, sidebarPinned]);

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
