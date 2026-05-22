import { useEffect, useState } from "react";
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
        if (!cancelled) setSvg(DOMPurify.sanitize(svg, { ADD_TAGS: ["style"], USE_PROFILES: { svg: true, svgFilters: true } }));
      })
      .catch((e) => {
        if (!cancelled) setErr(String(e?.message ?? e));
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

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
  return <div className="my-4 flex justify-center overflow-auto rounded-lg border border-line bg-white p-4" dangerouslySetInnerHTML={{ __html: svg }} />;
}
