import { describe, expect, it } from "vitest";
import { commitHtmlMutation } from "./htmlMutationEngine";
import {
  renameBlockPlan,
  tableInsertColumnPlan,
  tableDeleteColumnPlan,
} from "./htmlOperationPlanner";
import { sourceChecksum } from "./sourceMap";

/**
 * Regressions found by adversarial review of the source-range transaction engine.
 * Each of these passed the original suite while being wrong in production.
 */
describe("multi-patch inverse plans", () => {
  const src = `<html><body><p class="hero">Hello</p></body></html>`;

  it("undo restores the exact pre-transaction source after a two-patch rename", () => {
    const target = { start: src.indexOf("<p"), end: src.indexOf("</p>") + 4 };
    const committed = commitHtmlMutation(
      src,
      renameBlockPlan(src, target, "h2", sourceChecksum(src)),
    );
    expect(committed.source).toContain(`<h2 class="hero">Hello</h2>`);
    // The second patch sits AFTER the first one's +1 delta; an inverse built in
    // pre-edit coordinates points at drifted bytes and undo fails closed.
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(src);
  });

  it("undo restores the exact source after a many-patch column insert", () => {
    const rows = Array.from({ length: 25 }, (_, i) => `<tr><td>a${i}</td><td>b${i}</td></tr>`).join(
      "",
    );
    const doc = `<html><body><table id="t">${rows}</table></body></html>`;
    const tableRange = { start: doc.indexOf("<table"), end: doc.indexOf("</table>") + 8 };
    const cellStart = doc.indexOf("<td>a0</td>");
    const plan = tableInsertColumnPlan(
      doc,
      tableRange,
      { start: cellStart, end: cellStart + "<td>a0</td>".length },
      "after",
      sourceChecksum(doc),
    );
    expect(plan.patches).toHaveLength(25);
    const committed = commitHtmlMutation(doc, plan);
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(doc);
  });
});

describe("column surgery is row-anchored, not range-anchored", () => {
  // Row 1 column 2 holds a nested table. Its cells must never be counted as
  // columns of the outer row, or the column index shifts for every other row.
  const src =
    `<html><body><table id="o">` +
    `<tr><td>A1</td><td><table id="i"><tr><td>n1</td><td>n2</td></tr></table></td><td>A3</td><td>A4</td></tr>` +
    `<tr><td>B1</td><td>B2</td><td>B3</td><td>B4</td></tr>` +
    `</table></body></html>`;
  const tableRange = { start: src.indexOf(`<table id="o"`), end: src.lastIndexOf("</table>") + 8 };
  const anchor = src.indexOf("<td>A3</td>");
  const anchorRange = { start: anchor, end: anchor + "<td>A3</td>".length };
  const nested = `<table id="i"><tr><td>n1</td><td>n2</td></tr></table>`;

  it("inserts the new cell after the third column of every row", () => {
    const out = commitHtmlMutation(
      src,
      tableInsertColumnPlan(src, tableRange, anchorRange, "after", sourceChecksum(src)),
    ).source;
    expect(out).toContain("<td>A3</td><td></td><td>A4</td>");
    expect(out).toContain("<td>B3</td><td></td><td>B4</td>");
    expect(out).toContain(nested);
  });

  it("deletes the third column of every row and leaves the nested table intact", () => {
    const out = commitHtmlMutation(
      src,
      tableDeleteColumnPlan(src, tableRange, anchorRange, sourceChecksum(src)),
    ).source;
    expect(out).toContain('<td>A1</td><td><table id="i"');
    expect(out).toContain("<td>B1</td><td>B2</td><td>B4</td>");
    expect(out).not.toContain("<td>A3</td>");
    expect(out).toContain(nested);
  });
});

describe("structural planning stays linear", () => {
  it("plans a column insert on a 400-row table well under a UI frame budget", () => {
    const rows = Array.from(
      { length: 400 },
      (_, i) => `<tr><td>a${i}</td><td>b${i}</td><td>c${i}</td></tr>`,
    ).join("");
    const doc = `<html><body><table id="t">${rows}</table></body></html>`;
    const tableRange = { start: doc.indexOf("<table"), end: doc.indexOf("</table>") + 8 };
    const cellStart = doc.indexOf("<td>a0</td>");
    const anchorRange = { start: cellStart, end: cellStart + "<td>a0</td>".length };
    const started = performance.now();
    const plan = tableInsertColumnPlan(doc, tableRange, anchorRange, "after", sourceChecksum(doc));
    const elapsed = performance.now() - started;
    expect(plan.patches).toHaveLength(400);
    // Per-node re-walking made this ~8.5s; a single memoised walk keeps it in the
    // low tens of milliseconds. The generous ceiling only catches a return to O(n²).
    expect(elapsed).toBeLessThan(1000);
  });
});
