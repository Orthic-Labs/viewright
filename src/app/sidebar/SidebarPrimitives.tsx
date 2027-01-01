// Shared small presentational pieces reused by the sidebar's popovers (the tab overview) and by the collapsed rail / expanded header icon buttons.
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K).
import { usePopoverModel } from "@rightkit/document-workspace";

export const menuItemClass =
  "vr-press vr-focus flex w-full items-center px-3 py-1.5 text-left font-sans text-sm text-paper/85 hover:bg-ink/50 hover:text-paper focus-visible:bg-ink/50 focus-visible:text-paper";

export const compactMenuItemClass =
  "vr-press vr-focus flex w-full items-center px-2.5 py-1 text-left font-sans text-xs text-paper/85 hover:bg-ink/50 hover:text-paper focus-visible:bg-ink/50 focus-visible:text-paper";

/** Classes every shell-menu panel in the sidebar shares (the glass panel; position comes from the shell). */
export const menuPanelClass = "vr-pop no-print vr-glass-panel overflow-hidden rounded-lg";

export function Popover({
  onClose,
  className,
  children,
  role = "menu",
  ariaModal,
  ariaLabel,
}: {
  onClose: () => void;
  className: string;
  children: React.ReactNode;
  role?: "menu" | "dialog";
  ariaModal?: boolean;
  ariaLabel?: string;
}) {
  const { panelRef, backdropRef, closing, onKeyDown, onFocus } = usePopoverModel(onClose);
  return (
    <>
      <div ref={backdropRef} className="rk-clear-caption no-print fixed inset-0 z-30" aria-hidden="true" />
      <div
        ref={panelRef}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        role={role}
        {...(role === "dialog" ? { "aria-modal": ariaModal, "aria-label": ariaLabel } : {})}
        className={`vr-pop vr-pop-menu-tr${closing ? " vr-pop-exit" : ""} no-print vr-glass-panel absolute z-40 overflow-hidden rounded-lg py-1 ${className}`}
      >
        {children}
      </div>
    </>
  );
}
