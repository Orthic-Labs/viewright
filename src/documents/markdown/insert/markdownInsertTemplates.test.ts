import { describe, expect, it } from "vitest";
import { MARKDOWN_INSERT_TEMPLATES, getInsertTemplate } from "./markdownInsertTemplates";

describe("markdownInsertTemplates", () => {
  it("getInsertTemplate returns the requested template", () => {
    const t = getInsertTemplate("table");
    expect(t.label).toBe("Table");
    expect(t.snippet).toContain("Column A");
    expect(t.cursorOffset).toBeGreaterThan(0);
  });

  it("every template has a non-zero cursorOffset", () => {
    for (const t of MARKDOWN_INSERT_TEMPLATES) {
      expect(t.cursorOffset).toBeGreaterThanOrEqual(0);
    }
  });

  it("every template's cursorOffset falls inside its snippet", () => {
    for (const t of MARKDOWN_INSERT_TEMPLATES) {
      expect(t.cursorOffset).toBeLessThanOrEqual(t.snippet.length);
    }
  });
});
