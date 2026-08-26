import { describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import {
  currentMarkdownTurnIntoKind,
  markdownTurnIntoIsAvailable,
  turnMarkdownBlockInto,
  type MarkdownTurnIntoKind,
} from "./transformMarkdownBlock";

function stateFor(source: string, caretInText: string) {
  const doc = markdownToPmDoc(source);
  let pos = 1;
  doc.descendants((node, position) => {
    if (node.isText && node.text?.includes(caretInText)) {
      pos = position + (node.text.indexOf(caretInText) || 0) + 1;
      return false;
    }
    return true;
  });
  return EditorState.create({ doc, selection: TextSelection.near(doc.resolve(pos)) });
}

function apply(state: EditorState, kind: MarkdownTurnIntoKind): EditorState {
  let next = state;
  const command = turnMarkdownBlockInto(kind);
  const ok = command(state, (tr) => {
    next = state.apply(tr);
  });
  expect(ok).toBe(true);
  return next;
}

describe("transformMarkdownBlock", () => {
  it("detects the current kind for paragraph, heading, blockquote, and lists", () => {
    expect(currentMarkdownTurnIntoKind(stateFor("Plain text.\n", "Plain"))).toBe("paragraph");
    expect(currentMarkdownTurnIntoKind(stateFor("## Heading\n", "Heading"))).toBe("heading-2");
    expect(currentMarkdownTurnIntoKind(stateFor("> Quoted.\n", "Quoted"))).toBe("blockquote");
    expect(currentMarkdownTurnIntoKind(stateFor("- One item\n", "One item"))).toBe("bulleted-list");
    expect(currentMarkdownTurnIntoKind(stateFor("1. One item\n", "One item"))).toBe("numbered-list");
  });

  it("turns a paragraph into a heading and back", () => {
    const paragraph = stateFor("Some text.\n", "Some");
    expect(markdownTurnIntoIsAvailable(paragraph, "heading-3")).toBe(true);
    const asHeading = apply(paragraph, "heading-3");
    expect(asHeading.doc.textContent).toBe("Some text.");
    expect(currentMarkdownTurnIntoKind(asHeading)).toBe("heading-3");

    const backToParagraph = apply(asHeading, "paragraph");
    expect(currentMarkdownTurnIntoKind(backToParagraph)).toBe("paragraph");
    expect(backToParagraph.doc.textContent).toBe("Some text.");
  });

  it("turns a paragraph into a blockquote and back", () => {
    const paragraph = stateFor("Quote me.\n", "Quote me");
    const asQuote = apply(paragraph, "blockquote");
    expect(currentMarkdownTurnIntoKind(asQuote)).toBe("blockquote");
    expect(asQuote.doc.textContent).toBe("Quote me.");

    const back = apply(asQuote, "paragraph");
    expect(currentMarkdownTurnIntoKind(back)).toBe("paragraph");
    expect(back.doc.textContent).toBe("Quote me.");
  });

  it("turns a paragraph into a bulleted list and back, preserving text", () => {
    const paragraph = stateFor("List me.\n", "List me");
    const asList = apply(paragraph, "bulleted-list");
    expect(currentMarkdownTurnIntoKind(asList)).toBe("bulleted-list");
    expect(asList.doc.textContent).toBe("List me.");

    const back = apply(asList, "paragraph");
    expect(currentMarkdownTurnIntoKind(back)).toBe("paragraph");
    expect(back.doc.textContent).toBe("List me.");
  });

  it("turns a paragraph into a numbered list", () => {
    const paragraph = stateFor("Number me.\n", "Number me");
    const asList = apply(paragraph, "numbered-list");
    expect(currentMarkdownTurnIntoKind(asList)).toBe("numbered-list");
  });

  it("toggles bulleted <-> numbered list in place", () => {
    const bulleted = stateFor("- One item\n", "One item");
    const numbered = apply(bulleted, "numbered-list");
    expect(currentMarkdownTurnIntoKind(numbered)).toBe("numbered-list");
    expect(numbered.doc.textContent).toBe("One item");

    const back = apply(numbered, "bulleted-list");
    expect(currentMarkdownTurnIntoKind(back)).toBe("bulleted-list");
  });

  it("rejects a no-op transform (already that kind)", () => {
    const heading = stateFor("## Heading\n", "Heading");
    expect(markdownTurnIntoIsAvailable(heading, "heading-2")).toBe(false);
    expect(turnMarkdownBlockInto("heading-2")(heading)).toBe(false);
  });

  it("rejects multi-item lists and multi-paragraph blockquotes turning into paragraph (unsafe)", () => {
    const multiItemList = stateFor("- First\n- Second\n", "First");
    expect(currentMarkdownTurnIntoKind(multiItemList)).toBe("bulleted-list");
    expect(markdownTurnIntoIsAvailable(multiItemList, "paragraph")).toBe(false);
    expect(turnMarkdownBlockInto("paragraph")(multiItemList)).toBe(false);

    const multiParagraphQuote = stateFor("> First\n>\n> Second\n", "First");
    expect(markdownTurnIntoIsAvailable(multiParagraphQuote, "paragraph")).toBe(false);
  });

  it("still allows the safe bulleted<->numbered toggle on a multi-item list", () => {
    const multiItemList = stateFor("- First\n- Second\n", "First");
    expect(markdownTurnIntoIsAvailable(multiItemList, "numbered-list")).toBe(true);
    const numbered = apply(multiItemList, "numbered-list");
    expect(currentMarkdownTurnIntoKind(numbered)).toBe("numbered-list");
    expect(numbered.doc.textContent).toBe("FirstSecond");
  });

  it("rejects a direct blockquote -> list transform (out of the minimum scope)", () => {
    const quote = stateFor("> Quoted.\n", "Quoted");
    expect(markdownTurnIntoIsAvailable(quote, "bulleted-list")).toBe(false);
  });
});
