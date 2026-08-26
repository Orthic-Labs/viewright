import { describe, expect, it } from "vitest";
import { commitHtmlMutation } from "./htmlMutationEngine";
import {
  setAttributePlan,
  HtmlOperationError,
  tableInsertColumnPlan,
  locateElement,
} from "./htmlOperationPlanner";
import { sourceChecksum } from "./sourceMap";

/**
 * The Attr control writes into the start tag of a real document on disk. An
 * unescaped value or an unvalidated name turns one authored attribute into two,
 * the second an event handler — a script-injection path into the user's file that
 * every engine guard passes, because the corruption is inside the impact boundary.
 */
const block = (src: string) => ({ start: src.indexOf("<p"), end: src.indexOf("</p>") + 4 });
const apply = (src: string, name: string, value: string) =>
  commitHtmlMutation(src, setAttributePlan(src, block(src), name, value, sourceChecksum(src)))
    .source;

/** Attribute names parse5 actually sees on the edited block — the real injection test. */
const attrNamesOf = (out: string): string[] => {
  const el = locateElement(out, block(out));
  return (el?.attrs ?? []).map((a) => a.name).sort();
};

describe("attribute value escaping", () => {
  it("cannot break out of a double-quoted value", () => {
    const out = apply(
      `<html><body><p title="a">x</p></body></html>`,
      "title",
      `b" onload="alert(1)`,
    );
    expect(attrNamesOf(out)).toEqual(["title"]);
    expect(out).toContain(`title="b&quot; onload=&quot;alert(1)"`);
  });

  it("cannot break out of a single-quoted value, and keeps the quote style", () => {
    const out = apply(
      `<html><body><p title='a'>x</p></body></html>`,
      "title",
      `it's onload='alert(1)`,
    );
    expect(attrNamesOf(out)).toEqual(["title"]);
    expect(out).toContain(`title='it&#39;s onload=&#39;alert(1)'`);
  });

  it("rewrites an unquoted value with deterministic double quoting", () => {
    const out = apply(`<html><body><p title=a>x</p></body></html>`, "title", `b c`);
    expect(out).toContain(`title="b c"`);
  });

  it("still escapes when inserting a new attribute", () => {
    const out = apply(`<html><body><p>x</p></body></html>`, "title", `b" onload="alert(1)`);
    expect(attrNamesOf(out)).toEqual(["title"]);
  });
});

describe("attribute name validation", () => {
  for (const bad of [`x" onload="alert(1)=`, "a b", "<script", "", "1abc", 'a"b']) {
    it(`refuses ${JSON.stringify(bad)}`, () => {
      const src = `<html><body><p>x</p></body></html>`;
      expect(() => setAttributePlan(src, block(src), bad, "v", sourceChecksum(src))).toThrow(
        HtmlOperationError,
      );
    });
  }

  it("accepts ordinary names", () => {
    const out = apply(`<html><body><p>x</p></body></html>`, "data-qa", "applied");
    expect(out).toContain(`data-qa="applied"`);
  });
});

describe("span attributes are clamped", () => {
  it("does not allocate an unbounded grid for a hostile colspan", () => {
    const src = `<html><body><table id="t"><tr><td colspan="999999999">A</td></tr><tr><td>B</td></tr></table></body></html>`;
    const tableRange = { start: src.indexOf("<table"), end: src.indexOf("</table>") + 8 };
    const cell = src.indexOf("<td>B</td>");
    const started = performance.now();
    // Either it plans or it refuses — it must not hang the renderer building the grid.
    try {
      tableInsertColumnPlan(
        src,
        tableRange,
        { start: cell, end: cell + "<td>B</td>".length },
        "after",
        sourceChecksum(src),
      );
    } catch (error) {
      expect(error).toBeInstanceOf(HtmlOperationError);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
