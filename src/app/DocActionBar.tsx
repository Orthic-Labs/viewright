import type { LoadedDocument } from "../documents/types";

interface Props {
  doc: LoadedDocument;
  canSave: boolean; // text-editable formats (txt/md/mdx/html)
  canPrint: boolean; // everything except docx (docx prints from its own File menu)
  dirty: boolean;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  onClose: () => void;
}

/** Per-document action bar — sits below the title bar. DOCX shows only Close
 *  (its embedded editor owns save/export/print). */
export function DocActionBar({ doc, canSave, canPrint, dirty, onSave, onSaveAs, onPrint, onClose }: Props) {
  return (
    <div className="no-print flex items-center justify-between border-b border-line px-4 py-1.5 font-mono text-[11px]">
      <span className={dirty ? "text-copper-hi" : "text-muted-2"}>
        {canSave ? (dirty ? "● unsaved" : "saved") : doc.format.toUpperCase()}
      </span>
      <div className="flex items-center gap-3 text-muted">
        {canSave && (
          <Action onClick={onSave} accent={dirty}>
            save
          </Action>
        )}
        {canSave && <Action onClick={onSaveAs}>save as</Action>}
        {canPrint && <Action onClick={onPrint}>print</Action>}
        <Action onClick={onClose} title="Close this document">
          close
        </Action>
      </div>
    </div>
  );
}

function Action({ onClick, accent, title, children }: { onClick: () => void; accent?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded px-2 py-0.5 transition-colors ${accent ? "text-copper-hi" : "hover:text-paper"}`}
    >
      {children}
    </button>
  );
}
