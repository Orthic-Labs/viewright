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
}: {
  onClose: () => void;
  className: string;
  children: React.ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const t = useRef<number | null>(null);
  const close = () => {
    if (closing) return;
    setClosing(true);
    t.current = window.setTimeout(onClose, 80);
  };
  useEffect(
    () => () => {
      if (t.current != null) window.clearTimeout(t.current);
    },
    [],
  );
  return (
    <>
      <div className="no-print fixed inset-0 z-30" onClick={close} />
      <div
        role="menu"
        className={`vr-pop vr-pop-menu-tr${closing ? " vr-pop-exit" : ""} no-print absolute z-40 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-2xl ${className}`}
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
