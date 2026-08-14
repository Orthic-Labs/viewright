import type { EditorView } from "prosemirror-view";
import type { Command } from "prosemirror-state";
import {
  getMarkdownTableContext,
  getMarkdownTableSourceRange,
  markdownTableAddColumnAfter,
  markdownTableAddColumnBefore,
  markdownTableAddRowAfter,
  markdownTableAddRowBefore,
  markdownTableDelete,
  markdownTableDeleteColumn,
  markdownTableDeleteRow,
  setMarkdownTableAlignment,
  type MarkdownTableContext,
} from "./markdownTableCommands";

export interface MarkdownTableControlsProps {
  readonly view: EditorView | null;
  readonly context: MarkdownTableContext | null;
  readonly onCommand?: () => void;
  readonly onRevealSource?: (range: { from: number; to: number }) => void;
}

interface TableControlButtonProps {
  readonly label: string;
  readonly testId: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

/** Compact contextual commands for ordinary, structurally editable Markdown tables. */
export function MarkdownTableControls({
  view,
  context,
  onCommand,
  onRevealSource,
}: MarkdownTableControlsProps) {
  if (!view || !context) return null;
  const sourceRange = getMarkdownTableSourceRange(view.state);

  const run = (command: Command) => {
    if (!command(view.state, view.dispatch)) return;
    view.focus();
    onCommand?.();
  };

  return (
    <div
      role="toolbar"
      aria-label="Table controls"
      data-testid="markdown-table-controls"
      className="flex flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1"
    >
      <span className="mr-1 font-sans text-[10px] uppercase tracking-[0.14em] text-muted-2">
        Table {context.rows}×{context.columns}
      </span>
      <TableControlButton
        label="Open table source"
        testId="md-table-source"
        disabled={!sourceRange || !onRevealSource}
        onClick={() => {
          if (sourceRange) onRevealSource?.(sourceRange);
        }}
      />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <TableControlButton
        label="Insert row above"
        testId="md-table-add-row-before"
        onClick={() => run(markdownTableAddRowBefore)}
        disabled={!context.canAddRow}
      />
      <TableControlButton
        label="Insert row below"
        testId="md-table-add-row-after"
        onClick={() => run(markdownTableAddRowAfter)}
        disabled={!context.canAddRow}
      />
      <TableControlButton
        label="Delete row"
        testId="md-table-delete-row"
        onClick={() => run(markdownTableDeleteRow)}
        disabled={!context.canDeleteRow}
      />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <TableControlButton
        label="Insert column before"
        testId="md-table-add-column-before"
        onClick={() => run(markdownTableAddColumnBefore)}
        disabled={!context.canAddColumn}
      />
      <TableControlButton
        label="Insert column after"
        testId="md-table-add-column-after"
        onClick={() => run(markdownTableAddColumnAfter)}
        disabled={!context.canAddColumn}
      />
      <TableControlButton
        label="Delete column"
        testId="md-table-delete-column"
        onClick={() => run(markdownTableDeleteColumn)}
        disabled={!context.canDeleteColumn}
      />
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      {(["left", "center", "right"] as const).map((alignment) => (
        <TableControlButton
          key={alignment}
          label={`Align ${alignment}`}
          testId={`md-table-align-${alignment}`}
          onClick={() => run(setMarkdownTableAlignment(alignment))}
        />
      ))}
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <TableControlButton
        label="Delete table"
        testId="md-table-delete"
        onClick={() => run(markdownTableDelete)}
      />
    </div>
  );
}

function TableControlButton({ label, testId, disabled = false, onClick }: TableControlButtonProps) {
  const disabledReason = disabled
    ? label.includes("row") && label.includes("Delete")
      ? "Cannot delete row: table has minimum rows"
      : label.includes("column") && label.includes("Delete")
        ? "Cannot delete column: table has minimum columns"
        : label.includes("Insert") && label.includes("row")
          ? "Cannot add row: maximum rows reached"
          : label.includes("Insert") && label.includes("column")
            ? "Cannot add column: maximum columns reached"
            : "Unavailable for current selection"
    : undefined;
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={disabledReason ?? label}
      aria-disabled={disabled}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="vr-focus rounded border border-line bg-panel-2 px-2 py-1 font-sans text-[11px] text-paper hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {label.replace(/^(Insert |Delete |Align )/, "")}
    </button>
  );
}

export { getMarkdownTableContext };
