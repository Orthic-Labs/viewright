// Title-bar tools for the open document: save state, find and document info. Tools that change how
// the document looks or edits live in the bar at the bottom of the page.
import { memo } from "react";
import { CheckCircle } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { Copy } from "@phosphor-icons/react/dist/icons/Copy";
import { Info } from "@phosphor-icons/react/dist/icons/Info";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { useTabDirty, shortcutHint } from "@rightkit/document-workspace";

export interface TitleToolsProps {
  doc: LoadedDocument;
  editable: boolean;
  dirtyHint: boolean;
  isDirty: (doc: LoadedDocument) => boolean;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  onSave: () => void;
  /** Null for formats with no text to copy. */
  onCopyContents: (() => void) | null;
  canFind: boolean;
  findOpen: boolean;
  onToggleFind: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

export const TitleTools = memo(TitleToolsImpl);

function TitleToolsImpl(p: TitleToolsProps) {
  return (
    <div className="flex items-center gap-0.5 font-sans" data-vr-title-tools="">
      {p.editable && <SaveState {...p} />}
      {p.onCopyContents && (
        <button
          type="button"
          aria-label="Copy document contents"
          title="Copy the whole document"
          onClick={p.onCopyContents}
          className="vr-title-tool vr-press vr-focus"
        >
          <Copy size={18} aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-label="Find in document"
        aria-pressed={p.findOpen}
        title={`Find (${shortcutHint("find")})`}
        disabled={!p.canFind}
        onClick={p.onToggleFind}
        className="vr-title-tool vr-press vr-focus"
      >
        <MagnifyingGlass size={18} aria-hidden />
      </button>
      <button
        id="vr-inspector-toggle"
        type="button"
        aria-pressed={p.inspectorOpen}
        aria-controls="vr-info-inspector"
        aria-label={p.inspectorOpen ? "Hide document info" : "Show document info"}
        title={p.inspectorOpen ? "Hide info" : "Show info"}
        onClick={p.onToggleInspector}
        className="vr-title-tool vr-press vr-focus"
      >
        <Info size={18} aria-hidden />
      </button>
    </div>
  );
}

function SaveState({ doc, dirtyHint, isDirty, subscribeDirty, onSave }: TitleToolsProps) {
  const dirty = useTabDirty(doc, dirtyHint, isDirty, subscribeDirty);
  return (
    <span data-vr-doc-status-bar="" className="mr-1 flex items-center">
      {dirty ? (
        <button
          type="button"
          onClick={onSave}
          title={`Save (${shortcutHint("save")})`}
          aria-label="Unsaved changes. Save"
          className="vr-save vr-press vr-focus"
        >
          Save
        </button>
      ) : (
        <span role="status" className="vr-saved">
          <CheckCircle size={15} aria-hidden />
          Saved
        </span>
      )}
    </span>
  );
}
