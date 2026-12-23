// Context menu for one tab in the title-bar strip: the tab actions (close, pin, open beside) plus the
// path and reveal rows shared with the sidebar. The sidebar keeps its own DocumentMenu; this one adds the
// tab-only rows. The shell's ContextMenu owns keyboard, dismissal, focus return and viewport fit.
import { useMemo } from "react";
import { ContextMenu, type MenuItem } from "@rightkit/react-shell/react";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { isMac } from "@rightkit/document-core/platform";
import { useTabContextMenuModel } from "@rightkit/document-workspace";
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
  const { local, isWeb, docPath, pathText, actions } = useTabContextMenuModel({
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
  });
  const items: MenuItem[] = useMemo(
    () => [
      { id: "open", label: "Open", run: actions.open },
      { id: "close", label: "Close", run: actions.close },
      { id: "close-others", label: "Close other tabs", run: actions.closeOthers },
      { id: "close-right", label: "Close tabs to the right", run: actions.closeRight },
      { id: "close-all", label: "Close all", run: actions.closeAll },
      {
        id: "pin-tab",
        label: pinned
          ? "Unpin tab"
          : pinLimitReached
            ? "Pin tab (limit reached)"
            : "Pin tab",
        separatorBefore: true,
        disabled: !pinned && pinLimitReached,
        run: actions.togglePin,
      },
      ...(onOpenBeside
        ? [
            {
              id: "open-beside",
              label: "Open beside",
              run: actions.openBeside,
            },
          ]
        : []),
      ...(onCloseSplit
        ? [
            {
              id: "close-split",
              label: "Show single page",
              run: actions.closeSplit,
            },
          ]
        : []),
      ...(local
        ? [
            {
              id: "pin-sidebar",
              label: sidebarPinned ? "Unpin from sidebar" : "Pin to sidebar",
              separatorBefore: true,
              run: actions.toggleSidebarPin,
            },
          ]
        : []),
      {
        id: "copy-path",
        label: isWeb ? "Copy URL" : "Copy Path",
        separatorBefore: true,
        run: actions.copyPath,
      },
      ...(local
        ? [
            {
              id: "copy-relative",
              label: "Copy Relative Path",
              run: actions.copyRelativePath,
            },
            { id: "copy-name", label: "Copy File Name", run: actions.copyFileName },
            { id: "copy-folder", label: "Copy Folder Path", run: actions.copyFolderPath },
            {
              id: "copy-breadcrumbs",
              label: "Copy Breadcrumbs Path",
              run: actions.copyBreadcrumbsPath,
            },
            {
              id: "reveal",
              label: isMac() ? "Reveal in Finder" : "Reveal in File Explorer",
              separatorBefore: true,
              run: actions.reveal,
            },
          ]
        : []),
    ],
    [
      local,
      isWeb,
      pinned,
      pinLimitReached,
      sidebarPinned,
      !!onOpenBeside,
      !!onCloseSplit,
      pathText,
      docPath,
      openLocalPaths,
      actions,
    ],
  );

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
