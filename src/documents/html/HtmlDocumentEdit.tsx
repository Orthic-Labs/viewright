import { openDevtools } from "../../state/tauriBridge";
import type { HtmlInspectTarget } from "./sourceMap";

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
}: {
  inspectMenu: { target: HtmlInspectTarget; x: number; y: number };
  onClose: () => void;
  onCopyValue: (value: string) => void;
  onOpenLinkNewTab: (href: string) => void;
  onViewSource: () => void;
}) {
  return (
    <>
      <button type="button" aria-label="Close HTML context menu" className="no-print fixed inset-0 z-[79] cursor-default bg-transparent" onClick={onClose} />
      <div
        className="no-print fixed z-[80] min-w-40 rounded-md border border-line bg-panel p-1 font-mono text-xs shadow-2xl"
        style={{ left: inspectMenu.x, top: inspectMenu.y }}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
          onClick={() => onCopyValue(inspectMenu.target.selectedText || inspectMenu.target.text)}
        >
          Copy
        </button>
        {inspectMenu.target.href && (
          <>
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => {
                const href = inspectMenu.target.href;
                if (href) onOpenLinkNewTab(href);
              }}
            >
              Open link in new tab
            </button>
            <button
              type="button"
              className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
              onClick={() => onCopyValue(inspectMenu.target.href ?? "")}
            >
              Copy link address
            </button>
          </>
        )}
        {inspectMenu.target.src && (
          <button
            type="button"
            className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
            onClick={() => onCopyValue(inspectMenu.target.src ?? "")}
          >
            Copy image address
          </button>
        )}
        {/* Safe-mode menu (scriptless render). "View source" = jump to this element in ViewRight's
            editable, save-to-file source drawer. "Open DevTools" opens the Chromium inspector.
            (Interactive mode uses WebView2's native menu instead — native Inspect + a grafted
            "View source" item; see context_menu.rs.) */}
        <button type="button" className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper" onClick={onViewSource}>
          View source
        </button>
        <button
          type="button"
          className="vr-press vr-focus block w-full rounded px-3 py-1.5 text-left text-muted hover:bg-panel-2 hover:text-paper"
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
