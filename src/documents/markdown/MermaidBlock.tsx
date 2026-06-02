import { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";

// Lazy-load mermaid; render with strict security (no script/HTML injection from diagram source).
let mermaidPromise: Promise<typeof import("mermaid").default> | null = null;
function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((m) => {
      // htmlLabels:false → labels render as SVG <text>, not <foreignObject> HTML. The SVG sanitizer
      // profile strips foreignObject, which left every node an empty box. SVG text survives it.
      m.default.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "neutral",
        htmlLabels: false,
        flowchart: { htmlLabels: false },
      });
      return m.default;
    });
  }
  return mermaidPromise;
}

let counter = 0;

/** ```mermaid fenced blocks → rendered diagram. SVG is sanitized before injection. */
export function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSvg(null);
    setErr(null);
    getMermaid()
      .then((mermaid) => mermaid.render(`mmd-${counter++}`, code))
      .then(({ svg }) => {
        // Keep the <style> block Mermaid injects (node fills, stroke, label colors) — without it
        // the SVG profile strips it and every node renders as a solid black box. Safe: the SVG is
        // our own mermaid output rendered with securityLevel:"strict" (no diagram-sourced HTML/JS).
        if (!cancelled) {
          const clean = DOMPurify.sanitize(svg, { ADD_TAGS: ["style"], USE_PROFILES: { svg: true, svgFilters: true } });
          // Mermaid stamps an inline pixel max-width on the <svg>; rewrite to 100% so it scales to the card.
          setSvg(clean.replace(/max-width:\s*[\d.]+px/gi, "max-width:100%"));
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(String(e?.message ?? e));
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Mermaid can emit a viewBox that is too tight for its own content (a rightmost node whose label
  // extends past the computed bounds), so with the SVG's overflow:hidden the diagram clips — even
  // though the SVG box fits its card. After the SVG is in the DOM, re-measure the real content
  // (getBBox) and rewrite the viewBox to enclose it, so nothing is cut. Verified against the live
  // WebView2 DOM: contentMaxRight exceeded the viewBox right edge before this fix.
  useEffect(() => {
    if (!svg) return;
    const el = hostRef.current?.querySelector("svg");
    if (!el) return;
    try {
      const bb = el.getBBox();
      if (bb.width > 0 && bb.height > 0) {
        const pad = 8;
        el.setAttribute("viewBox", `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}`);
        el.setAttribute("preserveAspectRatio", "xMidYMid meet");
      }
    } catch {
      /* getBBox can throw if not yet laid out; the diagram still renders, just possibly tight */
    }
  }, [svg]);

  if (err) {
    return (
      <pre className="my-4 overflow-auto rounded border border-line bg-panel p-3 font-mono text-xs text-copper-hi">
        diagram error: {err}
        {"\n\n"}
        {code}
      </pre>
    );
  }
  if (svg == null) {
    return <div className="my-4 font-mono text-xs text-muted-2">rendering diagram…</div>;
  }
  // `vr-mermaid` (see index.css) scales the inner <svg> to this card's width. NB: the wrapper is
  // intentionally NOT flex — a flex item won't shrink below the SVG's intrinsic width (min-width:auto),
  // which defeats max-width and clips wide diagrams. Block + margin-auto centering instead.
  return <div ref={hostRef} className="vr-mermaid my-4 overflow-auto rounded-lg border border-line bg-white p-4" dangerouslySetInnerHTML={{ __html: svg }} />;
}
