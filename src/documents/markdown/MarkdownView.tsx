// MarkdownView with SearchProvider integration
import { useMemo, useEffect, useRef, useState } from "react";
import type { Heading } from "mdast";
import { parseToTree } from "./parseMarkdown";
import { buildBlocks } from "./detectors";
import { SemanticBlock } from "./components";
import { MarkdownLinkContext, renderNodes } from "./renderNodes";
import { collectFootnotes, FootnotesContext } from "./footnotes";
import { buildHeadingSlugs, HeadingSlugContext } from "./headingSlugs";
import { nodeText } from "./detectors/nodeText";
import { Outline, type OutlineHeading } from "./Outline";
import { findLiteralMatches, getVisibleTextNodes, mapOffsetToDOM, clearHighlights, applyHighlights } from "../searchUtils";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import type { TextMatch } from "../searchUtils";
import { isEditableSelectionTarget, isSelectAllShortcut, selectElementContents, selectionIntersectsElement } from "../scopedSelectAll";
import { BackToTopButton } from "../BackToTopButton";
import { scrollBehaviorForMotion } from "../../state/motion";

interface Props {
  source: string;
  /** Dev mode surfaces which detector fired + its confidence. OFF for everyone by default. */
  devMode?: boolean;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  documentPath?: string;
  onOpenPath?: (path: string) => void;
}

export function MarkdownView({ source, devMode = false, registerSearchProvider, documentPath, onOpenPath }: Props) {
  const debouncedSource = useDebouncedValue(source, 150);
  const { blocks, footnotes, headings, headingSlugs } = useMemo(() => {
    const tree = parseToTree(debouncedSource);
    const slugs = buildHeadingSlugs(tree);
    const hs: OutlineHeading[] = tree.children
      .filter((n): n is Heading => n.type === "heading" && (n as Heading).depth <= 3)
      .map((h) => ({ depth: h.depth, text: nodeText(h), id: slugs.get(h) ?? "" }));
    return { blocks: buildBlocks(tree.children), footnotes: collectFootnotes(tree), headings: hs, headingSlugs: slugs };
  }, [debouncedSource]);

  const rootRef = useRef<HTMLDivElement>(null);
  const [matches, setMatches] = useState<TextMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const matchesRef = useRef<TextMatch[]>([]);
  const activeIndexRef = useRef(-1);
  const queryRef = useRef("");

  const scrollToTop = () => {
    rootRef.current?.closest<HTMLElement>("[data-document-scroll]")?.scrollTo({ top: 0, behavior: scrollBehaviorForMotion() });
  };

  useEffect(() => {
    matchesRef.current = matches;
  }, [matches]);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isSelectAllShortcut(event) || isEditableSelectionTarget(event.target)) return;
      const root = rootRef.current;
      if (!root) return;

      const activeElement = document.activeElement;
      const target = event.target instanceof Node ? event.target : null;
      const belongsToPreview =
        (target ? root.contains(target) : false) ||
        activeElement === document.body ||
        activeElement === document.documentElement ||
        selectionIntersectsElement(root);
      if (!belongsToPreview) return;

      event.preventDefault();
      event.stopPropagation();
      selectElementContents(root);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // Register search provider for the preview (read‑only)
  useEffect(() => {
    const runFind = (q: string, options: SearchOptions): SearchResult => {
      queryRef.current = q;
      setQuery(q);
      if (!rootRef.current || !q) {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        setMatches([]);
        setActiveIndex(-1);
        return { count: 0, activeIndex: -1 };
      }
      const nodes = getVisibleTextNodes(rootRef.current);
      const fullText = nodes.map((n) => n.node.nodeValue || "").join("");
      const results = findLiteralMatches(fullText, q, options);
      const idx = results.length > 0 ? 0 : -1;
      matchesRef.current = results;
      activeIndexRef.current = idx;
      setMatches(results);
      setActiveIndex(idx);
      return { count: results.length, activeIndex: idx };
    };
    const stepTo = (raw: number): SearchResult => {
      const n = matchesRef.current.length;
      const next = n ? ((raw % n) + n) % n : -1;
      activeIndexRef.current = next;
      setActiveIndex(next);
      return { count: n, activeIndex: next };
    };
    const provider: SearchProvider = {
      kind: "markdown-preview",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => stepTo(activeIndexRef.current + 1),
      prev: () => stepTo(activeIndexRef.current - 1),
      close: () => {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        queryRef.current = "";
        setMatches([]);
        setActiveIndex(-1);
        setQuery("");
        clearHighlights();
      },
    };
    registerSearchProvider(provider);
    return () => {
      clearHighlights();
      registerSearchProvider(null);
    };
  }, [registerSearchProvider]);

  // Apply highlights whenever matches or activeIndex change
  useEffect(() => {
    if (!rootRef.current) return;
    const nodes = getVisibleTextNodes(rootRef.current);
    const ranges = matches.map((m) => {
      const start = mapOffsetToDOM(nodes, m.start);
      const end = mapOffsetToDOM(nodes, m.end);
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    });
    applyHighlights(ranges, activeIndex);
    return () => clearHighlights();
  }, [matches, activeIndex]);

  return (
    <FootnotesContext.Provider value={footnotes}>
      <HeadingSlugContext.Provider value={headingSlugs}>
      <MarkdownLinkContext.Provider value={{ documentPath, onOpenPath }}>
      <div className="min-h-full overflow-x-hidden">
      <Outline headings={headings} />
      <article ref={rootRef} className="reading mx-auto box-border w-full max-w-[96rem] px-6 py-10 sm:px-8 lg:px-12">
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
      <BackToTopButton onClick={scrollToTop} />
      </div>
      </MarkdownLinkContext.Provider>
      </HeadingSlugContext.Provider>
    </FootnotesContext.Provider>
  );
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
