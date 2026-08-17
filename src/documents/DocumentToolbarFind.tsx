import { ArrowsLeftRight } from "@phosphor-icons/react/dist/icons/ArrowsLeftRight";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import type { ReactNode } from "react";

export type DocumentSearchMode = "find" | "replace";

function SearchButton({
  mode,
  active,
  onClick,
}: {
  mode: DocumentSearchMode;
  active: boolean;
  onClick?: () => void;
}) {
  if (!onClick) return null;
  const replace = mode === "replace";
  const label = replace ? "Replace" : "Find";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={`${label} (${replace ? "Ctrl+H" : "Ctrl+F"})`}
      className={`vr-press vr-focus flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11px] ${
        active
          ? "border-copper/50 bg-copper/15 text-copper-hi"
          : "border-line text-muted hover:bg-ink/70 hover:text-paper"
      }`}
    >
      {replace ? (
        <ArrowsLeftRight size={14} weight="regular" aria-hidden />
      ) : (
        <MagnifyingGlass size={14} weight="regular" aria-hidden />
      )}
      <span>{label}</span>
    </button>
  );
}

export function DocumentToolbarSearch({
  findBar,
  activeMode,
  onRequestFind,
  onRequestReplace,
}: {
  findBar?: ReactNode;
  activeMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}) {
  if (!onRequestFind && !onRequestReplace && !findBar) return null;

  return (
    <div
      data-vr-toolbar-search=""
      data-vr-search-open={findBar ? "true" : "false"}
      className="no-print vr-chrome vr-document-toolbar-search relative"
    >
      <SearchButton mode="find" active={activeMode === "find"} onClick={onRequestFind} />
      <SearchButton mode="replace" active={activeMode === "replace"} onClick={onRequestReplace} />
      {findBar && (
        <div
          data-vr-toolbar-find=""
          className="absolute right-0 top-full z-40 mt-2 min-w-0 max-w-[min(34rem,44vw)]"
        >
          {findBar}
        </div>
      )}
    </div>
  );
}
