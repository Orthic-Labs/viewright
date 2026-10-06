import { describe, expect, it } from "vitest";
import { Node as ProseMirrorNode } from "prosemirror-model";
import { sourceSliceForPosition } from "./pmMarkdownSerialize";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";
import { markdownHybridSchema } from "./markdownHybridSchema";

describe("Markdown Hybrid Phase 1A serialization", () => {
  it("uses mdast offsets to recover exact source slices", () => {
    const source = "a\r\né\r\n";
    expect(
      sourceSliceForPosition(source, {
        start: { line: 2, column: 1, offset: 3 },
        end: { line: 2, column: 2, offset: 4 },
      }),
    ).toBe("é");
    expect(
      sourceSliceForPosition(source, {
        start: { line: 1, column: 1, offset: 4 },
        end: { line: 1, column: 1, offset: 2 },
      }),
    ).toBeNull();
    expect(
      sourceSliceForPosition(source, {
        start: { line: 1, column: 1 },
        end: { line: 1, column: 2 },
      }),
    ).toBeNull();
  });
});

describe("Markdown Hybrid syntax trivia on the edited block (Stage 2)", () => {
  /** Simulate an in-editor edit: rebuild the doc from JSON with the first text node's content
   * changed, while every node's attrs (including the stale `rawSource`/`rawText`) stay put —
   * exactly what happens when ProseMirror mutates content without touching parse-time attrs. */
  function editFirstText(source: string, transform: (text: string) => string) {
    const doc = markdownToPmDoc(source);
    const json = doc.toJSON() as { content?: unknown[] };
    let done = false;
    const visit = (node: unknown): void => {
      if (done || !node || typeof node !== "object") return;
      const record = node as { type?: string; text?: string; content?: unknown[] };
      if (record.type === "text" && typeof record.text === "string") {
        const next = transform(record.text);
        if (next !== record.text) {
          record.text = next;
          done = true;
        }
        return;
      }
      if (Array.isArray(record.content)) {
        for (const child of record.content) visit(child);
      }
    };
    for (const child of json.content ?? []) visit(child);
    const edited = ProseMirrorNode.fromJSON(markdownHybridSchema, json);
    return pmDocToMarkdown(edited);
  }

  it("prefers the canonical `*` when both em delimiters wrap the same text", () => {
    // Both `*x*` and `_x_` appear in the raw source for the same plain text — ambiguous, so
    // the canonical default wins rather than picking arbitrarily.
    const source = "*x* and _x_\n";
    // Both spans wrap the same plain text ("x"), so both resolve to the canonical `*` — the
    // delimiter is picked per matching text, not per occurrence position.
    expect(editFirstText(source, (t) => t.replace("and", "and!"))).toBe("*x* and! *x*\n");
  });

  it("falls back to the canonical `*` when the edited em text no longer appears verbatim", () => {
    const source = "before _em_ after\n";
    expect(editFirstText(source, (t) => (t === "em" ? "em!" : t))).toBe("before *em!* after\n");
  });

  it("keeps a setext heading setext when the level is still valid", () => {
    // A setext heading (`Title\n=====`) is parsed to `raw_block` today — it is never editable
    // through the rich `heading` node, so this exercises `headingToMarkdown`'s inference
    // directly by constructing the PM JSON rather than relying on parse producing one.
    const doc = markdownToPmDoc("# Title\n\nbody\n");
    const json = doc.toJSON() as { content: Array<Record<string, unknown>> };
    const heading = json.content[0] as { attrs: Record<string, unknown> };
    expect(heading.type).toBe("heading");
    heading.attrs.rawSource = "Title\n=====";
    heading.attrs.level = 1;
    const child = (heading as unknown as { content: Array<{ text: string }> }).content[0];
    if (child) child.text = "Title!";
    const edited = ProseMirrorNode.fromJSON(markdownHybridSchema, json);
    expect(pmDocToMarkdown(edited)).toBe("Title!\n======\n\nbody\n");
  });

  it("falls back to ATX for a setext heading whose level is no longer valid", () => {
    // level 3 headings have no setext form; the fixture forces the fallback by constructing
    // the JSON directly, proving inferTrivia degrades safely instead of emitting `===` under
    // a level-3 heading.
    const doc = markdownToPmDoc("### Title\n\nbody\n");
    const json = doc.toJSON() as { content: Array<Record<string, unknown>> };
    const heading = json.content[0] as { attrs: Record<string, unknown> };
    heading.attrs.rawSource = "Title\n=====";
    const child = (heading as unknown as { content: Array<{ text: string }> }).content[0];
    if (child) child.text = "Title!";
    const edited = ProseMirrorNode.fromJSON(markdownHybridSchema, json);
    expect(pmDocToMarkdown(edited)).toBe("### Title!\n\nbody\n");
  });
});
