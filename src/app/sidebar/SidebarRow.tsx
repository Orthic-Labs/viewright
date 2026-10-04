// A single tab row in the expanded sidebar's document list — icon, title, pin toggle, close button,
// drag-reorder visuals, active marker. Extracted verbatim from Sidebar.tsx as part of the
// 2026-07-02 decomposition plan (V-K) — this is the "SidebarTabsList" row-rendering slice.
//
// Memoized so a tab switch (activePath change re-renders the whole sidebar) only re-renders the two
// rows whose `active` actually flipped — not all N. Requires every prop to be referentially stable:
// the callbacks are useCallback'd in the parent and take the path/doc as an argument (not pre-bound).
import {
  memo,
  useEffect,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { LoadedDocument } from "../../documents/types";
import { FileTypeIcon } from "../../documents/FileTypeIcon";
import { StarIcon } from "./SidebarIcons";
import { SidebarTabFuseCurves } from "./SidebarTabFuseCurves";

export const Row = memo(RowImpl);

export function useTabDirty(
  doc: LoadedDocument,
  dirtyHint: boolean,
  isDirty: (doc: LoadedDocument) => boolean,
  subscribeDirty: (path: string, cb: () => void) => () => void,
) {
  const [observedDirty, setObservedDirty] = useState(() => isDirty(doc));
  useEffect(() => {
    const sync = () => setObservedDirty(isDirty(doc));
    sync();
    return subscribeDirty(doc.path, sync);
  }, [doc, isDirty, subscribeDirty]);
  return dirtyHint || observedDirty;
}

function RowImpl({
  doc,
  title,
  titleNode,
  dirty,
  isDirty,
  subscribeDirty,
  active,
  pinned,
  onActivate,
  onClose,
  onTogglePin,
  onPointerDragStart,
  onConsumeSuppressedClick,
  dragging,
  dropTarget,
  dropPosition,
  onContextMenu,
}: {
  doc: LoadedDocument;
  title: string;
  titleNode?: ReactNode;
  dirty: boolean;
  isDirty: (doc: LoadedDocument) => boolean;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  active: boolean;
  pinned: boolean;
  onActivate: (p: string) => void;
  onClose: (p: string) => void;
  onTogglePin: (p: string) => void;
  onPointerDragStart: (path: string, event: ReactPointerEvent) => void;
  onConsumeSuppressedClick: (path: string, event: MouseEvent) => boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  dropPosition?: "before" | "after";
  onContextMenu: (doc: LoadedDocument, event: MouseEvent) => void;
}) {
  const tabDirty = useTabDirty(doc, dirty, isDirty, subscribeDirty);
  const accessibleTitle = `${title}${tabDirty ? " — Unsaved edits" : ""}`;
  return (
    <div
      data-vr-tab-path={doc.path}
      data-vr-tab-dragging={dragging ? "true" : undefined}
      data-vr-tab-drop-target={dropTarget ? "true" : undefined}
      data-vr-tab-drop-position={dropTarget ? dropPosition : undefined}
      data-vr-row-active={active ? "true" : undefined}
      onContextMenu={(event) => onContextMenu(doc, event)}
      onPointerDown={(event) => onPointerDragStart(doc.path, event)}
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
        if (onConsumeSuppressedClick(doc.path, event)) return;
        onActivate(doc.path);
      }}
      className={`group relative flex h-[34px] items-center gap-1.5 pl-3 pr-2 ml-2 transition-[opacity,transform,box-shadow,background-color,color] ${
        active
          ? "vr-sidebar-tab-fuse z-10 rounded-l-[10px] rounded-r-none bg-[var(--reader-surface)] text-[var(--reader-text)]"
          : "mr-2 rounded-[10px] text-paper/80 hover:bg-panel-2"
      } ${dragging ? "scale-[0.99] opacity-55" : ""} ${dropTarget ? "shadow-[inset_0_2px_0_var(--copper)] bg-copper/10" : ""}`}
    >
      {active && <SidebarTabFuseCurves size={12} />}
      {active && !dragging && !dropTarget && (
        <span
          data-vr-active-marker
          className="absolute left-1.5 top-2 bottom-2 w-0.5 rounded-full bg-copper"
        />
      )}
      {dropTarget && (
        <span
          className={`pointer-events-none absolute left-3 right-3 h-0.5 rounded-full bg-copper ${dropPosition === "after" ? "bottom-0" : "top-0"}`}
        />
      )}
      <button
        type="button"
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            onClose(doc.path);
          }
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left font-sans text-sm"
        title={doc.path}
        aria-label={accessibleTitle}
      >
        <span className="shrink-0" aria-hidden>
          <FileTypeIcon format={doc.format} path={doc.path} size={21} />
        </span>
        <span className="truncate">{titleNode ?? title}</span>
        {tabDirty && (
          <span
            data-vr-tab-dirty-indicator
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-copper"
          />
        )}
      </button>
      <span
        data-vr-expanded-tab-actions
        // Inactive rows overlay their pin/close on hover instead of reserving the width, so the name
        // can use the whole row; the active row keeps them in flow (always visible).
        className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
          active
            ? "opacity-100"
            : "pointer-events-none absolute inset-y-0 right-2 rounded-r-[10px] bg-panel-2 pl-1 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        }`}
      >
        {doc.format !== "web" && (
          <button
            type="button"
            onClick={() => onTogglePin(doc.path)}
            data-vr-tab-action
            title={pinned ? "Unpin" : "Pin"}
            aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
            className={`vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded ${
              pinned ? "text-paper" : "text-muted-2 hover:bg-ink/40"
            }`}
          >
            <StarIcon filled={pinned} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onClose(doc.path)}
          data-vr-tab-action
          title="Close"
          aria-label={`Close ${title}`}
          className="vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-sans text-base text-muted-2 hover:bg-ink/40 hover:text-paper"
        >
          &#x2715;
        </button>
      </span>
    </div>
  );
}
