import { keymap } from "prosemirror-keymap";
import type { Command, EditorState, Plugin } from "prosemirror-state";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { Node as ProseMirrorNode, Schema } from "prosemirror-model";
import {
  addColumnAfter as pmAddColumnAfter,
  addColumnBefore as pmAddColumnBefore,
  addRow,
  addRowAfter as pmAddRowAfter,
  addRowBefore as pmAddRowBefore,
  deleteColumn as pmDeleteColumn,
  deleteRow as pmDeleteRow,
  deleteTable as pmDeleteTable,
  goToNextCell,
  isInTable,
  selectedRect,
  tableEditing,
  TableMap,
} from "prosemirror-tables";
import {
  MARKDOWN_TABLE_MAX_COLUMNS,
  MARKDOWN_TABLE_MAX_ROWS,
  MARKDOWN_TABLE_MIN_COLUMNS,
  MARKDOWN_TABLE_MIN_ROWS,
  type MarkdownTableAlignment,
  normalizeTableAlignment,
} from "./markdownTableSchema";

export interface MarkdownTableInsertionTarget {
  readonly from: number;
  readonly to: number;
  readonly replacesEmptyBlock: boolean;
}

export function createMarkdownTable(
  schema: Schema,
  rows: number,
  columns: number,
  align: readonly MarkdownTableAlignment[] = [],
): ProseMirrorNode | null {
  if (
    rows < MARKDOWN_TABLE_MIN_ROWS ||
    rows > MARKDOWN_TABLE_MAX_ROWS ||
    columns < MARKDOWN_TABLE_MIN_COLUMNS ||
    columns > MARKDOWN_TABLE_MAX_COLUMNS
  ) {
    return null;
  }
  const tableType = schema.nodes.table;
  const rowType = schema.nodes.table_row;
  const headerType = schema.nodes.table_header;
  const cellType = schema.nodes.table_cell;
  if (!tableType || !rowType || !headerType || !cellType) return null;
  const normalizedAlign = normalizeTableAlignment(align, columns);
  const tableRows = Array.from({ length: rows }, (_, rowIndex) => {
    const cellTypeForRow = rowIndex === 0 ? headerType : cellType;
    return rowType.create(
      null,
      Array.from(
        { length: columns },
        () => cellTypeForRow.createAndFill() ?? cellTypeForRow.create(),
      ),
    );
  });
  const attrs = tableType.spec.attrs?.align ? { align: normalizedAlign } : undefined;
  return tableType.create(attrs, tableRows);
}

/** Find the nearest legal block boundary, replacing only an empty text block. */
export function findMarkdownTableInsertionTarget(
  state: EditorState,
): MarkdownTableInsertionTarget | null {
  const tableRole = state.selection.$from.node(-1)?.type.spec.tableRole;
  if (tableRole === "table" || isInTable(state)) return null;
  const tableType = state.schema.nodes.table;
  if (!tableType) return null;
  const $from = state.selection.$from;
  if ($from.depth === 0 && state.selection instanceof NodeSelection) {
    const parent = $from.node(0);
    const child = state.selection.node;
    const index = $from.index(0);
    if (parent.canReplaceWith(index + 1, index + 1, tableType)) {
      const after = $from.pos + child.nodeSize;
      return { from: after, to: after, replacesEmptyBlock: false };
    }
    return null;
  }
  for (let depth = $from.depth; depth >= 1; depth--) {
    const parent = $from.node(depth - 1);
    const index = $from.index(depth - 1);
    const child = $from.node(depth);
    const before = $from.before(depth);
    if (
      parent.canReplaceWith(index, index + 1, tableType) &&
      child.isTextblock &&
      child.content.size === 0
    ) {
      return { from: before, to: before + child.nodeSize, replacesEmptyBlock: true };
    }
    if (parent.canReplaceWith(index + 1, index + 1, tableType)) {
      return {
        from: before + child.nodeSize,
        to: before + child.nodeSize,
        replacesEmptyBlock: false,
      };
    }
  }
  return null;
}

export function insertMarkdownTable(rows: number, columns: number): Command {
  return (state, dispatch) => {
    const table = createMarkdownTable(state.schema, rows, columns);
    const target = table ? findMarkdownTableInsertionTarget(state) : null;
    if (!table || !target) return false;
    if (!dispatch) return true;
    const tr = state.tr.replaceWith(target.from, target.to, table);
    const firstCellText = Math.min(target.from + 3, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(firstCellText), 1));
    dispatch(tr.scrollIntoView());
    return true;
  };
}

