import type { ReactNode } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";

export function DocumentFindButton({
  onRequestFind,
  active = false,
}: {
  onRequestFind?: () => void;
  active?: boolean;
}) {
  if (!onRequestFind) return null;

  return (
    <button
      type="button"
      onClick={onRequestFind}
      aria-label="Find or replace"
      aria-pressed={active}
      title="Find or replace (Ctrl+F)"
      className={`vr-press vr-focus flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11px] ${
        active
          ? "border-copper/50 bg-copper/15 text-copper-hi"
          : "border-line text-muted hover:bg-ink/70 hover:text-paper"
      }`}
    >
      <MagnifyingGlass size={14} weight="regular" aria-hidden />
      <span>Find</span>
    </button>
  );
}

export function DocumentToolbarFindRow({ findBar }: { findBar?: ReactNode }) {
  if (!findBar) return null;

  return (
    <div
      data-vr-toolbar-find=""
      className="no-print vr-chrome flex min-w-0 shrink-0 border-t border-line bg-panel-2 px-3 py-1"
    >
      {findBar}
    </div>
  );
}
