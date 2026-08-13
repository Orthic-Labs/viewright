import { openDevtools } from "../../state/tauriBridge";
import type { HtmlInspectTarget } from "./sourceMap";
import { floatingPanelStyle } from "../../app/floatingViewport";

/**
 * The Safe-mode context menu overlay: Copy / Open link in new tab / Copy link / Copy image address /
 * View source / Open DevTools. This is the interaction surface for jumping from rendered content back
 * into the editable source drawer. Extracted verbatim from HtmlDocument — no behavior change.
 *
 * (Interactive mode uses WebView2's native context menu instead — a grafted "View source" item; see
 * context_menu.rs and docs/HTML_SECURITY_INVARIANTS.md. This component is the Safe-mode equivalent.)
 */
export function HtmlDocumentEdit({
  inspectMenu,
  onClose,
  onCopyValue,
  onOpenLinkNewTab,
  onViewSource,
  onEditVisual,
}: {
  inspectMenu: { target: HtmlInspectTarget; x: number; y: number };
  onClose: () => void;
  onCopyValue: (value: string) => void;
  onOpenLinkNewTab: (href: string) => void;
  onViewSource: () => void;
  onEditVisual?: () => void;
}) {
  const position = floatingPanelStyle({
    x: inspectMenu.x,
    y: inspectMenu.y,
    width: 176,
    estimatedHeight: 260,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });
  return (
    <>
      <button
        type="button"
        aria-label="Close HTML context menu"
        className="no-print fixed inset-0 z-[79] cursor-default bg-transparent"
        onClick={onClose}
      />
      <div
        role="menu"
        aria-label="HTML actions"
        className="no-print fixed z-[80] overflow-x-hidden overflow-y-auto rounded-md border border-line bg-panel p-0.5 text-xs shadow-2xl"
        style={position}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
          onClick={() => onCopyValue(inspectMenu.target.selectedText || inspectMenu.target.text)}
        >
          Copy
        </button>
        {onEditVisual && (
          <button
            type="button"
            className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
            onClick={onEditVisual}
          >
            Edit visually
          </button>
        )}
        {inspectMenu.target.href && (
          <>
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => {
                const href = inspectMenu.target.href;
                if (href) onOpenLinkNewTab(href);
              }}
            >
              Open link in new tab
            </button>
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => onCopyValue(inspectMenu.target.href ?? "")}
            >
              Copy link address
            </button>
          </>
        )}
        {inspectMenu.target.src && (
          <button
            type="button"
            className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
            onClick={() => onCopyValue(inspectMenu.target.src ?? "")}
          >
            Copy image address
          </button>
        )}
        {/* Safe-mode menu (scriptless render). "View source" = jump to this element in ViewRight's
            editable, save-to-file source drawer. "Open DevTools" opens the Chromium inspector.
            (Interactive mode uses WebView2's native menu instead — native Inspect + a grafted
            "View source" item; see context_menu.rs.) */}
        <button
          type="button"
          className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
          onClick={onViewSource}
        >
          View source
        </button>
        <button
          type="button"
          className="vr-press vr-focus block w-full rounded px-2.5 py-1 text-left text-muted hover:bg-panel-2 hover:text-paper"
          onClick={() => {
            onClose();
            void openDevtools();
          }}
        >
          Open DevTools
        </button>
      </div>
    </>
  );
}
