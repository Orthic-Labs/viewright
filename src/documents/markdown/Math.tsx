import { useEffect, useState } from "react";
// Static side-effect import so Vite reliably injects KaTeX's stylesheet — a dynamic import() of the
// CSS wasn't being injected, which left super/subscripts and fraction limits overlapping. This
// loads with the (already lazy) markdown chunk, so cold launch / non-markdown opens don't pay for it.
import "katex/dist/katex.min.css";

// Lazy-load the KaTeX engine only when a document actually contains math.
let katexPromise: Promise<typeof import("katex").default> | null = null;
function getKatex() {
  if (!katexPromise) {
    katexPromise = import("katex").then((m) => m.default);
  }
  return katexPromise;
}

export function Math({ value, display }: { value: string; display: boolean }) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getKatex().then((katex) => {
      if (cancelled) return;
      try {
        setHtml(katex.renderToString(value, { displayMode: display, throwOnError: false }));
      } catch {
        setHtml(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [value, display]);

  if (html == null) {
    // Fallback to raw TeX while loading / on error.
    return display ? (
      <pre className="my-3 overflow-auto font-mono text-sm text-muted">{value}</pre>
    ) : (
      <code className="font-mono text-sm text-muted">{value}</code>
    );
  }
  return display ? (
    <div className="my-3 overflow-auto text-center" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}
