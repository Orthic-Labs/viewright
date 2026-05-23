import { useEffect, useRef, useState } from "react";

// App-native PDF password modal (replaces window.prompt). Keyboard-accessible: autofocus, Enter to
// submit, Esc to cancel.
export function PdfPasswordPrompt({ retry, onSubmit, onCancel }: { retry: boolean; onSubmit: (pw: string) => void; onCancel: () => void }) {
  const [pw, setPw] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="w-[400px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">Password required</p>
        <p className="mb-4 text-sm text-muted">
          {retry ? "Incorrect password. Try again." : "This PDF is password-protected."}
        </p>
        <input
          ref={inputRef}
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (pw) onSubmit(pw);
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
          placeholder="Password"
          className="mb-5 w-full rounded border border-line bg-ink px-3 py-1.5 font-mono text-sm text-paper outline-none focus:border-copper"
        />
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={() => pw && onSubmit(pw)} disabled={!pw} className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-40">
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}
