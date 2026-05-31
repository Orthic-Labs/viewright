import { useEffect, useMemo, useRef, useState } from "react";

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string; // right-aligned tag: a shortcut, "open tab", "recent", etc.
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
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
  }, [q]);

  const run = (it?: PaletteItem) => {
    if (!it) return;
    onClose();
    it.run();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 pt-[12vh]" onClick={onClose}>
      <div className="w-[560px] max-w-[90vw] overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
              onClose();
            }
          }}
          placeholder="Go to a file or run a command…"
          className="vr-focus w-full border-b border-line bg-ink px-4 py-3 font-sans text-sm text-paper placeholder:text-muted-2"
        />
        <div className="max-h-[50vh] overflow-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-3 font-mono text-xs text-muted-2">No matches.</div>
          ) : (
            filtered.map((it, i) => (
              <button
                key={it.id}
                onClick={() => run(it)}
                onMouseMove={() => setSel(i)}
                className={`vr-focus flex w-full items-center justify-between px-4 py-1.5 text-left font-sans text-sm ${
                  i === sel ? "bg-ink/60 text-copper-hi" : "text-paper/85 hover:bg-ink/30"
                }`}
              >
                <span className="truncate">{it.label}</span>
                {it.hint && <span className="ml-3 shrink-0 font-mono text-[10px] text-muted-2">{it.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
