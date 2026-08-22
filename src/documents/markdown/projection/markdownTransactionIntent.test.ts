import { describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import type { Transaction } from "prosemirror-state";
import { markdownHybridSchema } from "../markdownHybridSchema";
import {
  classifyMarkdownTransaction,
  commitOptionsForIntent,
  MARKDOWN_INTENT_META,
  setMarkdownTransactionIntent,
} from "./markdownTransactionIntent";

function stateWith(text: string): EditorState {
  const doc = markdownHybridSchema.nodes.doc.createAndFill({}, [
    markdownHybridSchema.nodes.paragraph.create({}, text ? markdownHybridSchema.text(text) : []),
  ]);
  return EditorState.create({ doc: doc!, schema: markdownHybridSchema });
}

function insertTransaction(text: string, insert: string): Transaction {
  const state = stateWith(text);
  const pos = state.doc.content.size - 1;
  return state.tr.insertText(insert, pos) as Transaction;
}

function deleteTransaction(text: string): Transaction {
  const state = stateWith(text);
  const tr = state.tr.setSelection(TextSelection.create(state.doc, 1, state.doc.content.size - 1));
  return tr.deleteSelection() as Transaction;
}

describe("markdownTransactionIntent", () => {
  it("explicit meta wins over every other signal", () => {
    const tr = insertTransaction("hello", "!");
    const stamped = setMarkdownTransactionIntent(tr, "table-structural");
    expect(classifyMarkdownTransaction(stamped)).toBe("table-structural");
    expect(stamped.getMeta(MARKDOWN_INTENT_META)).toBe("table-structural");
  });

  it("uiEvent annotations classify typing, delete, and paste", () => {
    expect(classifyMarkdownTransaction(insertTransaction("hello", "!") as Transaction)).toBe(
      "typing",
    );
    const typed = insertTransaction("hello", "!").setMeta("uiEvent", "input.type.text");
    expect(classifyMarkdownTransaction(typed as Transaction)).toBe("typing");
    const deleted = deleteTransaction("hello").setMeta("uiEvent", "delete.selection");
    expect(classifyMarkdownTransaction(deleted as Transaction)).toBe("delete");
    const pasted = insertTransaction("hello", "world").setMeta("uiEvent", "paste");
    expect(classifyMarkdownTransaction(pasted as Transaction)).toBe("paste");
  });

  it("a plain ReplaceStep deletion classifies as delete", () => {
    expect(classifyMarkdownTransaction(deleteTransaction("hello"))).toBe("delete");
  });

  it("commit options isolate one-shot actions and coalesce typing/delete", () => {
    expect(commitOptionsForIntent("typing")).toEqual({
      label: "Typing",
      coalesceKey: "hybrid:typing",
      isolateHistory: false,
    });
    expect(commitOptionsForIntent("delete")).toEqual({
      label: "Delete",
      coalesceKey: "hybrid:delete",
      isolateHistory: false,
    });
    expect(commitOptionsForIntent("paste").isolateHistory).toBe(true);
    expect(commitOptionsForIntent("format").isolateHistory).toBe(true);
    expect(commitOptionsForIntent("table-structural")).toEqual({
      label: "Table",
      coalesceKey: undefined,
      isolateHistory: true,
    });
  });
});
