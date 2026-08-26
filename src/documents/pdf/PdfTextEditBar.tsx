import { useState } from "react";

/** Inline "edit this text run" input shown in PdfViewer's Edit-text bar once a text-layer span has
 *  been clicked. Presentational: PdfViewer/usePdfTextEdit own the selection + apply logic. */
export function PdfTextEditBar({
  original,
  submitting,
  onCancel,
  onSubmit,
}: {
  original: string;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (replacement: string) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState(original);
  return (
    <div className="flex flex-1 items-center gap-2">
      <span className="text-muted-2">Editing:</span>
      <input
        type="text"
        value={draft}
        autoFocus
        disabled={submitting}
        aria-label="Replacement text"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void onSubmit(draft);
          else if (e.key === "Escape") onCancel();
        }}
        className="w-64 rounded-md border border-line bg-ink px-2 py-0.5 font-mono text-paper outline-none focus:border-copper"
      />
      <button
        type="button"
        disabled={submitting}
        onClick={() => void onSubmit(draft)}
        className="vr-press vr-focus rounded-md px-2 py-0.5 text-copper-hi hover:text-paper disabled:opacity-30"
      >
        {submitting ? "applying…" : "apply"}
      </button>
      <button
        type="button"
        disabled={submitting}
        onClick={onCancel}
        className="vr-press vr-focus rounded-md px-2 py-0.5 hover:text-paper disabled:opacity-30"
      >
        cancel
      </button>
    </div>
  );
}
