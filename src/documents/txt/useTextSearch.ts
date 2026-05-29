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
  // Hold onChange in a ref so the provider object below is created ONCE and is NOT re-registered when
  // the caller passes a new onChange identity each render (App wraps onTxtChange in an inline arrow).
  // Re-registering every render churned the app's searchProvider and broke find — drawer-open source
  // find showed 0/0. The provider reads onChangeRef.current at call time instead.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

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
      onChangeRef.current(s);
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
    // NOTE: onChange is intentionally NOT a dep — it's read via onChangeRef so the provider is stable
    // (a new onChange each render must not re-register it; that churn broke find). readOnly is stable
    // per editor instance.
  }, [readOnly, registerSearchProvider, textAreaRef]);

  useEffect(() => {
    const ta = textAreaRef.current;
    if (!ta) return;
    const match = activeIndex >= 0 ? matches[activeIndex] : null;
    if (!match) return;
    // Scroll the active match into view WITHOUT focusing the textarea. Focusing would steal focus from
    // the FindBar input and break find-as-you-type; but an UNfocused textarea also won't render its own
    // selection (it looks like nothing was found). So the match is shown by the highlight overlay the
    // editor paints behind the textarea — here we only scroll it into view (approximate line math).
    const lineHeight = parseInt(getComputedStyle(ta).lineHeight, 10) || 18;
    const lineTop = (ta.value.slice(0, match.start).match(/\n/g)?.length ?? 0) * lineHeight;
    if (lineTop < ta.scrollTop || lineTop > ta.scrollTop + ta.clientHeight - lineHeight) {
      ta.scrollTop = Math.max(0, lineTop - ta.clientHeight / 2);
    }
  }, [activeIndex, matches, textAreaRef]);

  // Exposed so the editor can paint a highlight overlay (an unfocused textarea can't show its selection).
  return { matches, activeIndex, query };
}
