import { createContext, useContext, type ReactNode } from "react";
import type { RootContent, PhrasingContent } from "mdast";
import { nodeText } from "./detectors/nodeText";
import { FootnotesContext, slug } from "./footnotes";
import { HeadingSlugContext } from "./headingSlugs";
import { CodeBlock } from "./CodeBlock";
import { Math } from "./Math";
import { MermaidBlock } from "./MermaidBlock";
import { grantRelativeFile, openExternal } from "../../state/bridge";
import { normalizeLivePreviewUrl } from "../web/webUrl";

export const MarkdownLinkContext = createContext<{
  documentPath?: string;
  onOpenPath?: (path: string) => void;
} | null>(null);

/** Minimal, dependency-free mdast → React renderer for plain (non-semantic) blocks. */
export function renderNodes(nodes: RootContent[]): ReactNode {
  return nodes.map((n, i) => <RenderNode key={i} node={n} />);
}

function children(node: { children?: RootContent[] }): ReactNode {
  return (node.children ?? []).map((c, i) => <RenderNode key={i} node={c} />);
}

function inline(nodes: PhrasingContent[]): ReactNode {
  return nodes.map((c, i) => <RenderNode key={i} node={c as RootContent} />);
}

function RenderNode({ node }: { node: RootContent }): ReactNode {
  const footnotes = useContext(FootnotesContext);
  const headingSlugs = useContext(HeadingSlugContext);
  const markdownLinks = useContext(MarkdownLinkContext);
  // remark-math nodes (inlineMath / math) aren't in the base mdast union — handle before the switch.
  const t = node.type as string;
  if (t === "inlineMath" || t === "math") {
    return <Math value={(node as unknown as { value: string }).value} display={t === "math"} />;
  }
  switch (node.type) {
    case "heading": {
      const Tag = `h${node.depth}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      const size = ["1.5em", "1.25em", "1.125em", "1em", "0.95em", "0.95em"][node.depth - 1];
      const lineHeight = node.depth <= 2 ? 1.2 : 1.3;
      // Prefer the per-document dedup map (matches the TOC); fall back to a stateless slug.
      const id = headingSlugs?.get(node) ?? slug(nodeText(node));
      return (
        <Tag id={id} className="group/h relative mt-5 mb-2 text-balance font-serif font-semibold tracking-tight" style={{ fontSize: size, lineHeight }}>
          {inline(node.children)}
          <a href={`#${id}`} aria-label="Link to this section" className="ml-2 text-muted-2 no-underline opacity-0 transition-opacity group-hover/h:opacity-100">
            #
          </a>
        </Tag>
      );
    }
    case "paragraph":
      return <p className="my-3 text-pretty leading-relaxed">{inline(node.children)}</p>;
    case "footnoteReference": {
      const id = node.identifier;
      const num = footnotes?.get(id)?.num;
      return (
        <sup id={`fnref-${id}`} className="text-[0.7em]">
          <a href={`#fn-${id}`} className="px-0.5 text-copper-hi no-underline">
            [{num ?? "?"}]
          </a>
        </sup>
      );
    }
    case "footnoteDefinition":
      return null; // rendered in the footnotes section at the end of the document
    case "text":
      return node.value;
    case "strong":
      return <strong className="font-semibold">{inline(node.children)}</strong>;
    case "emphasis":
      return <em className="italic">{inline(node.children)}</em>;
    case "delete":
      return <del>{inline(node.children)}</del>;
    case "inlineCode":
      return <code className="rounded bg-panel px-1 py-0.5 font-mono text-[0.9em] text-copper-hi">{node.value}</code>;
    case "break":
      return <br />;
    case "link": {
      const url = node.url;
      const isAnchor = url.startsWith("#");
      const isLocalRelative = isMarkdownLocalRelative(url);
      return (
        <a
          href={url}
          // In-page anchors scroll normally. Other links: Ctrl/Cmd+click hands the href (as written)
          // to the brokered opener (http/https/mailto allowed, rest blocked); a plain click never
          // navigates the webview away. Matches the DOCX editor / Notepad "Ctrl+Click to follow".
          title={isAnchor ? undefined : "Ctrl+Click to follow link"}
          onClick={
            isAnchor
              ? undefined
              : (e) => {
                  e.preventDefault();
                  if (!(e.ctrlKey || e.metaKey)) return;
                  if (isLocalRelative && markdownLinks?.documentPath && markdownLinks.onOpenPath) {
                    void grantRelativeFile(markdownLinks.documentPath, url)
                      .then((path) => {
                        if (path) markdownLinks.onOpenPath?.(path);
                      })
                      .catch(() => {});
                  } else {
                    const normalized = normalizeLivePreviewUrl(url);
                    if (normalized) {
                      window.dispatchEvent(new CustomEvent("viewright:open-url-tab", { detail: normalized }));
                    } else {
                      void openExternal(url);
                    }
                  }
                }
          }
          className="cursor-pointer text-copper-hi underline decoration-copper/40 hover:decoration-copper"
        >
          {inline(node.children)}
        </a>
      );
    }
    case "image":
      return <img src={node.url} alt={node.alt ?? ""} className="my-4 max-w-full rounded" />;
    case "thematicBreak":
      return <hr className="my-6 border-line" />;
    case "blockquote":
      return <blockquote className="my-4 border-l-2 border-line pl-4 text-muted">{children(node)}</blockquote>;
    case "list":
      if (node.children.some((item) => typeof item.checked === "boolean")) {
        return <ul className="my-3 list-none space-y-1 pl-1">{children(node)}</ul>;
      }
      return node.ordered ? (
        <ol className="my-3 list-decimal space-y-1 pl-6">{children(node)}</ol>
      ) : (
        <ul className="my-3 list-disc space-y-1 pl-6">{children(node)}</ul>
      );
    case "listItem":
      if (typeof node.checked === "boolean") {
        return (
          <li className="flex items-start gap-2">
            <input type="checkbox" checked={node.checked} disabled className="mt-1 accent-copper" aria-label={node.checked ? "Completed task" : "Incomplete task"} />
            <div className="min-w-0 flex-1 [&_p]:my-0">{children(node)}</div>
          </li>
        );
      }
      return <li>{children(node)}</li>;
    case "code":
      return node.lang === "mermaid" ? <MermaidBlock code={node.value} /> : <CodeBlock code={node.value} lang={node.lang ?? null} />;
    case "table": {
      const align = (node as typeof node & { align?: Array<"left" | "right" | "center" | null> }).align ?? [];
      return (
        <div className="my-4 max-w-full overflow-x-auto rounded border border-line">
          <table className="w-full min-w-max border-collapse text-sm">
            <tbody>
              {node.children.map((row, ri) => (
                <tr key={ri} className="border-b border-line last:border-b-0">
                  {row.children.map((cell, ci) => {
                    const Cell = ri === 0 ? "th" : "td";
                    const textAlign = align[ci] ?? "left";
                    return (
                      <Cell key={ci} className="px-3 py-1.5" style={{ textAlign }}>
                        {inline(cell.children as PhrasingContent[])}
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    default:
      return null;
  }
}

function isMarkdownLocalRelative(url: string): boolean {
  const u = url.trim();
  return !!u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith("//") && !u.startsWith("/") && !u.startsWith("#") && !u.startsWith("?");
}
