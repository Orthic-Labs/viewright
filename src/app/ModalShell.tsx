import { useEffect, useRef, type ReactNode } from "react";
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
  useFocusTrap(ref, true, { autoFocus });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div
      className={`fixed inset-0 z-[60] flex justify-center bg-black/50 p-4 ${align === "top" ? "items-start pt-24" : "items-center"}`}
      onClick={onClose}
    >
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        style={{ width }}
        className="vr-pop max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl"
      >
        {children}
      </div>
    </div>
  );
}
