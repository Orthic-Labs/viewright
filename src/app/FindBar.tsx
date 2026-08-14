import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CaretLeft } from "@phosphor-icons/react/dist/icons/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/icons/CaretRight";
import type { SearchOptions, SearchProvider, SearchResult } from "../documents/types";

interface FindBarProps {
  provider: SearchProvider | null;
  onClose: () => void;
  initialReplaceMode?: boolean;
  scope?: "current" | "all";
  onScopeChange?: (scope: "current" | "all") => void;
  canCrossDoc?: boolean;
  placement?: "floating" | "toolbar";
}

const EMPTY: SearchResult = { count: 0, activeIndex: -1 };

// Session-only recent-query history (no localStorage — nothing typed into find outlives the session).
const findHistory: string[] = [];
function rememberQuery(query: string) {
  const value = query.trim();
  if (!value) return;
  const at = findHistory.indexOf(value);
  if (at >= 0) findHistory.splice(at, 1);
  findHistory.unshift(value);
  if (findHistory.length > 12) findHistory.length = 12;
}

function PrevIcon() {
  return <CaretLeft size={14} weight="regular" aria-hidden="true" />;
}

function NextIcon() {
  return <CaretRight size={14} weight="regular" aria-hidden="true" />;
}

export function FindBar({
  provider,
  onClose,
  initialReplaceMode = false,
  scope = "current",
  onScopeChange,
  canCrossDoc = false,
  placement = "floating",
}: FindBarProps) {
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

  // Focus + select the query field the moment the bar opens, so keystrokes after Ctrl+F land in the
  // search box, not the document body. useLayoutEffect (not useEffect) runs synchronously before
  // paint — ahead of editors that re-grab focus via requestAnimationFrame on mount (the CodeMirror
  // source editor's autofocus, ProseMirror). The rAF re-assert reclaims focus if such a competitor's
  // callback still fires after us; it only acts when focus actually drifted off the input.
  useLayoutEffect(() => {
    const input = queryInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
    const raf = requestAnimationFrame(() => {
      if (queryInputRef.current === input && document.activeElement !== input) {
        input.focus();
        input.select();
      }
    });
    return () => cancelAnimationFrame(raf);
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

  // F3 / Shift+F3 (dispatched by the global shortcut when the bar is already open) step the match
  // through the bar itself, so its displayed count/index stays the source of truth. The listener is
  // registered ONCE and reads the latest `step` via a ref (avoids re-subscribing every render).
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    const onStep = (e: Event) => {
      const dir = (e as CustomEvent<{ dir: number }>).detail?.dir;
      void stepRef.current(dir && dir < 0 ? "prev" : "next");
    };
    window.addEventListener("viewright:find-step", onStep);
    return () => window.removeEventListener("viewright:find-step", onStep);
  }, []);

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
      rememberQuery(query);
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
    `vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded border text-[10px] ${
      on
        ? "border-copper/40 bg-copper/20 text-copper-hi"
        : "border-line text-muted hover:bg-panel-2 hover:text-paper"
    }`;

  return (
    <div
      data-vr-find-placement={placement}
      className={`no-print flex max-w-full flex-col gap-1 font-sans text-[11px] select-none ${
        placement === "toolbar"
          ? "w-full min-w-0"
          : "w-fit rounded-lg border border-line bg-panel p-1 shadow-xl"
      }`}
    >
      <div className="flex max-w-full items-center gap-1 overflow-x-auto">
        {canReplace && (
          <button
            type="button"
            onClick={() => setShowReplace(!showReplace)}
            aria-label={showReplace ? "Hide replace field" : "Show replace field"}
            aria-pressed={showReplace}
            className={`vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line text-[10px] hover:text-paper ${
              showReplace
                ? "bg-copper/20 text-copper-hi border-copper/35"
                : "text-muted hover:bg-panel-2"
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
          list="vr-find-history"
          className="vr-focus h-6 w-40 shrink-0 rounded border border-line bg-panel-2 px-2 text-paper placeholder:text-muted-2 focus:border-copper/60 sm:w-48"
        />
        <datalist id="vr-find-history">
          {findHistory.map((q) => (
            <option key={q} value={q} />
          ))}
        </datalist>
        {(showCaseToggle || showWordToggle) && (
          <div className="flex items-center gap-1">
            {showCaseToggle && (
              <button
                type="button"
                onClick={() => setMatchCase((v) => !v)}
                aria-label="Match case"
                aria-pressed={matchCase}
                className={toggleCls(matchCase)}
                title="Match case"
              >
                Aa
              </button>
            )}
            {showWordToggle && (
              <button
                type="button"
                onClick={() => setWholeWord((v) => !v)}
                aria-label="Whole word"
                aria-pressed={wholeWord}
                className={toggleCls(wholeWord)}
                title="Whole word"
              >
                W
              </button>
            )}
          </div>
        )}
        {canCrossDoc && onScopeChange && (
          <button
            type="button"
            onClick={() => onScopeChange(scope === "current" ? "all" : "current")}
            aria-label={scope === "all" ? "Searching all tabs" : "Search this tab only"}
            aria-pressed={scope === "all"}
            className={`${toggleCls(scope === "all")} w-auto px-1.5`}
            title={
              scope === "all"
                ? "Searching all tabs — click to limit to this tab"
                : "Search this tab only — click to search all tabs"
            }
          >
            {scope === "all" ? "all" : "1"}
          </button>
        )}
        <span className="shrink-0 whitespace-nowrap px-1.5 text-center text-muted tabular-nums">
          {result.count > 0 ? `${result.activeIndex + 1} / ${result.count}` : "0 / 0"}
        </span>
        <button
          type="button"
          onClick={() => void step("prev")}
          disabled={result.count === 0}
          aria-label="Previous match"
          title="Previous match"
          className="vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <PrevIcon />
        </button>
        <button
          type="button"
          onClick={() => void step("next")}
          disabled={result.count === 0}
          aria-label="Next match"
          title="Next match"
          className="vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <NextIcon />
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close find"
          title="Close find"
          className="vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-paper"
        >
          ✕
        </button>
      </div>
      {showReplace && canReplace && (
        <div className="flex max-w-full items-center gap-1 overflow-x-auto pl-7">
          <input
            ref={replaceInputRef}
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={handleReplaceKeyDown}
            aria-label="Replace with"
            placeholder="Replace with..."
            className="vr-focus h-6 w-40 shrink-0 rounded border border-line bg-panel-2 px-2 text-paper placeholder:text-muted-2 focus:border-copper/60 sm:w-48"
          />
          <button
            type="button"
            onClick={() => void doReplace()}
            disabled={result.count === 0}
            title="Replace current match"
            className="vr-press vr-focus flex h-6 shrink-0 items-center justify-center rounded border border-line px-2 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={() => void doReplaceAll()}
            disabled={result.count === 0}
            title="Replace all matches"
            className="vr-press vr-focus flex h-6 shrink-0 items-center justify-center rounded border border-line px-2 text-muted hover:bg-panel-2 hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  );
}
