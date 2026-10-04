// New/Open and Recents popovers. Render identically in the collapsed rail and the expanded header —
// only their anchor position (className) differs. Shared here so the two render sites stay in sync.
// Extracted verbatim from Sidebar.tsx as part of the 2026-07-02 decomposition plan (V-K) —
// this is the "SidebarRecents" slice from the plan doc, covering the recents list + the new/open menu
// it renders alongside.
import type { FileEntry } from "../../state/library";
import { FileTypeIcon } from "../../documents/FileTypeIcon";
import { MenuSeparator, Popover, PopItem, pop } from "./SidebarPrimitives";

export function NewOpenMenu({
  className,
  onClose,
  onNew,
  onOpenDialog,
  onOpenUrl,
  onOpenClipboard,
}: {
  className: string;
  onClose: () => void;
  onNew: (format?: "txt" | "md" | "docx") => void;
  onOpenDialog: () => void;
  /** Optional — the explorer sidebar's contract has no URL/clipboard handlers, so those items
   *  render only when a handler is supplied (the collapsed rail still passes them). */
  onOpenUrl?: () => void;
  onOpenClipboard?: () => void;
}) {
  return (
    <Popover onClose={onClose} className={className}>
      <PopItem onClick={pop(() => onNew("txt"), onClose)}>New text</PopItem>
      <PopItem onClick={pop(() => onNew("md"), onClose)}>New Markdown</PopItem>
      <PopItem onClick={pop(() => onNew("docx"), onClose)}>New DOCX</PopItem>
      <PopItem onClick={pop(onOpenDialog, onClose)}>Open file…</PopItem>
      {onOpenUrl && <PopItem onClick={pop(onOpenUrl, onClose)}>Open URL…</PopItem>}
      {onOpenClipboard && <PopItem onClick={pop(onOpenClipboard, onClose)}>From clipboard</PopItem>}
    </Popover>
  );
}

export function RecentsMenu({
  className,
  onClose,
  recents,
  onOpenRecent,
  onClearRecents,
}: {
  className: string;
  onClose: () => void;
  recents: FileEntry[];
  onOpenRecent: (entry: FileEntry) => void;
  onClearRecents: () => void;
}) {
  return (
    <Popover onClose={onClose} className={className}>
      <div className="px-3 py-1 font-sans text-[11px] font-semibold text-muted-2">Recent</div>
      {recents.length === 0 ? (
        <div className="px-3 py-1 font-sans text-xs text-muted-2">Nothing yet.</div>
      ) : (
        <>
          {recents.slice(0, 12).map((r) => (
            <PopItem
              key={r.token}
              title={r.displayName}
              onClick={pop(() => onOpenRecent(r), onClose)}
            >
              <span className="mr-2 shrink-0">
                <FileTypeIcon format={r.format} path={r.token} size={21} />
              </span>
              <span className="truncate">{r.displayName}</span>
            </PopItem>
          ))}
          <MenuSeparator />
          <PopItem onClick={pop(onClearRecents, onClose)}>
            <span className="text-muted">Clear recent files</span>
          </PopItem>
        </>
      )}
    </Popover>
  );
}
