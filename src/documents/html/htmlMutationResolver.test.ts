// @vitest-environment node
import { describe, expect, it } from "vitest";
import { HtmlMutationError, commitHtmlMutation } from "./htmlMutationEngine";
import { resolveMutationPlan } from "./htmlMutationResolver";
import { sourceChecksum } from "./sourceMap";

function rangeOf(source: string, needle: string): { start: number; end: number } {
  const start = source.indexOf(needle);
  if (start < 0) throw new Error(`"${needle}" not found`);
  return { start, end: start + needle.length };
}

const FIXTURE =
  `<!DOCTYPE html>\n<html><body>\n<!-- keep  me -->\n` +
  `<p  class='a'  id="x" data-z=1>Hello &amp; <b  class=k>old</b>   tail&nbsp;</p>\n` +
  `<p data-b="2"   data-a='1'>&copy; second</p>\n</body></html>`;

function resolveOk(
  source: string,
  request: Parameters<typeof resolveMutationPlan>[1],
): Extract<ReturnType<typeof resolveMutationPlan>, { ok: true }> {
  const res = resolveMutationPlan(source, request, sourceChecksum(source));
  if (!res.ok) throw new Error(`rejected: ${res.code} ${res.reason}`);
  return res;
}

describe("operation-aware resolver: byte preservation", () => {
  it("replaceText patches only the changed text node and keeps untouched authored bytes", () => {
    const target = rangeOf(FIXTURE, FIXTURE.slice(FIXTURE.indexOf("<p  class"), FIXTURE.indexOf("</p>") + 4));
    // The editor re-serialises: normalised attribute quoting and a numeric entity for "&".
    const res = resolveOk(FIXTURE, {
      kind: "replaceText",
      target,
      newInnerHtml: `Hello &#38; <b class="k">new</b>   tail&nbsp;`,
    });
    expect(res.scope.owner).toBe("Paragraph");
    expect(res.editContext.strategy).toBe("narrow-patch");
    const committed = commitHtmlMutation(FIXTURE, res.plan);
    expect(committed.source).toBe(FIXTURE.replace("old", "new"));
    // Undo restores the exact pre-edit bytes.
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(FIXTURE);
  });

  it("toggleMark keeps the authored start tag, comment and sibling blocks byte-identical", () => {
    const target = rangeOf(FIXTURE, `<p data-b="2"   data-a='1'>&copy; second</p>`);
    const res = resolveOk(FIXTURE, {
      kind: "replaceText",
      target,
      newInnerHtml: `&copy; <strong>second</strong>`,
      mark: true,
    });
    expect(res.plan.operation).toBe("toggleMark");
    const committed = commitHtmlMutation(FIXTURE, res.plan);
    expect(committed.source).toBe(
      FIXTURE.replace("&copy; second", "&copy; <strong>second</strong>"),
    );
    expect(committed.source).toContain("<!-- keep  me -->");
    expect(committed.source).toContain(`<p data-b="2"   data-a='1'>`);
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(FIXTURE);
  });

  it("a block rename edits only the two tag names", () => {
    const target = rangeOf(FIXTURE, `<p data-b="2"   data-a='1'>&copy; second</p>`);
    const res = resolveOk(FIXTURE, {
      kind: "replaceText",
      target,
      newInnerHtml: `&copy; second`,
      targetTag: "html:h2",
    });
    expect(res.plan.operation).toBe("renameBlock");
    const committed = commitHtmlMutation(FIXTURE, res.plan);
    expect(committed.source).toBe(
      FIXTURE.replace(`<p data-b="2"   data-a='1'>&copy; second</p>`, `<h2 data-b="2"   data-a='1'>&copy; second</h2>`),
    );
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(FIXTURE);
  });

  it("an unchanged Done commits zero bytes", () => {
    const target = rangeOf(FIXTURE, `<p data-b="2"   data-a='1'>&copy; second</p>`);
    const res = resolveOk(FIXTURE, { kind: "replaceText", target, newInnerHtml: `&copy; second` });
    expect(commitHtmlMutation(FIXTURE, res.plan).source).toBe(FIXTURE);
  });

  it("an attribute op keeps neighbouring attribute order and quoting, and undoes exactly", () => {
    const source = `<body><p class="a"  id=x>t</p><p>u</p></body>`;
    const target = rangeOf(source, `<p class="a"  id=x>t</p>`);
    const res = resolveOk(source, {
      kind: "blockOp",
      target,
      op: { kind: "setAttribute", name: "title", value: "z" },
    });
    const committed = commitHtmlMutation(source, res.plan);
    expect(committed.source).toContain(`class="a"`);
    expect(committed.source).toContain(`id=x`);
    expect(committed.source.endsWith(`<p>u</p></body>`)).toBe(true);
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(source);
  });
});

describe("operation-aware resolver: structure and rejection", () => {
  it("rejects an edit that re-parents an untouched sibling (table foster / end-tag escape)", () => {
    const source = `<body><table><tbody><tr><td>a</td></tr></tbody></table><p>after</p></body>`;
    const res = resolveOk(source, {
      kind: "replaceText",
      target: rangeOf(source, "<td>a</td>"),
      newInnerHtml: `x</td></tr></tbody></table><div>y`,
    });
    expect(() => commitHtmlMutation(source, res.plan)).toThrowError(HtmlMutationError);
  });

  it("refuses a block with an optional (implied) end tag, or the engine rejects the commit", () => {
    const source = `<body><ul><li>one<li>two<li>three</ul></body>`;
    const res = resolveMutationPlan(
      source,
      {
        kind: "replaceText",
        target: rangeOf(source, "<li>two"),
        newInnerHtml: `two<ul><li>nested</ul>`,
      },
      sourceChecksum(source),
    );
    if (res.ok) {
      expect(() => commitHtmlMutation(source, res.plan)).toThrowError(HtmlMutationError);
    } else {
      expect(res.code).toBeDefined();
    }
  });

  it("returns a typed rejection for an unresolved target", () => {
    const source = `<body><p>a</p></body>`;
    const res = resolveMutationPlan(
      source,
      { kind: "replaceText", target: { start: 3, end: 5 }, newInnerHtml: "x" },
      sourceChecksum(source),
    );
    expect(res.ok).toBe(false);
  });

  it("table structural ops show their whole-table scope and commit", () => {
    const source = `<body><table><tbody><tr><td>a</td></tr></tbody></table></body>`;
    const res = resolveOk(source, {
      kind: "structural",
      surface: "table",
      action: "insertRow",
      anchor: rangeOf(source, "<td>a</td>"),
    });
    expect(res.scope.description).toContain("entire table structure");
    expect(res.scope.confirmBeforeCommit).toBe(false);
    const committed = commitHtmlMutation(source, res.plan);
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(source);
  });

  it("a broad block op surfaces its widened scope before commit", () => {
    const source = `<body><div><p>a</p></div></body>`;
    const res = resolveOk(source, {
      kind: "blockOp",
      target: rangeOf(source, "<p>a</p>"),
      op: { kind: "wrap" },
    });
    expect(res.scope.operation).toBe("wrap");
  });
});
