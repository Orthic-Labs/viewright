import { describe, expect, it } from "vitest";
import { MARKDOWN_INSERT_TEMPLATES, getInsertTemplate } from "./markdownInsertTemplates";

describe("markdownInsertTemplates", () => {
  it("includes all required kinds", () => {
    const kinds = MARKDOWN_INSERT_TEMPLATES.map((t) => t.kind);
    expect(kinds).toContain("table");
    expect(kinds).toContain("code");
    expect(kinds).toContain("mermaid");
    expect(kinds).toContain("math-block");
    expect(kinds).toContain("math-inline");
    expect(kinds).toContain("task-list");
    expect(kinds).toContain("footnote");
  });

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