export interface MarkdownTableContext {
  readonly rows: number;
  readonly columns: number;
  readonly canAddRow: boolean;
  readonly canDeleteRow: boolean;
  readonly canAddColumn: boolean;
  readonly canDeleteColumn: boolean;
}

export function getMarkdownTableContext(state: EditorState): MarkdownTableContext | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  return {
    rows: rect.map.height,
    columns: rect.map.width,
    canAddRow: rect.map.height < MARKDOWN_TABLE_MAX_ROWS,
    canDeleteRow: rect.map.height > MARKDOWN_TABLE_MIN_ROWS,
    canAddColumn: rect.map.width < MARKDOWN_TABLE_MAX_COLUMNS,
    canDeleteColumn: rect.map.width > MARKDOWN_TABLE_MIN_COLUMNS,
  };
}

function guardedTableCommand(
  command: Command,
  legal: (context: MarkdownTableContext) => boolean,
): Command {
  return (state, dispatch) => {
    const context = getMarkdownTableContext(state);
    return context ? legal(context) && command(state, dispatch) : false;
  };
}

export const markdownTableAddRowBefore = guardedTableCommand(
  pmAddRowBefore,
  (context) => context.rows < MARKDOWN_TABLE_MAX_ROWS,
);
export const markdownTableAddRowAfter = guardedTableCommand(
  pmAddRowAfter,
  (context) => context.rows < MARKDOWN_TABLE_MAX_ROWS,
);
export const markdownTableAddColumnBefore = guardedTableCommand(
  pmAddColumnBefore,
  (context) => context.columns < MARKDOWN_TABLE_MAX_COLUMNS,
);
export const markdownTableAddColumnAfter = guardedTableCommand(
  pmAddColumnAfter,
  (context) => context.columns < MARKDOWN_TABLE_MAX_COLUMNS,
);
export const markdownTableDeleteRow = guardedTableCommand(
  pmDeleteRow,
  (context) => context.rows > MARKDOWN_TABLE_MIN_ROWS,
);
export const markdownTableDeleteColumn = guardedTableCommand(
  pmDeleteColumn,
  (context) => context.columns > MARKDOWN_TABLE_MIN_COLUMNS,
);
export const markdownTableDelete = pmDeleteTable;

export function setMarkdownTableAlignment(alignment: MarkdownTableAlignment): Command {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    const rect = selectedRect(state);
    if (!rect.table.type.spec.attrs?.align) return false;
    const align = normalizeTableAlignment(
      rect.table.attrs.align as readonly MarkdownTableAlignment[] | null | undefined,
      rect.map.width,
    );
    for (let column = rect.left; column < rect.right; column++) align[column] = alignment;
    if (dispatch)
      dispatch(
        state.tr.setNodeMarkup(rect.tableStart - 1, undefined, { ...rect.table.attrs, align }),
      );
    return true;
  };
}

function tabCommand(direction: 1 | -1): Command {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (goToNextCell(direction)(state, dispatch)) return true;
    if (direction < 0) return false;
    const rect = selectedRect(state);
    if (rect.bottom !== rect.map.height || rect.right !== rect.map.width) return false;
    if (!dispatch) return true;
    const tr = state.tr;
    if (rect.bottom >= MARKDOWN_TABLE_MAX_ROWS) return false;
    addRow(tr, rect, rect.bottom);
    const table = tr.doc.nodeAt(rect.tableStart - 1);
    if (!table) return false;
    const map = TableMap.get(table);
    const firstCell = rect.tableStart + map.positionAt(rect.bottom, 0, table);
    tr.setSelection(TextSelection.near(tr.doc.resolve(firstCell + 1), 1));
    dispatch(tr.scrollIntoView());
    return true;
  };
}

export const markdownTableNextCell = tabCommand(1);
export const markdownTablePreviousCell = tabCommand(-1);

export function markdownTablePlugins(): Plugin[] {
  return [
    keymap({
      Tab: markdownTableNextCell,
      "Shift-Tab": markdownTablePreviousCell,
      Escape: escapeMarkdownTable,
    }),
    tableEditing(),
  ];
}

export const escapeMarkdownTable: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  if (!dispatch) return true;
  const $from = state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.spec.tableRole === "table") {
      dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve($from.after(depth)), 1)));
      return true;
    }
  }
  return false;
};
