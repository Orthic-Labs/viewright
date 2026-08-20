import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string; // right-aligned tag: a shortcut, "open tab", "recent", etc.
  icon?: ReactNode; // optional leading glyph (Phosphor) — decorative; label stays the match target.
  run: () => void;
}

// Subsequence fuzzy match. Returns a sort score (lower = better) or null for no match.
function score(query: string, label: string): number | null {
  const q = query.toLowerCase();
  const l = label.toLowerCase();
  if (!q) return 0;
  let qi = 0;
  let li = 0;
  let firstHit = -1;
  let gaps = 0;
  while (qi < q.length && li < l.length) {
    if (q[qi] === l[li]) {
      if (firstHit < 0) firstHit = li;
      qi++;
      li++;
    } else {
      li++;
      gaps++;
    }
  }
  return qi === q.length ? firstHit + gaps : null;
}

/** Ctrl+Shift+P quick-open + command runner. Lives in the shell (no startup cost). */
export function CommandPalette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [closing, setClosing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<number | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Intercept close: play exit animation (80ms), then call onClose
  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 80);
  }, [closing, onClose]);

  useEffect(
    () => () => {
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const filtered = useMemo(() => {
    const scored: { it: PaletteItem; s: number }[] = [];
    for (const it of items) {
      const s = score(q, it.label);
      if (s !== null) scored.push({ it, s });
    }
    scored.sort((a, b) => a.s - b.s);
    return scored.map((x) => x.it).slice(0, 50);
  }, [q, items]);

  useEffect(() => {
    setSel(0);
  }, []);

  const run = (it?: PaletteItem) => {
    if (!it) return;
    close();
    it.run();
  };

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] transition-opacity duration-[80ms] ease-out ${closing ? "opacity-0" : "opacity-100"} bg-black/40`}
      style={{ transitionDelay: "0ms" }}
      onClick={close}
    >
      <div
        className={`vr-pop vr-pop-modal w-[560px] max-w-[90vw] overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl ${closing ? "vr-pop-exit" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, filtered.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(filtered[sel]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              close();
            }
          }}
          placeholder="Go to a file or run a command…"
          className="vr-focus w-full border-b border-line bg-ink px-4 py-3 font-sans text-sm text-paper placeholder:text-muted-2"
        />
        <div className="max-h-[50vh] overflow-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-3 font-sans text-xs text-muted-2">No matches.</div>
          ) : (
            filtered.map((it, i) => (
              <button
                type="button"
                key={it.id}
                onClick={() => run(it)}
                onMouseMove={() => setSel(i)}
                className={`vr-focus flex w-full items-center justify-between px-4 py-1.5 text-left font-sans text-sm ${
                  i === sel ? "bg-ink/60 text-copper-hi" : "text-paper/85 hover:bg-ink/30"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {it.icon && (
                    <span
                      aria-hidden="true"
                      className={`flex size-4 shrink-0 items-center justify-center ${i === sel ? "text-copper-hi" : "text-muted-2"}`}
                    >
                      {it.icon}
                    </span>
                  )}
                  <span className="truncate">{it.label}</span>
                </span>
                {it.hint && (
                  <span className="ml-3 shrink-0 font-mono text-[10px] text-muted-2">
                    {it.hint}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
