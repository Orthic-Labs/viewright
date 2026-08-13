import { describe, expect, it } from "vitest";
import { markdownToPmJson, sourceSliceForPosition } from "./pmMarkdownSerialize";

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
