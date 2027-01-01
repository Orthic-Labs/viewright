import { CaretDown } from "@phosphor-icons/react/dist/icons/CaretDown";
import { CaretUp } from "@phosphor-icons/react/dist/icons/CaretUp";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { Swap } from "@phosphor-icons/react/dist/icons/Swap";
import { useFindBarModel, type FindBarProps } from "@rightkit/document-workspace";

function PrevIcon() {
  return <CaretUp size={14} weight="regular" aria-hidden="true" />;
}

function NextIcon() {
  return <CaretDown size={14} weight="regular" aria-hidden="true" />;
}

export function FindBar({
  provider,
  onClose,
  initialReplaceMode,
  scope = "current",
  onScopeChange,
  canCrossDoc = false,
  placement = "floating",
}: FindBarProps) {
  const {
    query,
    setQuery,
    replaceText,
    setReplaceText,
    result,
    showReplace,
    setShowReplace,
    matchCase,
    setMatchCase,
    wholeWord,
    setWholeWord,
    regex,
    setRegex,
    queryInputRef,
    replaceInputRef,
    canReplace,
    showCaseToggle,
    showWordToggle,
    showRegexToggle,
    regexProblem,
    regexInvalid,
    findHistory,
    step,
    doReplace,
    doReplaceAll,
    handleQueryKeyDown,
    handleReplaceKeyDown,
  } = useFindBarModel({ provider, onClose, initialReplaceMode });

  const resultStatus =
    regexInvalid
      ? regexProblem === "invalid"
        ? "Invalid regular expression"
        : "This pattern could take too long to search"
      : result.count > 0
      ? `Match ${result.activeIndex + 1} of ${result.count}`
      : query.trim()
        ? "No matches"
        : "No search results";

  // Shared inner field: rounded capsule on the recessed ink surface, copper hairline while any
  // control inside is focused.
  const fieldCls =
    "flex h-8 min-w-[120px] flex-1 basis-[160px] items-center gap-2 rounded-lg border border-line bg-panel pl-3 pr-2 transition-colors focus-within:border-copper/60";
  // The input keeps a visible keyboard focus ring; the copper-hi tone is the one used for active text here.
  const inputCls =
    "min-w-0 flex-1 bg-transparent text-chrome-md text-paper placeholder:text-muted-2 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-(--rk-focus)";
  const iconBtnCls = (on: boolean, disabled = false) =>
    `vr-press vr-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-chrome-xs ${
      on
        ? "bg-copper/[0.14] text-copper-hi ring-1 ring-inset ring-copper"
        : disabled
          ? "text-vr-disabled"
          : "text-muted hover:bg-ink/40 hover:text-paper"
    }`;
  const pillBtnCls =
    "vr-press vr-focus flex h-8 shrink-0 items-center justify-center rounded-full px-3 text-chrome-sm font-medium";

  return (
    <div
      data-vr-find-placement={placement}
      role="search"
      aria-label="Find in document"
      className="no-print relative flex w-full max-w-full flex-col gap-2 font-sans text-chrome-md select-none"
    >
      <div className="vr-capsule min-h-11 flex-wrap gap-1 px-1.5 py-1">
        <div className={`${fieldCls}${regexInvalid ? " !border-red-500/70" : ""}`}>
          <MagnifyingGlass
            size={14}
            weight="regular"
            aria-hidden="true"
            className="shrink-0 text-muted-2"
          />
          <input
            ref={queryInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleQueryKeyDown}
            aria-label="Find text"
            aria-invalid={regexInvalid}
            placeholder="Find..."
            list="vr-find-history"
            className={inputCls}
          />
          <datalist id="vr-find-history">
            {findHistory.map((q) => (
              <option key={q} value={q} />
            ))}
          </datalist>
          <span className="shrink-0 whitespace-nowrap pl-1 text-chrome-xs text-muted tabular-nums">
            {regexInvalid
              ? regexProblem === "invalid"
                ? "Invalid"
                : "Too complex"
              : result.count > 0
                ? `${result.activeIndex + 1} / ${result.count}`
                : "0 / 0"}
          </span>
        </div>
        {(showCaseToggle || showWordToggle || showRegexToggle) && (
          <div className="flex shrink-0 items-center gap-0.5">
            {showCaseToggle && (
              <button
                type="button"
                onClick={() => setMatchCase((v) => !v)}
                aria-label="Match case"
                aria-pressed={matchCase}
                className={iconBtnCls(matchCase)}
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
                className={iconBtnCls(wholeWord)}
                title="Whole word"
              >
                W
              </button>
            )}
            {showRegexToggle && (
              <button
                type="button"
                onClick={() => setRegex((v) => !v)}
                aria-label="Regex"
                aria-pressed={regex}
                aria-keyshortcuts="Alt+R"
                className={iconBtnCls(regex)}
                title="Regular expression (Alt+R)"
              >
                .*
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
            className={`${iconBtnCls(scope === "all")} w-auto px-2 text-chrome-xs`}
            title={
              scope === "all"
                ? "Searching all tabs — click to limit to this tab"
                : "Search this tab only — click to search all tabs"
            }
          >
            {scope === "all" ? "all" : "1"}
          </button>
        )}
        <button
          type="button"
          onClick={() => void step("prev")}
          disabled={result.count === 0}
          aria-label="Previous match"
          title="Previous match"
          className={iconBtnCls(false, result.count === 0)}
        >
          <PrevIcon />
        </button>
        <button
          type="button"
          onClick={() => void step("next")}
          disabled={result.count === 0}
          aria-label="Next match"
          title="Next match"
          className={iconBtnCls(false, result.count === 0)}
        >
          <NextIcon />
        </button>
        {canReplace && (
          <button
            type="button"
            onClick={() => setShowReplace((v) => !v)}
            aria-pressed={showReplace}
            aria-expanded={showReplace}
            title={showReplace ? "Hide replace field" : "Show replace field"}
            className={`${pillBtnCls} ${showReplace ? "bg-copper/[0.14] text-copper-hi" : "text-muted hover:bg-ink/40 hover:text-paper"}`}
          >
            Replace
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          title="Close find"
          className={`${pillBtnCls} text-paper/85 hover:bg-ink/40 hover:text-paper`}
        >
          Done
        </button>
      </div>
      {showReplace && canReplace && (
        <div
          data-vr-find-replace-row=""
          className="vr-capsule min-h-11 flex-wrap gap-1 px-1.5 py-1"
        >
          <div className={fieldCls}>
            <Swap size={14} weight="regular" aria-hidden="true" className="shrink-0 text-muted-2" />
            <input
              ref={replaceInputRef}
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              onKeyDown={handleReplaceKeyDown}
              aria-label="Replace with"
              placeholder="Replace with..."
              className={inputCls}
            />
          </div>
          <button
            type="button"
            onClick={() => void doReplace()}
            disabled={result.count === 0}
            title="Replace current match"
            className={`${pillBtnCls} text-muted hover:bg-ink/40 hover:text-paper disabled:text-vr-disabled disabled:hover:bg-transparent`}
          >
            Replace
          </button>
          <button
            type="button"
            onClick={() => void doReplaceAll()}
            disabled={result.count === 0}
            title="Replace all matches"
            className={`${pillBtnCls} bg-copper text-white hover:bg-copper/90 disabled:bg-panel-2 disabled:text-vr-disabled`}
          >
            All
          </button>
        </div>
      )}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {resultStatus}
      </span>
    </div>
  );
}
