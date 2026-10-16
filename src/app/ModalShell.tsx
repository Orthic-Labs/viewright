import type { ReactNode } from "react";
import { ModalShell as ShellModalShell } from "@rightkit/react-shell/react";

/**
 * Shared modal surface for every confirm/prompt dialog. Thin adapter over the shell's ModalShell
 * (backdrop, Escape and backdrop dismissal, focus trap with opener restore); ViewRight supplies its
 * panel and scrim classes.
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
  return (
    <ShellModalShell
      label={label}
      onClose={onClose}
      width={width}
      align={align}
      autoFocus={autoFocus}
      role={role}
      overlayClassName={`z-[60] bg-black/50 p-4 transition-opacity duration-[80ms] ease-out${align === "top" ? " pt-24" : ""}`}
      className="vr-pop vr-pop-modal max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl"
    >
      {children}
    </ShellModalShell>
  );
}
