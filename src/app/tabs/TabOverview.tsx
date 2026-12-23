// Tab overview — the ⌘⇧A popover that drops out of the titlebar tab strip's right-edge
// button (brief Part A item 8; visual spec docs/design/viewright-tabs-explorer.html `.pop`).
// Built on the sidebar's shared Popover (glass panel, Escape + click-outside dismiss, and
// focus restore to the element that opened it). Top→bottom: search field (focused on open),
// type chips with counts, a scrollable list of matching tabs, and a footer with "N of M tabs"
// plus a bulk Close that only appears while a filter or search is active.
import { memo, type ReactNode, type RefObject } from "react";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { isUntitled } from "@rightkit/document-core/documents/types";
import {
  FileTypeIcon,
  pathFolder,
  tabLocation,
  useTabDirty,
  useTabOverviewModel,
  type TabTypeGroupId,
} from "@rightkit/document-workspace";
import { LiveTitle } from "../LiveTitle";
import { Popover } from "../sidebar/SidebarPrimitives";

const TYPE_LABELS: Record<TabTypeGroupId, string> = {
  all: "All",
  pdf: "PDF",
  md: "Markdown",
  docx: "Word",
  image: "Images",
  html: "HTML",
  txt: "Text",
};

/** [singular, plural] nouns for the bulk-close label — "Close 8 PDFs", "Close 3 Word
 *  documents", "Close 5 tabs" when only a search is narrowing the set. */
const TYPE_NOUNS: Record<TabTypeGroupId, [string, string]> = {
  all: ["tab", "tabs"],
  pdf: ["PDF", "PDFs"],
  md: ["Markdown file", "Markdown files"],
  docx: ["Word document", "Word documents"],
  image: ["image", "images"],
  html: ["HTML file", "HTML files"],
  txt: ["text file", "text files"],
};

export interface TabOverviewProps {
  docs: LoadedDocument[];
  activePath: string | null;
  titleFor: (doc: LoadedDocument) => string;
  isDirty: (doc: LoadedDocument) => boolean;
  dirtyPaths: ReadonlySet<string>;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
  computeTitle?: (doc: LoadedDocument) => string;
  onActivate: (path: string) => void;
  /** Bulk close for the footer action (integrator wires closeMany — dirty docs route
   *  through the Save-All/Discard-All chooser upstream). */
  onClosePaths: (paths: string[]) => void;
  onClose: () => void;
  /** Overview toggle button — Popover already restores focus to its opener, so this is a
   *  fallback only (e.g. the button unmounted between open and close). */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

export const TabOverview = memo(TabOverviewImpl);

function TabOverviewImpl({
  docs,
  activePath,
  titleFor,
  isDirty,
  dirtyPaths,
  subscribeDirty,
  subscribeEdits,
  getEditSnapshot,
  computeTitle,
  onActivate,
  onClosePaths,
  onClose,
  returnFocusRef,
}: TabOverviewProps) {
  const {
    inputRef,
    listRef,
    query,
    setQuery,
    typeGroup,
    setTypeGroup,
    chips,
    shown,
    onKeyDown,
    activate,
    closeShown,
    filterActive,
    dirtyShown,
  } = useTabOverviewModel({
    docs,
    titleFor,
    isDirty,
    dirtyPaths,
    onActivate,
    onClosePaths,
    onClose,
    returnFocusRef,
  });

  // "Close 8 PDFs" / "Close 3 Word documents" / "Close 5 tabs" (search-only).
  const noun = TYPE_NOUNS[typeGroup][shown.length === 1 ? 0 : 1];

  return (
    <Popover onClose={onClose} className="vr-ov-pop" role="dialog" ariaModal={false} ariaLabel="Open tabs">
      <input
        ref={inputRef}
        className="vr-ov-q vr-focus"
        placeholder="Search open tabs"
        aria-label="Search open tabs"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="vr-ov-chips" role="group" aria-label="Filter by type">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="vr-ov-chip vr-press vr-focus"
            aria-pressed={typeGroup === chip.id}
            onClick={() => setTypeGroup(chip.id)}
          >
            {TYPE_LABELS[chip.id]} {chip.count}
          </button>
        ))}
      </div>
      <div ref={listRef} className="vr-ov-list" onKeyDown={onKeyDown}>
        {shown.length === 0 ? (
          <div className="vr-ov-empty">No open tabs match</div>
        ) : (
          shown.map((doc) => (
            <OverviewRow
              key={doc.tabKey ?? doc.path}
              doc={doc}
              title={titleFor(doc)}
              titleNode={
                computeTitle && isUntitled(doc.path) ? (
                  <LiveTitle
                    doc={doc}
                    compute={computeTitle}
                    subscribeEdits={subscribeEdits}
                    getEditSnapshot={getEditSnapshot}
                  />
                ) : undefined
              }
              isDirty={isDirty}
              dirtyHint={dirtyPaths.has(doc.path)}
              subscribeDirty={subscribeDirty}
              active={doc.path === activePath}
              onActivate={activate}
            />
          ))
        )}
      </div>
      <div className="vr-ov-foot">
        <span className="vr-ov-sum">
          {shown.length} of {docs.length} {docs.length === 1 ? "tab" : "tabs"}
        </span>
        {filterActive && shown.length > 0 && (
          <button type="button" className="vr-ov-close vr-press vr-focus" onClick={closeShown}>
            Close {shown.length} {noun}
            {dirtyShown > 0 ? ` · ${dirtyShown} unsaved, will ask` : ""}
          </button>
        )}
      </div>
    </Popover>
  );
}

const OverviewRow = memo(OverviewRowImpl);

function OverviewRowImpl({
  doc,
  title,
  titleNode,
  isDirty,
  dirtyHint,
  subscribeDirty,
  active,
  onActivate,
}: {
  doc: LoadedDocument;
  title: string;
  titleNode?: ReactNode;
  isDirty: (doc: LoadedDocument) => boolean;
  dirtyHint: boolean;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  active: boolean;
  onActivate: (path: string) => void;
}) {
  const dirty = useTabDirty(doc, dirtyHint, isDirty, subscribeDirty);
  const displayPath = tabLocation(doc);
  const folder = isUntitled(doc.path) ? "Unsaved buffer" : pathFolder(displayPath);
  return (
    <button
      type="button"
      data-vr-ov-row
      className={`vr-ov-row${active ? " vr-ov-row-active" : ""}`}
      data-active={active || undefined}
      title={displayPath}
      aria-current={active || undefined}
      aria-label={`${title}${dirty ? " — Unsaved edits" : ""}`}
      onClick={() => onActivate(doc.path)}
    >
      <span className="vr-ov-row-ficon" aria-hidden="true">
        <FileTypeIcon format={doc.format} path={doc.path} size={20} />
      </span>
      <span className="vr-ov-row-text">
        <span className="vr-ov-row-name">{titleNode ?? title}</span>
        <span className="vr-ov-row-meta">{folder}</span>
      </span>
      {dirty && <span className="vr-ov-row-unsaved">● Unsaved</span>}
    </button>
  );
}
