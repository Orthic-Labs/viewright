import { useMemo } from "react";
import type { Heading } from "mdast";
import { parseToTree } from "./parseMarkdown";
import { buildBlocks } from "./detectors";
import { SemanticBlock } from "./components";
import { renderNodes } from "./renderNodes";
import { collectFootnotes, FootnotesContext, slug } from "./footnotes";
import { nodeText } from "./detectors/nodeText";
import { Outline, type OutlineHeading } from "./Outline";

interface Props {
  source: string;
  /** Dev mode surfaces which detector fired + its confidence. OFF for everyone by default. */
  devMode?: boolean;
}

export function MarkdownView({ source, devMode = false }: Props) {
  const { blocks, footnotes, headings } = useMemo(() => {
    const tree = parseToTree(source);
    const hs: OutlineHeading[] = tree.children
      .filter((n): n is Heading => n.type === "heading" && (n as Heading).depth <= 3)
      .map((h) => ({ depth: h.depth, text: nodeText(h), id: slug(nodeText(h)) }));
    return { blocks: buildBlocks(tree.children), footnotes: collectFootnotes(tree), headings: hs };
  }, [source]);

  return (
    <FootnotesContext.Provider value={footnotes}>
      <Outline headings={headings} />
      <article className="reading mx-auto max-w-5xl px-12 py-10">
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

        {footnotes.size > 0 && (
          <section className="mt-10 border-t border-line pt-4 text-sm text-muted">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">Notes</div>
            <ol className="space-y-2">
              {[...footnotes.entries()]
                .sort((a, b) => a[1].num - b[1].num)
                .map(([id, fn]) => (
                  <li key={id} id={`fn-${id}`} className="flex gap-2.5 leading-relaxed">
                    <span className="shrink-0 font-mono text-xs text-muted-2">{fn.num}.</span>
                    {/* [&_p]:my-0 strips the paragraph margin so the text top-aligns with the number
                        and the back-link sits tight after it, instead of floating on its own line. */}
                    <div className="min-w-0 flex-1 [&_p]:my-0 [&_p]:inline">
                      {renderNodes(fn.children)}
                      <a href={`#fnref-${id}`} className="ml-1.5 text-copper-hi no-underline" aria-label="Back to reference">
                        ↩
                      </a>
                    </div>
                  </li>
                ))}
            </ol>
          </section>
        )}
      </article>
    </FootnotesContext.Provider>
  );
}
