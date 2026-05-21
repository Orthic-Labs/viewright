import type { ReactNode } from "react";
import type { RootContent, PhrasingContent } from "mdast";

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
  switch (node.type) {
    case "heading": {
      const Tag = (`h${node.depth}` as keyof JSX.IntrinsicElements);
      const size = ["text-3xl", "text-2xl", "text-xl", "text-lg", "text-base", "text-sm"][node.depth - 1];
      return <Tag className={`mt-6 mb-2 font-serif font-semibold tracking-tight ${size}`}>{inline(node.children)}</Tag>;
    }
    case "paragraph":
      return <p className="my-3 leading-relaxed">{inline(node.children)}</p>;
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
    case "link":
      return (
        <a href={node.url} className="text-copper-hi underline decoration-copper/40 hover:decoration-copper">
          {inline(node.children)}
        </a>
      );
    case "image":
      return <img src={node.url} alt={node.alt ?? ""} className="my-4 max-w-full rounded" />;
    case "thematicBreak":
      return <hr className="my-6 border-line" />;
    case "blockquote":
      return <blockquote className="my-4 border-l-2 border-line pl-4 text-muted">{children(node)}</blockquote>;
    case "list":
      return node.ordered ? (
        <ol className="my-3 list-decimal space-y-1 pl-6">{children(node)}</ol>
      ) : (
        <ul className="my-3 list-disc space-y-1 pl-6">{children(node)}</ul>
      );
    case "listItem":
      return <li>{children(node)}</li>;
    case "code":
      return (
        <pre className="my-4 overflow-auto rounded border border-line bg-panel p-3 font-mono text-sm">
          <code>{node.value}</code>
        </pre>
      );
    case "table":
      return (
        <table className="my-4 w-full border-collapse text-sm">
          <tbody>
            {node.children.map((row, ri) => (
              <tr key={ri} className="border-b border-line">
                {row.children.map((cell, ci) => {
                  const Cell = ri === 0 ? "th" : "td";
                  return (
                    <Cell key={ci} className="px-3 py-1.5 text-left">
                      {inline(cell.children as PhrasingContent[])}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    default:
      return null;
  }
}
