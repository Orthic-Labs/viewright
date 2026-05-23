import { useEffect, useRef, useState } from "react";
import type { SearchProvider } from "../documents/types";

interface FindBarProps {
  provider: SearchProvider | null;
  onClose: () => void;
  initialReplaceMode?: boolean;
}

export function FindBar({ provider, onClose, initialReplaceMode = false }: FindBarProps) {
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [matchCount, setMatchCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [showReplace, setShowReplace] = useState(initialReplaceMode);

  const queryInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  // Focus input on mount
  useEffect(() => {
    queryInputRef.current?.focus();
    queryInputRef.current?.select();
  }, []);

  // Update showReplace if initialReplaceMode changes or is enabled, and provider supports replace
  useEffect(() => {
    if (initialReplaceMode && provider?.canReplace) {
      setShowReplace(true);
    }
  }, [initialReplaceMode, provider]);

  // Escape key listener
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

  // Run find when query or provider changes. Non-empty queries are debounced so that searching a
  // large document (and, for PDF, scrolling to the first match) happens once typing settles rather
  // than on every keystroke — otherwise the page jumps to the active match on each letter. Clearing
  // the query runs immediately so highlights vanish without lag.
  useEffect(() => {
    if (!provider) return;

    let isCurrent = true;
    const runFind = async () => {
      if (!query) {
        await provider.find("");
        if (isCurrent) {
          setMatchCount(0);
          setActiveIndex(-1);
        }
        return;
      }

      const res = await provider.find(query);
      if (isCurrent) {
        setMatchCount(res.count);
        setActiveIndex(res.count > 0 ? 0 : -1);
      }
    };

    if (!query) {
      runFind();
      return () => {
        isCurrent = false;
      };
    }
    const t = setTimeout(runFind, 180);
    return () => {
      isCurrent = false;
      clearTimeout(t);
    };
  }, [query, provider]);

  const handleNext = () => {
    if (!provider || matchCount === 0) return;
    provider.next();
    setActiveIndex((prev) => (prev + 1) % matchCount);
  };

  const handlePrev = () => {
    if (!provider || matchCount === 0) return;
    provider.prev();
    setActiveIndex((prev) => (prev - 1 + matchCount) % matchCount);
  };

  const handleReplace = () => {
    if (!provider || !provider.replace) return;
    provider.replace(replaceText);
    // Refind after replace to update matches
    provider.find(query).then((res) => {
      setMatchCount(res.count);
      setActiveIndex(res.count > 0 ? Math.min(activeIndex, res.count - 1) : -1);
    });
  };

  const handleReplaceAll = () => {
    if (!provider || !provider.replaceAll) return;
    provider.replaceAll(replaceText);
    // Refind
    provider.find(query).then((res) => {
      setMatchCount(res.count);
      setActiveIndex(-1);
    });
  };

  const handleQueryKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) {
        handlePrev();
      } else {
        handleNext();
      }
    }
  };

  const handleReplaceKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleReplace();
    }
  };

  return (
    <div className="no-print rounded-lg border border-line bg-panel p-2 flex flex-col gap-2 shadow-xl text-xs font-mono select-none">
      <div className="flex items-center gap-2">
        {provider?.canReplace && (
          <button
            onClick={() => setShowReplace(!showReplace)}
            className={`flex h-6 w-6 items-center justify-center rounded border border-line transition-colors hover:text-paper ${
              showReplace ? "bg-copper/20 text-copper-hi border-copper/35" : "text-muted hover:bg-panel-2"
            }`}
            title="Toggle Replace"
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
          placeholder="Find..."
          className="h-6 w-64 rounded border border-line bg-panel-2 px-2 text-paper outline-none focus:border-copper/60"
        />
        <span className="text-muted w-16 text-center">
          {matchCount > 0 ? `${activeIndex + 1} / ${matchCount}` : "0 / 0"}
        </span>
        <button
          onClick={handlePrev}
          disabled={matchCount === 0}
          className="flex h-6 px-2 items-center justify-center rounded border border-line text-muted hover:text-paper hover:bg-panel-2 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Previous
        </button>
        <button
          onClick={handleNext}
          disabled={matchCount === 0}
          className="flex h-6 px-2 items-center justify-center rounded border border-line text-muted hover:text-paper hover:bg-panel-2 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Next
        </button>
        <div className="flex-1" />
        <button
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded text-muted hover:text-paper hover:bg-panel-2"
        >
          ✕
        </button>
      </div>
      {showReplace && provider?.canReplace && (
        <div className="flex items-center gap-2 pl-8">
          <input
            ref={replaceInputRef}
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={handleReplaceKeyDown}
            placeholder="Replace with..."
            className="h-6 w-64 rounded border border-line bg-panel-2 px-2 text-paper outline-none focus:border-copper/60"
          />
          <button
            onClick={handleReplace}
            disabled={matchCount === 0}
            className="flex h-6 px-2 items-center justify-center rounded border border-line text-muted hover:text-paper hover:bg-panel-2 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace
          </button>
          <button
            onClick={handleReplaceAll}
            disabled={matchCount === 0}
            className="flex h-6 px-2 items-center justify-center rounded border border-line text-muted hover:text-paper hover:bg-panel-2 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  );
}
