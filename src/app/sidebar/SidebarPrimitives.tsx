// Shared small presentational pieces reused by the sidebar's popovers and menus (New/Open, Recents,
// document context menu) and by the collapsed rail / expanded header icon buttons.
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K).
import { useEffect, useRef, useState } from "react";

export const pop = (fn: () => void, close: () => void) => () => {
  fn();
  close();
};

export const menuItemClass =
  "vr-press vr-focus flex w-full items-center px-3 py-1.5 text-left font-sans text-sm text-paper/85 hover:bg-ink/50 hover:text-paper focus-visible:bg-ink/50 focus-visible:text-paper";

export const compactMenuItemClass =
  "vr-press vr-focus flex w-full items-center px-2.5 py-1 text-left font-sans text-xs text-paper/85 hover:bg-ink/50 hover:text-paper focus-visible:bg-ink/50 focus-visible:text-paper";

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" />;
}

export function MenuItem({
  onClick,
  children,
  compact = false,
}: {
  onClick: () => void;
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={compact ? compactMenuItemClass : menuItemClass}
    >
      {children}
    </button>
  );
}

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
  const [closing, setClosing] = useState(false);
  const t = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<() => void>(() => {});
  const close = () => {
    if (closing) return;
    setClosing(true);
    t.current = window.setTimeout(onClose, 80);
  };
  closeRef.current = close;
  // Keyboard: focus the first item on open, Escape closes, arrows move between items, and focus
  // returns to whatever opened the menu.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const items = () => [
      ...(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ??
        []),
    ];
    items()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      if (at < 0 && !panelRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      list[(at + step + list.length) % list.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (t.current != null) window.clearTimeout(t.current);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);
  return (
    <>
      <div className="no-print fixed inset-0 z-30" aria-hidden="true" onClick={close} />
      <div
        ref={panelRef}
        role={role}
        {...(role === "dialog" ? { "aria-modal": ariaModal, "aria-label": ariaLabel } : {})}
        className={`vr-pop vr-pop-menu-tr${closing ? " vr-pop-exit" : ""} no-print vr-glass-panel absolute z-40 overflow-hidden rounded-lg py-1 ${className}`}
      >
        {children}
      </div>
    </>
  );
}

export function PopItem({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button type="button" role="menuitem" onClick={onClick} title={title} className={menuItemClass}>
      {children}
    </button>
  );
}

export function HeaderBtn({
  title,
  bordered,
  onClick,
  children,
}: {
  title: string;
  bordered?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`vr-press vr-focus flex h-7 min-w-7 items-center justify-center rounded px-1 font-sans text-xs text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      }`}
    >
      {children}
    </button>
  );
}

export function RailBtn({
  title,
  bordered,
  onClick,
  children,
  className = "",
  shellControl,
}: {
  title: string;
  bordered?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  shellControl?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      data-vr-tooltip={title}
      data-vr-tooltip-side="right"
      data-vr-shell-control={shellControl}
      className={`vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded font-sans text-sm text-muted hover:text-paper ${
        bordered ? "border border-line hover:border-muted" : "hover:bg-ink/40"
      } ${className}`}
    >
      {children}
    </button>
  );
}
