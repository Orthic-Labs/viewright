import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import type { BundledLanguage, HighlighterGeneric } from "shiki/bundle/web";

type WebHighlighter = HighlighterGeneric<BundledLanguage, "github-dark" | "github-light">;

// Lazy singleton highlighter — Shiki + grammars load only when the first code block renders.
let highlighterPromise: Promise<WebHighlighter> | null = null;
function getHighlighter(): Promise<WebHighlighter> {
  if (!highlighterPromise) {
    highlighterPromise = import("shiki/bundle/web").then((s) =>
      s.createHighlighter({ themes: ["github-dark", "github-light"], langs: [] }),
    );
  }
  return highlighterPromise;
}

async function ensureLang(hl: WebHighlighter, lang: string): Promise<boolean> {
  const bundledLang = lang as BundledLanguage;
  if (hl.getLoadedLanguages().includes(bundledLang)) return true;
  try {
    await hl.loadLanguage(bundledLang);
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
        // Defense-in-depth: the main webview runs script-src 'unsafe-inline', so any HTML injected
        // here could execute. Shiki escapes code text, but we still sanitize before rendering.
        // Verified: DOMPurify preserves Shiki's --shiki-light/--shiki-dark CSS vars + classes.
        if (!cancelled) setHtml(DOMPurify.sanitize(out));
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
        <button
          onClick={copy}
          title="Copy code"
          aria-label="Copy code"
          className="vr-press vr-focus rounded opacity-0 transition-opacity hover:text-copper-hi group-hover/code:opacity-100 focus:opacity-100"
        >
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
