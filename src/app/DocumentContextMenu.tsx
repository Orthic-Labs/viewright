// Right-click menu for the document content plane. The app globally suppresses the raw WebView2
// context menu (state/contextMenu.ts) so the chrome never shows browser junk; this restores a curated,
// cross-platform Edit menu (Cut / Copy / Paste / Select all, plus Copy contents) on the actual document
// surfaces — markdown preview, source/CodeMirror, DOCX, HTML, PDF text, images. Scoped by the
// `[data-vr-content-plane]` marker so a right-click on the sidebar/toolbar still gets nothing.
import { useCallback, useEffect, useRef, useState } from "react";
import { MenuSeparator, compactMenuItemClass } from "./sidebar/SidebarPrimitives";
import { floatingPanelStyle, useDismiss } from "@rightkit/platform-ui/headless";

const EDITABLE_SELECTOR =
  '.cm-content, .ProseMirror, [contenteditable="true"], textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="button"])';

export interface DocContextMenu {
  x: number;
  y: number;
  editable: boolean;
  hasSelection: boolean;
  editableEl: HTMLElement | null;
  contentRoot: HTMLElement | null;
}

export type DocMenuItemId = "cut" | "copy" | "paste" | "selectAll" | "copyContents";

export interface DocMenuItem {
  id: DocMenuItemId;
  label: string;
  disabled: boolean;
  separatorBefore?: boolean;
}

// Pure item composition, kept separate so the menu shape is unit-testable without a DOM or clipboard.
// Cut/Paste appear only on editable surfaces; Copy/Cut are disabled without a selection; Copy contents
// appears only when the caller can supply the whole-document text (text-like formats).
export function documentMenuItems(opts: {
  editable: boolean;
  hasSelection: boolean;
  canCopyContents: boolean;
}): DocMenuItem[] {
  const items: DocMenuItem[] = [];
  if (opts.editable) items.push({ id: "cut", label: "Cut", disabled: !opts.hasSelection });
  items.push({ id: "copy", label: "Copy", disabled: !opts.hasSelection });
  if (opts.editable) items.push({ id: "paste", label: "Paste", disabled: false });
  items.push({ id: "selectAll", label: "Select all", disabled: false, separatorBefore: true });
  if (opts.canCopyContents)
    items.push({ id: "copyContents", label: "Copy contents", disabled: false });
  return items;
}

// Non-HTML document surfaces use ViewRight's curated menu on plain or Shift+right-click. HTML iframe
// events never reach this parent listener; those frames retain their own exact-node inspect menus.
export function useDocumentContextMenu() {
  const [menu, setMenu] = useState<DocContextMenu | null>(null);
  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== "function") return;
      const contentRoot = target.closest<HTMLElement>("[data-vr-content-plane]");
      if (!contentRoot) return; // chrome right-click → no document menu
      // Never shadow an HTML preview iframe. Right-clicks INSIDE the iframe are a separate document
      // and never reach this listener; this only guards the edge case where the iframe element itself
      // is the target. The HTML previews own their own menus — WebView2's native menu + the Rust-grafted
      // "View source"/Inspect on the interactive (about:srcdoc) frame, and HtmlViewer's inspect menu on
      // the safe (allow-same-origin) frame — and must stay authoritative there.
      if (target.closest("iframe")) return;
      e.preventDefault();
      const editableEl = target.closest<HTMLElement>(EDITABLE_SELECTOR);
      const editable = !!editableEl && !editableEl.closest('[contenteditable="false"]');
      const sel = typeof window.getSelection === "function" ? window.getSelection() : null;
      const hasSelection = !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
      setMenu({
        x: e.clientX,
        y: e.clientY,
        editable,
        hasSelection,
        editableEl: editableEl ?? null,
        contentRoot,
      });
    };
    document.addEventListener("contextmenu", onCtx, { capture: true });
    return () => document.removeEventListener("contextmenu", onCtx, { capture: true });
  }, []);
  return { menu, close: useCallback(() => setMenu(null), []) };
}

export function DocumentContextMenu({
  menu,
  onClose,
  onCopyContents,
}: {
  menu: DocContextMenu;
  onClose: () => void;
  onCopyContents: (() => void) | null;
}) {
  const scrimRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Escape closes from anywhere (window capture, no preventDefault, no stopPropagation). A mousedown
  // or a context-menu gesture on the scrim closes at once; there is no exit animation here.
  useDismiss(() => onClose(), {
    outside: "mousedown",
    container: panelRef,
    backdrop: scrimRef,
    outsideContextMenu: true,
    preventDefault: false,
    stopPropagation: false,
    imeGuard: false,
  });

  const items = documentMenuItems({
    editable: menu.editable,
    hasSelection: menu.hasSelection,
    canCopyContents: !!onCopyContents,
  });

  const run = (id: DocMenuItemId) => {
    switch (id) {
      case "cut":
        document.execCommand("cut");
        break;
      case "copy":
        document.execCommand("copy");
        break;
      case "paste":
        void (async () => {
          try {
            const text = await navigator.clipboard.readText();
            menu.editableEl?.focus();
            document.execCommand("insertText", false, text);
          } catch {
            /* clipboard unavailable / denied — nothing to paste */
          }
        })();
        break;
      case "selectAll":
        if (menu.editableEl) {
          menu.editableEl.focus();
          document.execCommand("selectAll");
        } else if (menu.contentRoot) {
          const sel = window.getSelection();
          sel?.removeAllRanges();
          const range = document.createRange();
          range.selectNodeContents(menu.contentRoot);
          sel?.addRange(range);
        }
        break;
      case "copyContents":
        onCopyContents?.();
        break;
    }
    onClose();
  };

  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const position = floatingPanelStyle({
    x: menu.x,
    y: menu.y,
    width: 176,
    estimatedHeight: 260,
    viewportWidth: vw,
    viewportHeight: vh,
  });

  return (
    <>
      <div ref={scrimRef} className="no-print fixed inset-0 z-[60]" />
      {/* preventDefault on mousedown keeps the document selection alive while clicking an item —
          otherwise the mousedown collapses it and Copy/Cut would grab nothing. onClick still fires. */}
      <div
        ref={panelRef}
        role="menu"
        aria-label="Document actions"
        onMouseDown={(e) => e.preventDefault()}
        className="vr-pop no-print fixed z-[61] overflow-x-hidden overflow-y-auto rounded-lg border border-line bg-panel-2 py-0.5 shadow-2xl"
        style={position}
      >
        {items.map((item) => (
          <div key={item.id}>
            {item.separatorBefore && <MenuSeparator />}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => run(item.id)}
              className={`${compactMenuItemClass}${item.disabled ? " cursor-default opacity-40 hover:bg-transparent" : ""}`}
            >
              {item.label}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
