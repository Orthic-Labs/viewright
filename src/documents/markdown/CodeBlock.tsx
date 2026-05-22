import { useEffect, useState } from "react";
import type { Highlighter } from "shiki";

// Lazy singleton highlighter — Shiki + grammars load only when the first code block renders.
let highlighterPromise: Promise<Highlighter> | null = null;
function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = import("shiki").then((s) =>
      s.createHighlighter({ themes: ["github-dark", "github-light"], langs: [] }),
    );
  }
  return highlighterPromise;
}

async function ensureLang(hl: Highlighter, lang: string): Promise<boolean> {
  if (hl.getLoadedLanguages().includes(lang)) return true;
  try {
    await hl.loadLanguage(lang as Parameters<Highlighter["loadLanguage"]>[0]);
    return true;
  } catch {
    return false;
  }
}

export function CodeBlock({ code, lang }: { code: string; lang: string | null }) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const hl = await getHighlighter();
        const language = lang && (await ensureLang(hl, lang)) ? lang : "text";
        const out = hl.codeToHtml(code, {
          lang: language,
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false, // emits CSS vars for both themes; we switch via [data-theme]
        });
        if (!cancelled) setHtml(out);
      } catch {
        if (!cancelled) setHtml(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, lang]);

  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <div className="group/code relative my-4 overflow-hidden rounded-lg border border-line">
      <div className="flex items-center justify-between border-b border-line bg-panel px-3 py-1 font-mono text-[10px] text-muted-2">
        <span>{lang || "text"}</span>
        <button onClick={copy} className="opacity-0 transition-opacity hover:text-copper-hi group-hover/code:opacity-100">
          {copied ? "copied" : "copy"}
        </button>
      </div>
      {html ? (
        <div className="shiki-host overflow-auto" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="overflow-auto bg-panel p-3 font-mono text-sm text-paper/85">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
