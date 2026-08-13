import { describe, it, expect } from "vitest";
import { Schema } from "prosemirror-model";
import { scanDocxMatches } from "./docxFind";

// Minimal ProseMirror schema (paragraphs + text + a mark) to exercise the matcher's offset→position
// mapping across split inline text nodes / marked runs and across paragraph boundaries.
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    text: { group: "inline" },
  },
  marks: { strong: {} },
});

const strong = schema.marks.strong.create();
const para = (...inline: ReturnType<typeof schema.text>[]) =>
  schema.node("paragraph", null, inline);

describe("scanDocxMatches", () => {
  it("matches across split/marked runs within a block, with exact PM positions", () => {
    // "Hello " | "wor"(strong) | "ld"  →  block text "Hello world"
    const doc = schema.node("doc", null, [
      para(schema.text("Hello "), schema.text("wor", [strong]), schema.text("ld")),
    ]);
    const m = scanDocxMatches(doc, "world", { matchCase: false, wholeWord: false });
    expect(m).toEqual([{ from: 7, to: 12 }]);
  });

  it("does not match across paragraph boundaries", () => {
    const doc = schema.node("doc", null, [para(schema.text("foo")), para(schema.text("bar"))]);
    // "oobar" straddles the two paragraphs → no match
    expect(scanDocxMatches(doc, "oobar", { matchCase: false, wholeWord: false })).toEqual([]);
  });

  it("finds every occurrence and respects match-case", () => {
    const doc = schema.node("doc", null, [
      para(schema.text("cat Cat CAT")),
      para(schema.text("category")),
    ]);
    expect(scanDocxMatches(doc, "cat", { matchCase: false, wholeWord: false }).length).toBe(4); // cat,Cat,CAT,cat(egory)
    expect(scanDocxMatches(doc, "cat", { matchCase: true, wholeWord: false }).length).toBe(2); // cat, cat(egory)
  });

  it("respects whole-word", () => {
    const doc = schema.node("doc", null, [
      para(schema.text("cat Cat CAT")),
      para(schema.text("category")),
    ]);
    // standalone cat/Cat/CAT = 3; "category" excluded
    expect(scanDocxMatches(doc, "cat", { matchCase: false, wholeWord: true }).length).toBe(3);
  });

  it("empty query yields no matches", () => {
    const doc = schema.node("doc", null, [para(schema.text("anything"))]);
    expect(scanDocxMatches(doc, "", { matchCase: false, wholeWord: false })).toEqual([]);
  });
});
