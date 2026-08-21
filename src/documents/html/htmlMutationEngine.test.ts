// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  HtmlMutationError,
  type HtmlMutationPlan,
  type HtmlSourcePatch,
  buildHtmlEditableBody,
  commitHtmlMutation,
  verifyShellInvariants,
} from "./htmlMutationEngine";
import { sourceChecksum } from "./sourceMap";

const SHELL = (body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${body}</body></html>`;

function findRange(source: string, needle: string): { start: number; end: number } {
  const start = source.indexOf(needle);
  if (start < 0) throw new Error(`"${needle}" not found in source`);
  return { start, end: start + needle.length };
}

function makePlan(
  source: string,
  operation: string,
  mutationBoundary: { start: number; end: number },
  impactBoundary: { start: number; end: number },
  patches: readonly HtmlSourcePatch[],
  expectedRevision: string | number = sourceChecksum(source),
): HtmlMutationPlan {
  return { operation, expectedRevision, mutationBoundary, impactBoundary, patches };
}

describe("Stage 0 contract: patch sets, boundaries, fail-closed", () => {
  it("renames a block with two disjoint patches preserving attributes (fidelity objective)", () => {
    const elementHtml = `<p class="hero" data-id="7" style="margin:0">Hello</p>`;
    const source = SHELL(elementHtml);
    const element = findRange(source, elementHtml);
    const openTag = findRange(source, "<p ");
    const closeTag = findRange(source, "</p>");
    const plan = makePlan(source, "renameBlock", element, element, [
      { range: { start: openTag.start, end: openTag.start + 2 }, expectedText: "<p", text: "<h2" },
      { range: closeTag, expectedText: "</p>", text: "</h2>" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toBe(SHELL(`<h2 class="hero" data-id="7" style="margin:0">Hello</h2>`));
  });

  it("keeps neighbouring bytes identical across a multi-patch commit", () => {
    const source = "<div class=a><!--c1--><p>One</p><!--c2--><p>Two</p></div><!--later-->";
    const openTag = findRange(source, "<p");
    const closeTag = findRange(source, "</p>");
    const plan = makePlan(
      source,
      "renameBlock",
      { start: openTag.start, end: closeTag.end },
      { start: openTag.start, end: closeTag.end },
      [
        {
          range: { start: openTag.start, end: openTag.start + 2 },
          expectedText: "<p",
          text: "<h3",
        },
        { range: closeTag, expectedText: "</p>", text: "</h3>" },
      ],
    );
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toBe("<div class=a><!--c1--><h3>One</h3><!--c2--><p>Two</p></div><!--later-->");
  });

  it("rejects overlapping patches", () => {
    const source = "<p>abc</p>";
    const p = findRange(source, "<p>abc</p>");
    const plan = makePlan(source, "x", p, { start: 0, end: source.length }, [
      { range: findRange(source, "ab"), expectedText: "ab", text: "AB" },
      { range: findRange(source, "bc"), expectedText: "bc", text: "BC" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "patch-overlap" }),
    );
  });

  it("rejects a patch outside the mutation boundary", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(source, "x", findRange(source, "abc"), { start: 0, end: source.length }, [
      { range: findRange(source, "<p>"), expectedText: "<p>", text: "<div>" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "boundary-violation" }),
    );
  });

  it("rejects a mutation boundary that leaks out of the impact boundary", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(source, "x", { start: 0, end: source.length }, findRange(source, "abc"), [
      { range: findRange(source, "abc"), expectedText: "abc", text: "def" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "invalid-plan" }),
    );
  });

  it("rejects an impact boundary outside the editable body", () => {
    const source = SHELL("<p>ok</p>");
    const body = buildHtmlEditableBody(source);
    const plan = makePlan(
      source,
      "x",
      { start: body.end - 1, end: body.end },
      { start: body.end - 1, end: source.length },
      [{ range: { start: body.end - 1, end: body.end }, expectedText: "</p>", text: "</div>" }],
    );
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "invalid-plan" }),
    );
  });

  it("rejects a stale exact slice (expectedText guard)", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(
      source,
      "replaceText",
      findRange(source, "abc"),
      findRange(source, "abc"),
      [{ range: findRange(source, "abc"), expectedText: "xyz", text: "def" }],
    );
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "expected-text-mismatch" }),
    );
  });

  it("rejects a stale revision", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(
      source,
      "replaceText",
      findRange(source, "abc"),
      findRange(source, "<p>abc</p>"),
      [{ range: findRange(source, "abc"), expectedText: "abc", text: "def" }],
      "old-revision",
    );
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "stale-revision" }),
    );
  });

  it("supports monotonic page-buffer revisions for forward and inverse plans", () => {
    const source = "<p>abc</p>";
    const range = findRange(source, "abc");
    const plan = makePlan(
      source,
      "replaceText",
      range,
      findRange(source, source),
      [{ range, expectedText: "abc", text: "def" }],
      7,
    );
    const revisionOf = (value: string) => (value === source ? 7 : 8);
    const committed = commitHtmlMutation(source, plan, { revisionOf });
    expect(committed.source).toBe("<p>def</p>");
    expect(committed.inversePlan.expectedRevision).toBe(8);
    expect(() =>
      commitHtmlMutation(committed.source, committed.inversePlan, {
        revisionOf: () => 9,
      }),
    ).toThrowError(expect.objectContaining({ code: "stale-revision" }));
  });

  it("rejects inverted patch ranges", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(
      source,
      "x",
      { start: 0, end: source.length },
      { start: 0, end: source.length },
      [{ range: { start: 5, end: 3 }, expectedText: "", text: "" }],
    );
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "patch-out-of-bounds" }),
    );
  });
});

describe("multi-patch application", () => {
  it("applies disjoint insertions high-to-low so pre-edit offsets stay stable", () => {
    const source = "<ul><li>a</li><li>b</li></ul>";
    const list = findRange(source, source);
    const firstItem = findRange(source, "<li>a</li>");
    const secondItem = findRange(source, "<li>b</li>");
    const plan = makePlan(source, "listInsertItem", list, list, [
      { range: { start: firstItem.end, end: firstItem.end }, expectedText: "", text: "~M1" },
      { range: { start: secondItem.end, end: secondItem.end }, expectedText: "", text: "~M2" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toBe("<ul><li>a</li>~M1<li>b</li>~M2</ul>");
  });
});

describe("inverse plans (Section 17)", () => {
  it("undo restores the exact pre-transaction source; redo reproduces the commit", () => {
    const source = SHELL(`<div class="wrap"><p>A</p><p>B</p></div>`);
    const element = findRange(source, `<div class="wrap"><p>A</p><p>B</p></div>`);
    const innerA = findRange(source, "A");
    const plan = makePlan(source, "replaceText", innerA, element, [
      { range: innerA, expectedText: "A", text: "Z" },
    ]);
    const first = commitHtmlMutation(source, plan);
    expect(first.source).toContain(">Z<");

    const undone = commitHtmlMutation(first.source, first.inversePlan);
    expect(undone.source).toBe(source);

    const redone = commitHtmlMutation(undone.source, undone.inversePlan);
    expect(redone.source).toBe(first.source);
  });

  it("expresses inverse patches and boundaries in the committed coordinate space", () => {
    const source = "<p>a</p>";
    const elem = findRange(source, "<p>a</p>");
    const inner = findRange(source, "a");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "a", text: "longer" },
    ]);
    const { source: next, inversePlan } = commitHtmlMutation(source, plan);
    expect(next).toBe("<p>longer</p>");
    expect(inversePlan.mutationBoundary).toEqual({ start: inner.start, end: inner.end + 5 });
    expect(inversePlan.impactBoundary).toEqual({ start: elem.start, end: elem.end + 5 });
    expect(inversePlan.patches).toEqual([
      {
        range: { start: inner.start, end: inner.start + "longer".length },
        expectedText: "longer",
        text: "a",
      },
    ]);
  });

  it("a stale inverse fails closed instead of guessing", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(
      source,
      "replaceText",
      findRange(source, "abc"),
      findRange(source, "<p>abc</p>"),
      [{ range: findRange(source, "abc"), expectedText: "abc", text: "def" }],
    );
    const committed = commitHtmlMutation(source, plan);
    // Someone else changed the committed source before undo ran.
    const foreign = committed.source.replace("def", "zzz");
    expect(() => commitHtmlMutation(foreign, committed.inversePlan)).toThrowError(
      expect.objectContaining({ code: "stale-revision" }),
    );
  });
});

describe("parse diagnostics (Section 10)", () => {
  it("does not block an unrelated safe edit because of pre-existing parse errors elsewhere", () => {
    const source = SHELL(`<p>&kitten; &#xZZ;</p><p>Target</p>`);
    const inner = findRange(source, "Target");
    const elem = findRange(source, "<p>Target</p>");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "Target", text: "Done" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toContain("<p>Done</p>");
  });

  it("does not block a safe edit when the pre-existing parse error sits AFTER the edited block", () => {
    // The mirrored arrangement to the case above: damaged markup AFTER the target shifts by the
    // transaction delta, so before- and after-errors must be compared in ONE coordinate space or
    // their signatures never match and the safe edit is wrongly rejected.
    const source = SHELL(`<p>Target</p><p>tail &#xZZ; bad</p>`);
    const inner = findRange(source, "Target");
    const elem = findRange(source, "<p>Target</p>");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "Target", text: "Done" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toContain("<p>Done</p>");
  });

  it("does not block a safe edit when parse errors sit on BOTH sides of the edited block", () => {
    const source = SHELL(`<p>&kitten;</p><p>Target</p><p>tail &#xZZ;</p>`);
    const inner = findRange(source, "Target");
    const elem = findRange(source, "<p>Target</p>");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "Target", text: "Done" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toContain("<p>Done</p>");
  });

  it("allows parse errors the edit itself owns inside the mutation boundary", () => {
    const source = SHELL(`<p>Target</p>`);
    const elem = findRange(source, "<p>Target</p>");
    const inner = findRange(source, "Target");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "Target", text: "T&#4000000000;" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).toContain("T&#4000000000;");
  });

  it("rejects new parse damage inside the impact boundary outside the mutation boundary", () => {
    // Replacing the opening tag deletes its original bytes, so the new damage is
    // introduced inside the impact boundary but outside the mutation boundary.
    const source = SHELL(`<p>Target</p>`);
    const elem = findRange(source, "<p>Target</p>");
    const openTag = findRange(source, "<p>");
    const plan = makePlan(source, "replaceText", openTag, elem, [
      { range: openTag, expectedText: "<p>", text: "<p title=" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "parse-damage" }),
    );
  });
});

