import { useMemo } from "react";
import DOMPurify from "dompurify";

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Renders opened .html in a sandboxed iframe with sanitized markup — no scripts, no network. */
export function HtmlViewer({ content }: { content: string }) {
  const safe = useMemo(() => {
    const line = cssVar("--line", "#3a372f");
    const copper = cssVar("--copper", "#c46a3d");
    // Theme the iframe's own scrollbar to match the app (it's a separate document).
    const scrollbarCss = `<style>
      *{scrollbar-width:thin;scrollbar-color:${line} transparent}
      *::-webkit-scrollbar{width:10px;height:10px}
      *::-webkit-scrollbar-track{background:transparent}
      *::-webkit-scrollbar-thumb{background:${line};border-radius:8px;border:2px solid transparent;background-clip:content-box}
      *::-webkit-scrollbar-thumb:hover{background:${copper};background-clip:content-box}
    </style>`;
    const clean = DOMPurify.sanitize(content, {
      WHOLE_DOCUMENT: true,
      FORBID_TAGS: ["script", "iframe", "object", "embed", "form"],
      FORBID_ATTR: ["onerror", "onload", "onclick"],
    });
    // Inject the scrollbar style into <head> (or prepend if no head).
    return clean.includes("</head>") ? clean.replace("</head>", `${scrollbarCss}</head>`) : scrollbarCss + clean;
  }, [content]);

  return <iframe title="HTML preview" sandbox="" srcDoc={safe} className="h-full w-full border-0 bg-white" />;
}
