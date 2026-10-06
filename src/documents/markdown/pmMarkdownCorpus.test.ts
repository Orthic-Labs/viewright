import { describe, expect, it } from "vitest";
import { markdownToPmJson } from "./pmMarkdownSerialize";

describe("Markdown Hybrid Phase 1A corpus", () => {
  it("marks unsupported inline html with an explicit fallback reason", () => {
    const pm = markdownToPmJson("Paragraph with <custom-element>raw</custom-element>.\n");
    expect(pm.opaqueBlocks?.[0]?.reason).toMatch(/unsupported|raw/i);
  });
});
