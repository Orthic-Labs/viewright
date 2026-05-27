import { useEffect, useRef, useState, type RefObject } from "react";
import { findLiteralMatches, type TextMatch } from "../searchUtils";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";

export function useTextSearch({
  text,
  textAreaRef,
  readOnly,
  onChange,
  registerSearchProvider,
}: {
  text: string;
  textAreaRef: RefObject<HTMLTextAreaElement>;
  readOnly: boolean;
  onChange: (text: string) => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
}) {
  const [matches, setMatches] = useState<TextMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const textRef = useRef(text);
  const matchesRef = useRef<TextMatch[]>([]);
  const activeIndexRef = useRef(-1);
  const queryRef = useRef("");
  const optionsRef = useRef<SearchOptions>({ matchCase: false, wholeWord: false });

  useEffect(() => {
    textRef.current = text;
  }, [text]);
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
      if (!q) {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        setMatches([]);
        setActiveIndex(-1);
        return { count: 0, activeIndex: -1 };
      }
      const results = findLiteralMatches(textRef.current, q, options);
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
    const setText = (s: string) => {
      textRef.current = s;
      if (textAreaRef.current) textAreaRef.current.value = s;
      onChange(s);
    };
    const provider: SearchProvider = {
      kind: "source",
      canReplace: !readOnly,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => stepTo(activeIndexRef.current + 1),
      prev: () => stepTo(activeIndexRef.current - 1),
      replace: (replacement: string) => {
        const match = matchesRef.current[activeIndexRef.current];
        if (match) {
          const cur = textRef.current;
          setText(cur.slice(0, match.start) + replacement + cur.slice(match.end));
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      replaceAll: (replacement: string) => {
        const matches = findLiteralMatches(textRef.current, queryRef.current, optionsRef.current);
        if (matches.length) {
          let s = textRef.current;
          for (let i = matches.length - 1; i >= 0; i--) s = s.slice(0, matches[i].start) + replacement + s.slice(matches[i].end);
          setText(s);
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      close: () => {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        queryRef.current = "";
        setMatches([]);
        setActiveIndex(-1);
        setQuery("");
      },
    };
    registerSearchProvider(provider);
    return () => registerSearchProvider(null);
  }, [onChange, readOnly, registerSearchProvider, textAreaRef]);

  useEffect(() => {
    if (!textAreaRef.current) return;
    const match = activeIndex >= 0 ? matches[activeIndex] : null;
    if (!match) return;
    textAreaRef.current.focus();
    textAreaRef.current.setSelectionRange(match.start, match.end);
  }, [activeIndex, matches, textAreaRef]);
}
