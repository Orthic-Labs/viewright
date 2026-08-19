import { describe, expect, it } from "vitest";
import { Node as ProseMirrorNode } from "prosemirror-model";
import { markdownToPmJson, sourceSliceForPosition } from "./pmMarkdownSerialize";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";
import { markdownHybridSchema } from "./markdownHybridSchema";

const protectedFixture = `---
title: "Hybrid Fixture"
---

# Heading *With Emphasis*

Paragraph with **strong**, [link title](https://example.com "Example"), and ![alt text](./image.png "Image Title").

\`\`\`mermaid
flowchart LR
  A["one"] --> B["two"]
\`\`\`

<div data-vr="raw">
  <span>raw html **must not change**</span>
</div>
`;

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

  it("preserves protected slices byte-for-byte", () => {
    const pm = markdownToPmJson(protectedFixture);
    const serialized = pm.source;
    expect(serialized).toContain('```mermaid\nflowchart LR\n  A["one"] --> B["two"]\n```');
    expect(serialized).toContain(
      '<div data-vr="raw">\n  <span>raw html **must not change**</span>\n</div>',
    );
    expect(serialized).toBe(protectedFixture);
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

  it("keeps a `*` bullet marker after editing the item text", () => {
    const source = "* foo\n* bar\n";
    expect(editFirstText(source, (t) => t.replace("foo", "foo!"))).toBe("* foo!\n* bar\n");
  });

  it("keeps a `+` bullet marker after editing the item text", () => {
    const source = "+ foo\n+ bar\n";
    expect(editFirstText(source, (t) => t.replace("foo", "foo!"))).toBe("+ foo!\n+ bar\n");
  });

  it("keeps a `)` ordered delimiter after editing the item text", () => {
    const source = "1) foo\n2) bar\n";
    expect(editFirstText(source, (t) => t.replace("foo", "foo!"))).toBe("1) foo!\n2) bar\n");
  });

  it("keeps `_em_` using underscores after editing the text", () => {
    const source = "before _em_ after\n";
    expect(editFirstText(source, (t) => `${t}!`)).toBe("before !_em_ after\n");
  });

  it("keeps `__strong__` using underscores after editing the text", () => {
    const source = "before __strong__ after\n";
    expect(editFirstText(source, (t) => `${t}!`)).toBe("before !__strong__ after\n");
  });

  it("regression: a bare underscore in ordinary text does not flip a sibling *italic* span", () => {
    // `foo_bar` is a literal snake_case identifier, not an emphasis delimiter. Inferring the
    // em char from the whole block (rather than per-span) used to mis-detect `_` here even
    // though the only actual emphasis span in the text uses `*`.
    const source = "call foo_bar and *italic*\n";
    expect(editFirstText(source, (t) => t.replace("call", "call!"))).toBe(
      "call! foo_bar and *italic*\n",
    );
  });

  it("regression: a bare asterisk in ordinary text does not flip a sibling _em_ span", () => {
    const source = "2 * 3 and _em_\n";
    expect(editFirstText(source, (t) => t.replace("and", "and!"))).toBe("2 * 3 and! _em_\n");
  });

  it("regression: snake_case identifiers around an *em* span keep the em span's own `*`", () => {
    const source = "snake_case_name with *em*\n";
    expect(editFirstText(source, (t) => t.replace("with", "with!"))).toBe(
      "snake_case_name with! *em*\n",
    );
  });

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

  it("leaves an untouched block byte-identical (existing canPreservePmRaw behavior)", () => {
    const source = "* foo\n* bar\n\n1) one\n2) two\n\n_em_ and __strong__\n";
    const doc = markdownToPmDoc(source);
    expect(pmDocToMarkdown(doc)).toBe(source);
  });

  it("leaves a `~~~js` fenced code block byte-identical when a sibling block is edited", () => {
    const source = "~~~js\nconsole.log(1)\n~~~\n\nfoo bar\n";
    expect(editFirstText(source, (t) => t.replace("foo", "foo!"))).toContain(
      "~~~js\nconsole.log(1)\n~~~",
    );
  });
});
