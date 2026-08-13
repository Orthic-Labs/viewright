import { tableNodes, type TableNodes } from "prosemirror-tables";
import type { NodeSpec } from "prosemirror-model";

export const MARKDOWN_TABLE_MAX_ROWS = 200;
export const MARKDOWN_TABLE_MAX_COLUMNS = 50;
export const MARKDOWN_TABLE_MIN_ROWS = 2;
export const MARKDOWN_TABLE_MIN_COLUMNS = 1;

export type MarkdownTableAlignment = "left" | "right" | "center" | null;

export interface MarkdownTableSourceAttrs {
  readonly prefix?: string;
  readonly rawSource?: string;
  readonly rawText?: string;
  readonly sourceFrom?: number;
  readonly sourceTo?: number;
  readonly prefixFrom?: number;
  readonly prefixTo?: number;
  readonly align?: readonly MarkdownTableAlignment[] | null;
}

/**
 * Node specs for a GFM table that can be merged into the Markdown schema.
 * `prosemirror-tables` owns table roles, DOM shape, and cell attributes;
 * Markdown adds only source identity plus column alignment metadata.
 */
const baseTableNodes = tableNodes({
  tableGroup: "block",
  cellContent: "inline*",
  cellAttributes: {},
});

export const markdownTableNodeSpecs: TableNodes = {
  table: {
    ...baseTableNodes.table,
    attrs: {
      prefix: { default: "" },
      rawSource: { default: "" },
      rawText: { default: "" },
      sourceFrom: { default: -1 },
      sourceTo: { default: -1 },
      prefixFrom: { default: -1 },
      prefixTo: { default: -1 },
      align: { default: null },
    },
  },
  table_row: baseTableNodes.table_row,
  table_cell: baseTableNodes.table_cell,
  table_header: baseTableNodes.table_header,
};

/** Narrow type guard used by adapters before invoking table commands. */
export function isMarkdownTableNodeSpec(spec: NodeSpec | undefined): boolean {
  return spec?.tableRole === "table";
}

export function normalizeTableAlignment(
  align: readonly (MarkdownTableAlignment | undefined)[] | null | undefined,
  columns: number,
): MarkdownTableAlignment[] {
  return Array.from({ length: columns }, (_, index) => align?.[index] ?? null);
}
