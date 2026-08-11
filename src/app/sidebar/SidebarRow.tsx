// A single tab row in the expanded sidebar's document list — icon, title, pin toggle, close button,
// drag-reorder visuals, active marker. Extracted verbatim from Sidebar.tsx as part of the
// 2026-07-02 decomposition plan (V-K) — this is the "SidebarTabsList" row-rendering slice.
//
// Memoized so a tab switch (activePath change re-renders the whole sidebar) only re-renders the two
// rows whose `active` actually flipped — not all N. Requires every prop to be referentially stable:
// the callbacks are useCallback'd in the parent and take the path/doc as an argument (not pre-bound).
import { memo, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { LoadedDocument } from "../../documents/types";
import { FileTypeIcon } from "../../documents/FileTypeIcon";
import { StarIcon } from "./SidebarIcons";

export const Row = memo(RowImpl);

function RowImpl({
  doc,
  title,
  titleNode,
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
  const htmlSurfaceActive = active && doc.format === "html";
  return (
    <div
      data-vr-tab-path={doc.path}
      data-vr-tab-dragging={dragging ? "true" : undefined}
      data-vr-tab-drop-target={dropTarget ? "true" : undefined}
      data-vr-tab-drop-position={dropTarget ? dropPosition : undefined}
      data-vr-row-active={active ? "true" : undefined}
      onContextMenu={(event) => onContextMenu(doc, event)}
      onPointerDown={(event) => onPointerDragStart(doc.path, event)}
      style={htmlSurfaceActive ? { backgroundColor: "var(--active-html-surface, var(--reader-surface))", color: "var(--active-html-text, var(--reader-text))" } : undefined}
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-vr-tab-action]")) return;
        if (onConsumeSuppressedClick(doc.path, event)) return;
        onActivate(doc.path);
      }}
      className={`group relative flex items-center gap-1.5 py-1.5 pl-3 pr-2 ml-2 transition-[opacity,transform,box-shadow,background-color,color] ${
        active
          ? "vr-sidebar-tab-fuse z-10 rounded-l-xl rounded-r-none bg-[var(--reader-surface)] text-[var(--reader-text)]"
          : "mr-2 rounded-xl text-paper/80 hover:bg-panel-2"
      } ${dragging ? "scale-[0.99] opacity-55" : ""} ${dropTarget ? "shadow-[inset_0_2px_0_var(--copper)] bg-copper/10" : ""}`}
    >
      {active && !dragging && !dropTarget && <span data-vr-active-marker className="absolute left-1.5 top-2 bottom-2 w-0.5 rounded-full bg-copper" />}
      {dropTarget && (
        <span className={`pointer-events-none absolute left-3 right-3 h-0.5 rounded-full bg-copper ${dropPosition === "after" ? "bottom-0" : "top-0"}`} />
      )}
      <button type="button"
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            onClose(doc.path);
          }
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left font-sans text-sm"
        title={doc.path}
      >
        <span className="shrink-0">
          <FileTypeIcon format={doc.format} path={doc.path} size={18} />
        </span>
        <span className="truncate">{titleNode ?? title}</span>
      </button>
      <span className="flex shrink-0 items-center gap-0.5">
        {doc.format !== "web" && (
          <button type="button"
            onClick={() => onTogglePin(doc.path)}
            data-vr-tab-action
            title={pinned ? "Unpin" : "Pin"}
            aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
            className={`vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded ${
              htmlSurfaceActive ? "text-current opacity-80 hover:opacity-100" : pinned ? "text-paper" : "text-muted-2 opacity-80 hover:bg-ink/40 group-hover:opacity-100"
            }`}
          >
            <StarIcon filled={pinned} />
          </button>
        )}
        <button type="button"
          onClick={() => onClose(doc.path)}
          data-vr-tab-action
          title="Close"
          aria-label={`Close ${title}`}
          className={`vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-sans text-base opacity-80 group-hover:opacity-100 ${htmlSurfaceActive ? "text-current hover:opacity-100" : "text-muted-2 hover:bg-ink/40 hover:text-paper"}`}
        >
          &#x2715;
        </button>
      </span>
    </div>
  );
}
