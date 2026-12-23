// Right-click menu for the document content plane. The app globally suppresses the raw WebView2
// context menu (`blockNativeContextMenu`, installed in main.tsx) so the chrome never shows browser junk; this restores a curated,
// cross-platform Edit menu (Cut / Copy / Paste / Select all, plus Copy contents) on the actual document
// surfaces — markdown preview, source/CodeMirror, DOCX, HTML, PDF text, images. Scoped by the
// `[data-vr-content-plane]` marker so a right-click on the sidebar/toolbar still gets nothing.
import { ContextMenu, type MenuItem } from "@rightkit/react-shell/react";
import {
  documentMenuItems,
  runDocumentMenuItem,
  type DocContextMenu,
  type DocMenuItemId,
} from "@rightkit/document-workspace";
import { compactMenuItemClass } from "./sidebar/SidebarPrimitives";

const LABELS: Record<DocMenuItemId, string> = {
  cut: "Cut",
  copy: "Copy",
  paste: "Paste",
  selectAll: "Select all",
  copyContents: "Copy contents",
};

export function DocumentContextMenu({
  menu,
  onClose,
  onCopyContents,
}: {
  menu: DocContextMenu;
  onClose: () => void;
  onCopyContents: (() => void) | null;
}) {
  const items = documentMenuItems({
    editable: menu.editable,
    hasSelection: menu.hasSelection,
    canCopyContents: !!onCopyContents,
  });

  // The shell menu keeps the document selection (no focus steal, no mousedown default), handles
  // arrows/Home/End/Enter/Space/Escape from the window, closes on scrim press or context-menu
  // gesture, and fits itself to the viewport.
  const menuItems: MenuItem[] = items.map((item) => ({
    id: item.id,
    label: LABELS[item.id],
    disabled: item.disabled,
    separatorBefore: item.separatorBefore,
    run: () => runDocumentMenuItem(menu, item.id, onCopyContents),
  }));

  return (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={menuItems}
      onClose={onClose}
      label="Document actions"
      width={176}
      itemAs="button"
      autoFocus={false}
      showLead={false}
      renderItem={(item) => item.label}
      className="vr-pop no-print min-w-[210px] overflow-x-hidden rounded-[14px] border border-line bg-panel-2 p-1.5 shadow-2xl"
      scrimClassName="no-print"
      slots={{
        item: `${compactMenuItemClass} [&.is-active]:bg-ink/50 [&.is-active]:text-paper [&.is-disabled]:cursor-default [&.is-disabled]:opacity-40 [&.is-disabled]:hover:bg-transparent`,
        separator: "my-1 h-px bg-line",
      }}
    />
  );
}
