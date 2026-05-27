import { useEffect, useRef, useState, type RefObject } from "react";
import { findLiteralMatches, getVisibleTextNodes, mapOffsetToDOM, clearHighlights, applyHighlights, type TextMatch } from "../searchUtils";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";

export function useRichTextSearch({
  editorRef,
  registerSearchProvider,
  serialize,
}: {
  editorRef: RefObject<HTMLDivElement | null>;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  serialize: () => void;
}) {
  const [matches, setMatches] = useState<TextMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const matchesRef = useRef<TextMatch[]>([]);
  const activeIndexRef = useRef(-1);
  const queryRef = useRef("");
  const optionsRef = useRef<SearchOptions>({ matchCase: false, wholeWord: false });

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
    const runFind = (q: string, options: SearchOptions): SearchResult => {
      queryRef.current = q;
      optionsRef.current = options;
      setQuery(q);
      if (!editorRef.current || !q) {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        setMatches([]);
        setActiveIndex(-1);
        return { count: 0, activeIndex: -1 };
      }
      const nodes = getVisibleTextNodes(editorRef.current);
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
      kind: "txt",
      canReplace: true,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => stepTo(activeIndexRef.current + 1),
      prev: () => stepTo(activeIndexRef.current - 1),
      replace: (replacement: string) => {
        const index = activeIndexRef.current;
        const match = matchesRef.current[index];
        if (index !== -1 && match && editorRef.current) {
          const nodes = getVisibleTextNodes(editorRef.current);
          const start = mapOffsetToDOM(nodes, match.start);
          const end = mapOffsetToDOM(nodes, match.end);
          const range = document.createRange();
          range.setStart(start.node, start.offset);
          range.setEnd(end.node, end.offset);
          range.deleteContents();
          range.insertNode(document.createTextNode(replacement));
          serialize();
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      replaceAll: (replacement: string) => {
        if (editorRef.current && matchesRef.current.length > 0) {
          const nodes = getVisibleTextNodes(editorRef.current);
          const ranges = matchesRef.current.map((match) => {
            const start = mapOffsetToDOM(nodes, match.start);
            const end = mapOffsetToDOM(nodes, match.end);
            const range = document.createRange();
            range.setStart(start.node, start.offset);
            range.setEnd(end.node, end.offset);
            return range;
          });
          [...ranges].reverse().forEach((range) => {
            range.deleteContents();
            range.insertNode(document.createTextNode(replacement));
          });
          serialize();
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      close: () => {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        queryRef.current = "";
        setMatches([]);
        setActiveIndex(-1);
      },
    };
    registerSearchProvider(provider);
    return () => {
      clearHighlights();
      registerSearchProvider(null);
    };
  }, [editorRef, registerSearchProvider, serialize]);

  useEffect(() => {
    if (!editorRef.current) return;
    const nodes = getVisibleTextNodes(editorRef.current);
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
  }, [activeIndex, editorRef, matches]);
}
