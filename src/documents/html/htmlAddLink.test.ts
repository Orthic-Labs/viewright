// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { toggleMark } from "prosemirror-commands";
import { parseHtmlToPm, htmlVisualSchema } from "./htmlPmParse";
import { innerFromDoc } from "./HtmlSafeBlockEditor";

/**
 * "Add link over selection" is a ProseMirror link mark that must round-trip into
 * the block's inner HTML on Done (that serialized inner is what commits through
 * commitHtmlMutation). Proven here without the browser: the mark serializes to a
 * proper <a href>, and the href is attribute-escaped.
 */
const applyLink = (inner: string, needle: string, href: string): string => {
  const doc = parseHtmlToPm(`<p>${inner}</p>`, 0);
  const state = EditorState.create({ doc });
  // Find the text position of `needle` inside the single paragraph.
  const full = doc.textBetween(0, doc.content.size, "\n", "\n");
  const idx = full.indexOf(needle);
  if (idx < 0) throw new Error(`needle ${JSON.stringify(needle)} not in ${JSON.stringify(full)}`);
  const from = idx + 1; // +1 for the paragraph open token
  const to = from + needle.length;
  const sel = TextSelection.create(doc, from, to);
  const tr = state.tr
    .setSelection(sel)
    .addMark(from, to, htmlVisualSchema.marks.link.create({ href }));
  return innerFromDoc("p", tr.doc);
};

describe("add-link mark round-trip", () => {
  it("wraps the selected text in an anchor", () => {
    expect(applyLink("Hello world", "world", "https://example.com/x")).toBe(
      `Hello <a href="https://example.com/x">world</a>`,
    );
  });

  it("escapes a hostile href so it cannot break the attribute", () => {
    const out = applyLink("Hello world", "Hello", `x" onmouseover="alert(1)`);
    expect(out).not.toMatch(/onmouseover="alert/);
    expect(out).toContain("&quot;");
  });

  it("serializes real bold-plus-link marks with link outermost", () => {
    const doc = parseHtmlToPm(`<p><a href="https://example.test">world</a></p>`, 0);
    let state = EditorState.create({ doc });
    const from = 1;
    const to = from + "world".length;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    expect(
      toggleMark(htmlVisualSchema.marks.strong)(state, (tr) => {
        state = state.apply(tr);
      }),
    ).toBe(true);
    expect(innerFromDoc("p", state.doc)).toBe(
      `<a href="https://example.test"><strong>world</strong></a>`,
    );
  });

  it("bolds only selected link text without splitting the authored anchor", () => {
    const doc = parseHtmlToPm(`<p><a href="https://example.test">hello world</a></p>`, 0);
    let state = EditorState.create({ doc });
    const from = 1 + "hello ".length;
    const to = from + "world".length;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    expect(
      toggleMark(htmlVisualSchema.marks.strong)(state, (tr) => {
        state = state.apply(tr);
      }),
    ).toBe(true);
    expect(innerFromDoc("p", state.doc)).toBe(
      `<a href="https://example.test">hello <strong>world</strong></a>`,
    );
  });

  it("removes bold from selected link text without splitting the authored anchor", () => {
    const doc = parseHtmlToPm(
      `<p><a href="https://example.test"><strong>hello world</strong></a></p>`,
      0,
    );
    let state = EditorState.create({ doc });
    const from = 1 + "hello ".length;
    const to = from + "world".length;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    expect(
      toggleMark(htmlVisualSchema.marks.strong)(state, (tr) => {
        state = state.apply(tr);
      }),
    ).toBe(true);
    expect(innerFromDoc("p", state.doc)).toBe(
      `<a href="https://example.test"><strong>hello </strong>world</a>`,
    );
  });
});
