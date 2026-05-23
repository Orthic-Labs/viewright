import { useEffect, useRef, useState } from "react";

// Notepad/Word-style link dialog: Display text + Address, shared by the rich TXT and Markdown/source
// editors so link insertion is consistent across formats. Keyboard: autofocus, Enter inserts, Esc
// cancels. The caller restores the saved selection and performs the actual insert in onInsert.
export function LinkDialog({
  initialText,
  initialUrl = "",
  onInsert,
  onCancel,
  onRemove,
}: {
  initialText: string;
  initialUrl?: string;
  onInsert: (text: string, url: string) => void;
  onCancel: () => void;
  /** Provided when editing an existing link — shows a "Remove link" button. */
  onRemove?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [url, setUrl] = useState(initialUrl);
  const textRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // If text is already selected, jump straight to the address; otherwise start with display text.
    (initialText ? urlRef.current : textRef.current)?.focus();
  }, [initialText]);

  const submit = () => {
    const u = url.trim();
    if (!u) return;
    onInsert(text.trim() || u, u); // insert exactly as typed — no rewriting
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="w-[420px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-4 font-serif text-lg font-semibold text-paper">Link</p>
        <label className="mb-1 block font-mono text-[11px] uppercase tracking-[0.15em] text-muted-2">Display text</label>
        <input
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="Text to show"
          className="mb-4 w-full rounded border border-line bg-ink px-3 py-1.5 text-sm text-paper outline-none focus:border-copper"
        />
        <label className="mb-1 block font-mono text-[11px] uppercase tracking-[0.15em] text-muted-2">Address</label>
        <input
          ref={urlRef}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={onKey}
          placeholder="https://example.com"
          className="mb-5 w-full rounded border border-line bg-ink px-3 py-1.5 font-mono text-sm text-paper outline-none focus:border-copper"
        />
        <div className="flex items-center gap-2 font-mono text-xs">
          {onRemove && (
            <button onClick={onRemove} className="rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper">
              Remove link
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onCancel} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={submit} disabled={!url.trim()} className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-40">
            {onRemove ? "Update" : "Insert"}
          </button>
        </div>
      </div>
    </div>
  );
}
