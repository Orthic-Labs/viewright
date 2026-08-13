import { useRef, useState } from "react";
import { ModalShell } from "../../app/ModalShell";

// App-native PDF password modal (replaces window.prompt). Keyboard-accessible: autofocus, Enter to
// submit, Esc to cancel; ModalShell provides role="dialog", focus trap, and Escape.
export function PdfPasswordPrompt({
  retry,
  onSubmit,
  onCancel,
}: {
  retry: boolean;
  onSubmit: (pw: string) => void;
  onCancel: () => void;
}) {
  const [pw, setPw] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <ModalShell label="Password required" onClose={onCancel} width={400}>
      <p className="mb-1 font-serif text-lg font-semibold text-paper">Password required</p>
      <p className="mb-4 text-sm text-muted">
        {retry ? "Incorrect password. Try again." : "This PDF is password-protected."}
      </p>
      <input
        ref={inputRef}
        type="password"
        aria-label="PDF password"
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
        className="mb-5 w-full rounded border border-line bg-ink px-3 py-1.5 text-sm text-paper outline-none focus:border-copper"
      />
      <div className="flex justify-end gap-2 text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => pw && onSubmit(pw)}
          disabled={!pw}
          className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-40"
        >
          Unlock
        </button>
      </div>
    </ModalShell>
  );
}
