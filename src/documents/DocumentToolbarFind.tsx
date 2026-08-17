import type { ReactNode } from "react";

export type DocumentSearchMode = "find" | "replace";

export function DocumentToolbarSearch({
  findBar,
}: {
  findBar?: ReactNode;
  activeMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}) {
  if (!findBar) return null;

  return (
    <div
      data-vr-toolbar-find=""
      className="no-print vr-chrome absolute right-3 top-full z-50 mt-2 min-w-0 max-w-[calc(100%-1.5rem)]"
    >
      {findBar}
    </div>
  );
}
