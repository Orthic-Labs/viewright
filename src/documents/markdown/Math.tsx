import { useEffect, useState } from "react";

// Lazy-load KaTeX (+ its CSS/fonts) only when a document actually contains math.
let katexPromise: Promise<typeof import("katex").default> | null = null;
function getKatex() {
  if (!katexPromise) {
    katexPromise = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([m]) => m.default);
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
