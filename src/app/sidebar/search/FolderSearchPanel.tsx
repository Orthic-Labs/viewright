import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import {
  fileNameOf,
  folderSearchSkipNote,
  folderSearchSummary,
  splitHighlight,
  useFolderSearchPanelModel,
  type FolderSearchOptions,
} from "@rightkit/document-workspace";

export interface FolderSearchPanelProps {
  /** The folder open in the sidebar, as the host spells it. */
  folderPath: string;
  /** Open the file at the line and show the match, using the app's find or go-to-line path. */
  onOpenMatch: (path: string, line: number, query: string, options: FolderSearchOptions) => void;
}

const inputClass =
  "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-panel pl-3 pr-2 transition-colors focus-within:border-copper/60";
const fieldClass =
  "min-w-0 flex-1 bg-transparent text-chrome-md text-paper placeholder:text-muted-2 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-copper-hi";
const buttonClass =
  "h-8 shrink-0 rounded-lg border border-line bg-panel px-3 text-chrome-md text-paper transition-colors hover:border-copper/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-copper-hi disabled:opacity-50";
const toggleClass = (pressed: boolean) =>
  `${buttonClass} ${pressed ? "border-copper text-copper-hi" : ""}`;

/**
 * Search the text inside every text file of the open folder. Results stream in by batch and are
 * grouped by file. Up and Down move through the matches, Enter opens the active one, and Stop ends
 * the search. Only text formats are read; PDF and Word files are never searched.
 */
export function FolderSearchPanel({ folderPath, onOpenMatch }: FolderSearchPanelProps) {
  const {
    idPrefix,
    queryText,
    setQueryText,
    options,
    setOptions,
    state,
    activeIndex,
    setActiveIndex,
    activeRow,
    running,
    optionId,
    startSearch,
    stopSearch,
    openRow,
    onQueryKeyDown,
    onResultsKeyDown,
  } = useFolderSearchPanelModel({
    folderPath,
    onOpenMatch,
    emptyQueryMessage: "Type some text to search for.",
  });

  const skipNote = state.status === "idle" ? "" : folderSearchSkipNote(state.stats);
  const showSummary = state.status !== "idle" && state.status !== "error";
  let runningRow = 0;

  return (
    <section aria-label="Search text in this folder" className="flex flex-col gap-2 px-2 pb-2">
      <p className="text-chrome-md text-muted-2">
        Searches every text file in this folder and its subfolders. PDF and Word files are not searched.
      </p>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void startSearch();
        }}
      >
        <label htmlFor={`${idPrefix}-query`} className="sr-only">
          Text to find in this folder
        </label>
        <div className={inputClass}>
          <MagnifyingGlass aria-hidden="true" className="shrink-0 text-muted-2" size={14} />
          <input
            id={`${idPrefix}-query`}
            type="text"
            value={queryText}
            placeholder="Find text in files"
            autoComplete="off"
            spellCheck={false}
            className={fieldClass}
            onChange={(event) => setQueryText(event.target.value)}
            onKeyDown={onQueryKeyDown}
            aria-describedby={`${idPrefix}-status ${idPrefix}-error`}
          />
        </div>
        {running ? (
          <button
            type="button"
            className={buttonClass}
            onClick={() => void stopSearch()}
            disabled={state.status === "stopping"}
          >
            Stop search
          </button>
        ) : (
          <button type="submit" className={buttonClass} disabled={queryText.length === 0}>
            Search
          </button>
        )}
      </form>
      {state.status === "error" && state.error ? (
        <p id={`${idPrefix}-error`} role="alert" className="text-chrome-md text-copper-hi">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Search options">
        <button
          type="button"
          aria-pressed={options.matchCase}
          className={toggleClass(options.matchCase)}
          onClick={() => setOptions((o) => ({ ...o, matchCase: !o.matchCase }))}
        >
          Match case
        </button>
        <button
          type="button"
          aria-pressed={options.wholeWord}
          className={toggleClass(options.wholeWord)}
          onClick={() => setOptions((o) => ({ ...o, wholeWord: !o.wholeWord }))}
        >
          Whole word
        </button>
        <button
          type="button"
          aria-pressed={options.pattern}
          className={toggleClass(options.pattern)}
          onClick={() => setOptions((o) => ({ ...o, pattern: !o.pattern }))}
        >
          Pattern (regular expression)
        </button>
      </div>
      <p id={`${idPrefix}-status`} role="status" aria-live="polite" className="text-chrome-md text-muted-2">
        {showSummary ? folderSearchSummary(state) : null}
        {skipNote ? ` ${skipNote}` : null}
      </p>
      {state.hits.length > 0 ? (
        <div
          id={`${idPrefix}-results`}
          role="listbox"
          tabIndex={0}
          aria-label="Search results"
          aria-activedescendant={activeRow ? optionId(activeIndex) : undefined}
          onKeyDown={onResultsKeyDown}
          className="max-h-[60vh] overflow-y-auto rounded-lg border border-line focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-copper-hi"
        >
          {state.hits.map((hit) => {
            const name = fileNameOf(hit.path);
            return (
              <div key={hit.path} role="group" aria-label={name}>
                <div className="truncate px-2 pb-1 pt-2 text-chrome-md text-paper" title={hit.path}>
                  {name}
                  <span className="ml-2 text-muted-2">{hit.matches.length}</span>
                </div>
                {hit.matches.map((match) => {
                  const index = runningRow;
                  runningRow += 1;
                  const parts = splitHighlight(match);
                  const active = index === activeIndex;
                  return (
                    <div
                      key={`${hit.path}:${match.line}:${match.start}:${index}`}
                      id={optionId(index)}
                      role="option"
                      aria-selected={active}
                      className={`flex cursor-pointer gap-2 px-2 py-1 text-chrome-md ${active ? "bg-panel text-paper" : "text-muted-2"}`}
                      onClick={() => {
                        setActiveIndex(index);
                        openRow(index);
                      }}
                    >
                      <span className="w-10 shrink-0 text-right tabular-nums text-muted-2">
                        {match.line}
                      </span>
                      <span className="min-w-0 truncate">
                        {parts.before}
                        <mark className="rounded-sm bg-copper/25 text-paper">{parts.marked}</mark>
                        {parts.after}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
