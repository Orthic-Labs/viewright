import { useMemo } from "react";
import { parseMarkdown } from "./parseMarkdown";
import { SemanticBlock } from "./components";
import { renderNodes } from "./renderNodes";

interface Props {
  source: string;
  /** Dev mode surfaces which detector fired + its confidence. OFF for everyone by default. */
  devMode?: boolean;
}

export function MarkdownView({ source, devMode = false }: Props) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);

  return (
    <article className="mx-auto max-w-3xl px-8 py-10 font-sans text-paper/90">
      {blocks.map((block, i) => {
        if (block.kind === "plain") return <div key={i}>{renderNodes(block.nodes)}</div>;
        return (
          <div key={i} className="relative">
            {devMode && (
              <span className="absolute -left-2 -top-2 z-10 rounded bg-copper/20 px-1.5 py-0.5 font-mono text-[10px] text-copper-hi">
                {block.hit.kind} · {(block.hit.confidence * 100).toFixed(0)}%{block.hit.forced ? " · forced" : ""}
              </span>
            )}
            <SemanticBlock block={block} />
          </div>
        );
      })}
    </article>
  );
}