describe("structural containment (Section 9)", () => {
  it("rejects foster-parented / table-escape structural change outside the impact boundary", () => {
    const source = SHELL(`<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>`);
    const tdB = findRange(source, "<td>B</td>");
    const innerB = findRange(source, "B");
    const plan = makePlan(source, "replaceText", innerB, tdB, [
      { range: innerB, expectedText: "B", text: "B</td></tr><tbody><tr><td>C" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "structural-violation" }),
    );
  });

  it("allows the same table re-structuring when the impact boundary owns the table", () => {
    const source = SHELL(`<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>`);
    const table = findRange(source, `<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>`);
    const innerB = findRange(source, "B");
    const plan = makePlan(source, "replaceText", innerB, table, [
      { range: innerB, expectedText: "B", text: "B</td></tr><tbody><tr><td>C" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(next).not.toBe(source);
  });

  it("rejects an optional-end-tag edit that moves an outside sibling's owner", () => {
    // `<li>` items auto-close. Replacing the first item's text with a closing
    // `</li>` changes NOTHING outside any reasonable impact; so instead prove the
    // sibling case: an owned `</li>` that would leave an outside text orphaned
    // cannot pass structural containment.
    const source = `<ul><li>alpha<li>beta</ul>`;
    const firstLi = findRange(source, "<li>alpha");
    const alpha = findRange(source, "alpha");
    const plan = makePlan(source, "replaceText", alpha, firstLi, [
      { range: alpha, expectedText: "alpha", text: "omega</ul><p>stray" },
    ]);
    expect(() => commitHtmlMutation(source, plan)).toThrowError(
      expect.objectContaining({ code: "structural-violation" }),
    );
  });
});

describe("shell and body invariants (Section 11)", () => {
  it("rejects when the body open or close range does not survive the edit (Section 11)", () => {
    const source = SHELL(`<p>X</p><p>Y</p>`);
    const pY = findRange(source, "<p>Y</p>");
    const innerY = findRange(source, "Y");
    const plan = makePlan(source, "replaceText", innerY, pY, [
      { range: innerY, expectedText: "Y", text: "y" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    // A genuine edit leaves the shell ranges exact (open side) or delta-shifted (close side).
    expect(() => verifyShellInvariants(source, next, next.length - source.length)).not.toThrow();
    // Removing <body> makes parse5 synthesize a body with NO source location — refuse.
    const noOpen = next.replace("<body>", "");
    expect(() => verifyShellInvariants(source, noOpen, noOpen.length - source.length)).toThrowError(
      expect.objectContaining({ code: "shell-violation" }),
    );
    // Removing </body> leaves the body without an end tag — refuse.
    const noClose = next.replace("</body>", "");
    expect(() =>
      verifyShellInvariants(source, noClose, noClose.length - source.length),
    ).toThrowError(expect.objectContaining({ code: "shell-violation" }));
  });

  it("preserves the head and shell bytes exactly", () => {
    const source = SHELL(`<p>target</p><p>rest</p>`);
    const elem = findRange(source, "<p>target</p>");
    const inner = findRange(source, "target");
    const plan = makePlan(source, "replaceText", inner, elem, [
      { range: inner, expectedText: "target", text: "done" },
    ]);
    const { source: next } = commitHtmlMutation(source, plan);
    expect(
      next.startsWith(
        '<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>',
      ),
    ).toBe(true);
    expect(next.endsWith("</body></html>")).toBe(true);
  });

  it("fails with a typed rejection, not a thrown string", () => {
    const source = "<p>abc</p>";
    const plan = makePlan(
      source,
      "x",
      { start: 0, end: source.length },
      { start: 0, end: source.length },
      [{ range: { start: 1, end: 2 }, expectedText: "q", text: "w" }],
    );
    try {
      commitHtmlMutation(source, plan);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(HtmlMutationError);
      expect((error as HtmlMutationError).code).toBe("expected-text-mismatch");
    }
  });
});
