import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { renderTableFragment } from '../renderTable';
import type { ParagraphMeasure, TableBlock, TableFragment, TableMeasure } from '../../layout-engine/types';
import type { RenderContext } from '../renderPage';

beforeAll(() => GlobalRegistrator.register());
afterAll(() => GlobalRegistrator.unregister());

const ctx: RenderContext = { pageNumber: 1, totalPages: 1, section: 'body' };
const LINE = 20;

function pm(): ParagraphMeasure {
  return {
    kind: 'paragraph',
    lines: [
      {
        fromRun: 0,
        fromChar: 0,
        toRun: 0,
        toChar: 0,
        width: 10,
        ascent: 16,
        descent: 4,
        lineHeight: LINE,
      },
    ],
    totalHeight: LINE,
  };
}

function paragraph(id: string): { kind: 'paragraph'; id: string; runs: never[] } {
  return { kind: 'paragraph', id, runs: [] };
}

function buildNestedTables(): { block: TableBlock; measure: TableMeasure } {
  const nestedBlock = {
    kind: 'table',
    id: 'nested',
    columnWidths: [50, 50],
    rows: [
      {
        id: 'nested-header',
        isHeader: true,
        cells: [{ id: 'nested-header-cell', colSpan: 2, blocks: [paragraph('nested-header-p')] }],
      },
      {
        id: 'nested-body',
        cells: [
          { id: 'nested-body-cell-1', blocks: [paragraph('nested-body-p-1')] },
          { id: 'nested-body-cell-2', blocks: [paragraph('nested-body-p-2')] },
        ],
      },
    ],
  } as unknown as TableBlock;
  const nestedMeasure: TableMeasure = {
    kind: 'table',
    columnWidths: [50, 50],
    totalWidth: 100,
    totalHeight: 2 * LINE,
    rows: [
      { height: LINE, cells: [{ blocks: [pm()], width: 100, height: LINE, colSpan: 2 }] },
      {
        height: LINE,
        cells: [
          { blocks: [pm()], width: 50, height: LINE },
          { blocks: [pm()], width: 50, height: LINE },
        ],
      },
    ],
  };

  const block = {
    kind: 'table',
    id: 'outer',
    columnWidths: [100, 100],
    rows: [
      {
        id: 'outer-header',
        isHeader: true,
        cells: [
          { id: 'outer-header-cell', rowSpan: 2, blocks: [nestedBlock] },
          { id: 'outer-header-cell-2', blocks: [paragraph('outer-header-p')] },
        ],
      },
      { id: 'outer-body', cells: [{ id: 'outer-body-cell', blocks: [paragraph('outer-body-p')] }] },
    ],
  } as unknown as TableBlock;
  const measure: TableMeasure = {
    kind: 'table',
    columnWidths: [100, 100],
    totalWidth: 200,
    totalHeight: 2 * LINE,
    rows: [
      {
        height: LINE,
        cells: [
          { blocks: [nestedMeasure], width: 100, height: 2 * LINE, rowSpan: 2 },
          { blocks: [pm()], width: 100, height: LINE },
        ],
      },
      { height: LINE, cells: [{ blocks: [pm()], width: 100, height: LINE }] },
    ],
  };
  return { block, measure };
}

describe('renderTableFragment — table accessibility semantics', () => {
  test('preserves nested table hierarchy and exposes header and span semantics', () => {
    const { block, measure } = buildNestedTables();
    const fragment: TableFragment = {
      kind: 'table',
      blockId: 'outer',
      x: 0,
      y: 0,
      width: 200,
      height: 2 * LINE,
      fromRow: 0,
      toRow: 2,
      continuesFromPrev: false,
      continuesOnNext: false,
    };

    const outer = renderTableFragment(fragment, block, measure, ctx);
    expect(outer.getAttribute('role')).toBe('table');

    const outerRows = [...outer.children].filter((child) => child.getAttribute('role') === 'row');
    expect(outerRows).toHaveLength(2);
    expect(outerRows[0]?.querySelector('[role="columnheader"]')).toBeTruthy();

    const outerSpanCell = outerRows[0]?.querySelector('[role="columnheader"]');
    expect(outerSpanCell?.getAttribute('aria-rowspan')).toBe('2');

    const nested = outer.querySelector('.layout-nested-table') as HTMLElement;
    expect(nested).toBeTruthy();
    expect(nested.getAttribute('role')).toBe('table');
    const nestedRows = [...nested.children].filter((child) => child.getAttribute('role') === 'row');
    expect(nestedRows).toHaveLength(2);
    expect(nestedRows[0]?.querySelector('[role="columnheader"]')?.getAttribute('aria-colspan')).toBe('2');
    expect(nestedRows[1]?.querySelectorAll('[role="cell"]')).toHaveLength(2);
  });
});
