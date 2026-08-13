import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useFocusTrap } from "./useFocusTrap";

/**
 * Shared modal surface for every confirm/prompt dialog. A fixed overlay that closes on backdrop click
 * and Escape, wrapping an accessible dialog panel: `role="dialog"`, `aria-modal`, an `aria-label`, a
 * Tab focus trap that restores focus to the opener on close (useFocusTrap), and a width that never
 * exceeds the viewport (`max-w-[calc(100vw-2rem)]`). Centralised so dialogs are consistently
 * screen-reader-usable and keyboard-trappable instead of each rolling its own bare overlay.
 */
export function ModalShell({
  label,
  onClose,
  width = 440,
  align = "center",
  autoFocus = true,
  role = "dialog",
  children,
}: {
  label: string;
  onClose: () => void;
  width?: number;
  align?: "center" | "top";
  /** Pass false when the dialog sets its own smarter initial focus. */
  autoFocus?: boolean;
  role?: "dialog" | "alertdialog";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  useFocusTrap(ref, true, { autoFocus });

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 80);
  }, [closing, onClose]);

  useEffect(
    () => () => {
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close]);

  return (
    <div
      className={`fixed inset-0 z-[60] flex justify-center p-4 transition-opacity duration-[80ms] ease-out ${closing ? "opacity-0" : "opacity-100"} bg-black/50 ${align === "top" ? "items-start pt-24" : "items-center"}`}
      onClick={close}
    >
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: role is constrained to dialog/alertdialog, both of which support aria-modal. */}
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        style={{ width }}
        className={`vr-pop vr-pop-modal${closing ? " vr-pop-exit" : ""} max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl`}
      >
        {children}
      </div>
    </div>
  );
}
