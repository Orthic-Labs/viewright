// Docked document status bar along the bottom of the document pane: words/chars/reading time
// (click cycles), save state and autosave on the left, document tools (Aa, Info) on the right.
// It is part of the layout — content ends above it and never scrolls underneath. Subscribes to
// the doc's live edit buffer so keystrokes update the count without re-rendering the App shell.
// Only text formats (md, mdx, txt, html, unknown) show counts.
import { memo, useState, type ReactNode } from "react";
import type { LoadedDocument } from "../../documents/types";
import { formatShortcut } from "../../platform";
import { useTabDirty } from "../sidebar/SidebarRow";
import { useEditText } from "../useEditText";

const STATS_FORMATS = new Set<LoadedDocument["format"]>(["md", "mdx", "txt", "html", "unknown"]);

type Mode = "words" | "chars" | "read";
const NEXT_MODE: Record<Mode, Mode> = { words: "chars", chars: "read", read: "words" };

export const DocStatsPill = memo(DocStatsPillImpl);

/** Save state + autosave, shown beside the stats (what 0.1.111's status bar used to say). */
export interface DocSaveStatus {
  dirtyHint: boolean;
  isDirty: (doc: LoadedDocument) => boolean;
  subscribeDirty: (path: string, cb: () => void) => () => void;
  onSave: () => void;
  autoSave: boolean;
  onToggleAutoSave: () => void;
}

function DocStatsPillImpl({
  doc,
  subscribeEdits,
  getEditSnapshot,
  status,
  tools,
}: {
  doc: LoadedDocument;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
  status?: DocSaveStatus;
  /** Document tools (Aa, Info) shown at the bar's right end. */
  tools?: ReactNode;
}) {
  const liveText = useEditText(subscribeEdits, getEditSnapshot, doc.path) ?? doc.content;
  const [mode, setMode] = useState<Mode>("words");
  const dirty = useTabDirty(
    doc,
    status?.dirtyHint ?? false,
    status?.isDirty ?? NEVER_DIRTY,
    status?.subscribeDirty ?? NO_SUBSCRIBE,
  );
  const showStats = STATS_FORMATS.has(doc.format);
  if (!showStats && !status && !tools) return null;

  const trimmed = liveText.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const mins = words ? Math.max(1, Math.round(words / 230)) : 0;
  const label =
    mode === "words"
      ? `${words.toLocaleString()} words`
      : mode === "chars"
        ? `${liveText.length.toLocaleString()} chars`
        : `~${mins} min read`;

  return (
    <div
      className="no-print relative flex h-9 shrink-0 items-center gap-1 whitespace-nowrap border-t border-line bg-[var(--reader-surface)] px-2 font-sans text-xs text-muted tabular-nums"
      data-vr-doc-status
    >
      {showStats && (
        <button
          type="button"
          onClick={() => setMode((m) => NEXT_MODE[m])}
          title="Document statistics — click to cycle words, characters, reading time"
          aria-label={`${label}. Click to cycle document statistics.`}
          className="vr-focus h-6 rounded-full px-2 hover:text-paper"
        >
          {label}
        </button>
      )}
      {status && (
        <>
          {showStats && <span aria-hidden="true" className="h-4 w-px bg-line" />}
          {dirty ? (
            <button
              type="button"
              onClick={status.onSave}
              title={`Save (${formatShortcut("Ctrl+S")})`}
              aria-label="Unsaved changes. Save"
              className="vr-focus flex h-6 items-center gap-1.5 rounded-full px-2 text-paper hover:bg-ink/30"
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-copper" />
              Save
            </button>
          ) : (
            <span className="px-2">Saved</span>
          )}
          <span aria-hidden="true" className="h-4 w-px bg-line" />
          <button
            type="button"
            role="switch"
            aria-checked={status.autoSave}
            onClick={status.onToggleAutoSave}
            title="Save automatically after you pause"
            className="vr-focus flex h-6 items-center gap-1.5 rounded-full px-2 hover:text-paper"
          >
            Autosave
            <span
              aria-hidden="true"
              className={`relative h-3.5 w-6 rounded-full transition-colors ${status.autoSave ? "bg-copper" : "bg-line"}`}
            >
              <span
                className={`absolute top-0.5 h-2.5 w-2.5 rounded-full bg-panel transition-transform ${status.autoSave ? "translate-x-3" : "translate-x-0.5"}`}
              />
            </span>
          </button>
        </>
      )}
      <span className="flex-1" />
      {tools}
    </div>
  );
}

const NEVER_DIRTY = () => false;
const NO_SUBSCRIBE = () => () => {};
