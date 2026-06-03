import { useEffect, useRef, useState } from "react";
import type { SearchOptions, SearchProvider, SearchResult } from "../documents/types";

interface FindBarProps {
  provider: SearchProvider | null;
  onClose: () => void;
  initialReplaceMode?: boolean;
}

const EMPTY: SearchResult = { count: 0, activeIndex: -1 };

export function FindBar({ provider, onClose, initialReplaceMode = false }: FindBarProps) {
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [result, setResult] = useState<SearchResult>(EMPTY); // provider-owned count + activeIndex
  const [showReplace, setShowReplace] = useState(initialReplaceMode);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);

  const queryInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const canReplace = !!provider?.canReplace;
  const showCaseToggle = !!provider?.supportsMatchCase;
  const showWordToggle = !!provider?.supportsWholeWord;

  useEffect(() => {
    queryInputRef.current?.focus();
    queryInputRef.current?.select();
  }, []);

  useEffect(() => {
    if (initialReplaceMode && provider?.canReplace) setShowReplace(true);
  }, [initialReplaceMode, provider]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Run find when the query or the options change. Provider returns the authoritative
  // {count, activeIndex}; we never compute the active index locally. Non-empty queries are
  // debounced so large docs (and PDF page extraction / DOCX scans) don't run on every keystroke.
  useEffect(() => {
    if (!provider) return;
    let current = true;
    const opts: SearchOptions = { matchCase, wholeWord };
    const run = async () => {
      const res = await provider.find(query, opts);
      if (current) setResult(query ? res : EMPTY);
    };
    if (!query) {
      void run();
      return () => {
        current = false;
      };
    }
    const t = setTimeout(run, 180);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [query, provider, matchCase, wholeWord]);

  const step = async (dir: "next" | "prev") => {
    if (!provider || result.count === 0) return;
    setResult(await (dir === "next" ? provider.next() : provider.prev()));
  };

  const doReplace = async () => {
    if (!provider?.replace) return;
    setResult(await provider.replace(replaceText));
  };
  const doReplaceAll = async () => {
    if (!provider?.replaceAll) return;
    setResult(await provider.replaceAll(replaceText));
  };

  const handleQueryKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void step(e.shiftKey ? "prev" : "next");
    }
  };
  const handleReplaceKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void doReplace();
    }
  };

  const toggleCls = (on: boolean) =>
    `vr-press vr-focus flex h-8 w-8 items-center justify-center rounded border text-[11px] ${
      on ? "border-copper/40 bg-copper/20 text-copper-hi" : "border-line text-muted hover:bg-panel-2 hover:text-paper"
    }`;

  return (
    <div className="no-print flex flex-col gap-2 rounded-lg border border-line bg-panel p-2 font-mono text-xs shadow-xl select-none">
      <div className="flex items-center gap-2">
        {canReplace && (
          <button
            onClick={() => setShowReplace(!showReplace)}
            aria-label={showReplace ? "Hide replace field" : "Show replace field"}
            aria-pressed={showReplace}
            className={`vr-press vr-focus flex h-8 w-8 items-center justify-center rounded border border-line hover:text-paper ${
              showReplace ? "bg-copper/20 text-copper-hi border-copper/35" : "text-muted hover:bg-panel-2"
            }`}
            title={showReplace ? "Hide replace field" : "Show replace field"}
          >
            {showReplace ? "▼" : "▶"}
          </button>
        )}
        <input
          ref={queryInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleQueryKeyDown}
          aria-label="Find text"
          placeholder="Find..."
          className="vr-focus h-8 w-64 rounded border border-line bg-panel-2 px-2 text-paper placeholder:text-muted-2 focus:border-copper/60"
        />
        {(showCaseToggle || showWordToggle) && (
          <div className="flex items-center gap-1">
            {showCaseToggle && (
              <button onClick={() => setMatchCase((v) => !v)} aria-label="Match case" aria-pressed={matchCase} className={toggleCls(matchCase)} title="Match case">Aa</button>
            )}
            {showWordToggle && (
              <button onClick={() => setWholeWord((v) => !v)} aria-label="Whole word" aria-pressed={wholeWord} className={toggleCls(wholeWord)} title="Whole word">W</button>
            )}
          </div>
        )}
        <span className="w-16 text-center text-muted tabular-nums">
          {result.count > 0 ? `${result.activeIndex + 1} / ${result.count}` : "0 / 0"}
        </span>
        <button
          onClick={() => void step("prev")}
          disabled={result.count === 0}
          title="Previous match"
          className="vr-press vr-focus flex h-8 items-center justify-center rounded border border-line px-3 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Previous
        </button>
        <button
          onClick={() => void step("next")}
          disabled={result.count === 0}
          title="Next match"
          className="vr-press vr-focus flex h-8 items-center justify-center rounded border border-line px-3 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Next
        </button>
        <div className="flex-1" />
        <button onClick={onClose} aria-label="Close find" title="Close find" className="vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-paper">
          ✕
        </button>
      </div>
      {showReplace && canReplace && (
        <div className="flex items-center gap-2 pl-8">
          <input
            ref={replaceInputRef}
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={handleReplaceKeyDown}
            aria-label="Replace with"
            placeholder="Replace with..."
            className="vr-focus h-8 w-64 rounded border border-line bg-panel-2 px-2 text-paper placeholder:text-muted-2 focus:border-copper/60"
          />
          <button
            onClick={() => void doReplace()}
            disabled={result.count === 0}
            title="Replace current match"
            className="vr-press vr-focus flex h-8 items-center justify-center rounded border border-line px-3 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace
          </button>
          <button
            onClick={() => void doReplaceAll()}
            disabled={result.count === 0}
            title="Replace all matches"
            className="vr-press vr-focus flex h-8 items-center justify-center rounded border border-line px-3 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  );
}
