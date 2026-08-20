import type { EditorView } from "prosemirror-view";
import type { Command } from "prosemirror-state";
import { Dropdown, Group, Item, Sep, TBtn } from "../../toolbarPrimitives";
import {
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

export interface MarkdownTableToolbarGroupProps {
  readonly context: MarkdownTableContext;
  readonly getEditorView: () => EditorView | null;
  readonly onRevealSource?: (range: { from: number; to: number }) => void;
}

/**
 * Contextual table commands rendered as a fragment INSIDE the single top Markdown toolbar
 * (owned by MarkdownWorkspacePanel), not a second toolbar. Reads/runs everything through
 * `getEditorView()` and the existing markdownTableCommands authority — no separate command
 * or selection model.
 */
export function MarkdownTableToolbarGroup({
  context,
  getEditorView,
  onRevealSource,
}: MarkdownTableToolbarGroupProps) {
  const run = (command: Command) => {
    const view = getEditorView();
    if (!view) return;
    if (!command(view.state, view.dispatch)) return;
    view.focus();
  };
  const sourceRange = (() => {
    const view = getEditorView();
    return view ? getMarkdownTableSourceRange(view.state) : null;
  })();

  return (
    <>
      <Group>
        <span className="mr-1 select-none whitespace-nowrap font-sans text-[10px] uppercase tracking-[0.14em] text-muted-2">
          Table {context.rows}×{context.columns}
        </span>
      </Group>
      <Dropdown label="Row" title="Row" minWidth={64}>
        {(close) => (
          <>
            <Item
              disabled={!context.canAddRow}
              title={context.canAddRow ? undefined : "Cannot add row: maximum rows reached"}
              onRun={() => {
                run(markdownTableAddRowBefore);
                close();
              }}
            >
              Insert above
            </Item>
            <Item
              disabled={!context.canAddRow}
              title={context.canAddRow ? undefined : "Cannot add row: maximum rows reached"}
              onRun={() => {
                run(markdownTableAddRowAfter);
                close();
              }}
            >
              Insert below
            </Item>
            <Item
              disabled={!context.canDeleteRow}
              title={
                context.canDeleteRow ? undefined : "Cannot delete row: table has minimum rows"
              }
              onRun={() => {
                run(markdownTableDeleteRow);
                close();
              }}
            >
              Delete row
            </Item>
          </>
        )}
      </Dropdown>
      <Dropdown label="Column" title="Column" minWidth={72}>
        {(close) => (
          <>
            <Item
              disabled={!context.canAddColumn}
              title={context.canAddColumn ? undefined : "Cannot add column: maximum columns reached"}
              onRun={() => {
                run(markdownTableAddColumnBefore);
                close();
              }}
            >
              Insert before
            </Item>
            <Item
              disabled={!context.canAddColumn}
              title={context.canAddColumn ? undefined : "Cannot add column: maximum columns reached"}
              onRun={() => {
                run(markdownTableAddColumnAfter);
                close();
              }}
            >
              Insert after
            </Item>
            <Item
              disabled={!context.canDeleteColumn}
              title={
                context.canDeleteColumn
                  ? undefined
                  : "Cannot delete column: table has minimum columns"
              }
              onRun={() => {
                run(markdownTableDeleteColumn);
                close();
              }}
            >
              Delete column
            </Item>
          </>
        )}
      </Dropdown>
      <Dropdown label="Align" title="Align" minWidth={64}>
        {(close) => (
          <>
            {(["left", "center", "right"] as const).map((alignment) => (
              <Item
                key={alignment}
                onRun={() => {
                  run(setMarkdownTableAlignment(alignment));
                  close();
                }}
              >
                {alignment === "left" ? "Left" : alignment === "center" ? "Center" : "Right"}
              </Item>
            ))}
          </>
        )}
      </Dropdown>
      <TBtn
        label="Source"
        ariaLabel="Source"
        title={sourceRange ? "Open table source" : "No source range available for this table"}
        width={56}
        disabled={!sourceRange}
        onRun={() => {
          if (sourceRange) onRevealSource?.(sourceRange);
        }}
      />
      <Dropdown label="More" title="More" minWidth={64}>
        {(close) => (
          <Item
            onRun={() => {
              run(markdownTableDelete);
              close();
            }}
          >
            Delete table
          </Item>
        )}
      </Dropdown>
      <Sep />
    </>
  );
}
