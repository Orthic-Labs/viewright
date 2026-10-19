import { useEffect, useRef, useState } from "react";
import { acquireMarkdownResource } from "./markdownResourceLifecycle";

export interface OutlineHeading {
  depth: number;
  text: string;
  id: string;
}

/** Floating document outline with scroll-spy. Toggled; highlights the section in view. */
export function Outline({ headings }: { headings: OutlineHeading[] }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const els = headings
      .map((h) => document.getElementById(h.id))
      .filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "0px 0px -70% 0px" },
    );
    const release = acquireMarkdownResource("observer");
    els.forEach((el) => obs.observe(el));
    return () => {
      obs.disconnect();
      release();
    };
  }, [open, headings]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && shellRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  if (headings.length < 2) return null;

  // Sticky inside the document scroll area (not viewport-fixed) so it sits just below the header
  // regardless of its height. Keep it on the left so it behaves like the PDF/DOCX navigation affordance.
  return (
    <div
      ref={shellRef}
      className="no-print sticky top-0 z-20 mr-auto flex w-fit flex-col items-start pl-4 pt-2"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Outline"
        className="rounded border border-line bg-panel px-2 py-1 font-mono text-chrome-xs text-muted hover:border-copper hover:text-copper-hi"
      >
        ☰ outline
      </button>
      {open && (
        <nav className="mt-1 max-h-[70vh] w-60 overflow-auto rounded-lg border border-line bg-panel-2 p-3 text-sm shadow-2xl">
          {headings.map((h) => (
            <a
              key={h.id}
              href={`#${h.id}`}
              onClick={() => setOpen(false)}
              className={`block truncate py-0.5 no-underline ${active === h.id ? "text-copper-hi" : "text-muted hover:text-paper"}`}
              style={{ paddingLeft: (h.depth - 1) * 12 }}
            >
              {h.text}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
