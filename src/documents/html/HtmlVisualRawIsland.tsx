import { useEffect, useRef, useState } from "react";

export interface HtmlRawIslandProps {
  raw: string;
  reason: string;
  range: { start: number; end: number };
  onApply: (nextRaw: string, range: { start: number; end: number }) => void;
  onCancel: () => void;
}

/**
 * H2 component: inline raw-island source overlay.
 * Double-click locked placeholder opens scoped CodeMirror-like source overlay
 * over rendered location. Overlay edits only exact island range. Apply reparses
 * + validates full document before commit. Parse failure leaves source unchanged
 * and keeps overlay content available for correction.
 * For H1 this component is mounted but never shown for fully eligible docs;
 * it prepares the contract for H2 mixed documents.
 */
export function HtmlVisualRawIsland({ raw, reason, range, onApply, onCancel }: HtmlRawIslandProps) {
  const [draft, setDraft] = useState(raw);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(raw);
  }, [raw]);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  // Escape cancels without mutation, apply is one undo step
  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div
      className="rounded border border-line bg-panel p-2 shadow-lg"
      data-vr-raw-island={reason}
      data-range-start={range.start}
      data-range-end={range.end}
      style={{ minWidth: 320 }}
    >
      <div className="mb-1 flex items-center justify-between text-xs text-muted">
        <span className="font-semibold">Locked source: {reason}</span>
        <span className="text-muted-2">Esc to cancel</span>
      </div>
      <textarea
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKey}
        className="h-32 w-full resize-y rounded border border-line bg-ink p-2 font-mono text-sm text-paper"
        spellCheck={false}
      />
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className="vr-press rounded border border-line px-3 py-1 text-xs"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="vr-press rounded bg-copper px-3 py-1 text-xs text-white"
          onClick={() => onApply(draft, range)}
        >
          Apply
        </button>
      </div>
    </div>
  );
}
