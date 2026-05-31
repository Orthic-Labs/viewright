import { describe, expect, it } from "vitest";
import { indentSelection } from "./textEditing";

describe("indentSelection", () => {
  it("indents every selected line and preserves the selected text range", () => {
    const result = indentSelection("alpha\nbeta\ngamma", 2, 10, "indent");

    expect(result).toEqual({
      value: "  alpha\n  beta\ngamma",
      start: 4,
      end: 14,
    });
  });

  it("outdents selected lines without deleting non-indent characters", () => {
    const result = indentSelection("  alpha\n beta\n\tgamma\ndelta", 0, 20, "outdent");

    expect(result).toEqual({
      value: "alpha\nbeta\ngamma\ndelta",
      start: 0,
      end: 16,
    });
  });

  it("leaves text unchanged when outdenting lines without indentation", () => {
    const result = indentSelection("alpha\nbeta", 1, 8, "outdent");

    expect(result).toEqual({
      value: "alpha\nbeta",
      start: 1,
      end: 8,
    });
  });

  it("moves a collapsed caret after the inserted indent", () => {
    const result = indentSelection("alpha", 0, 0, "indent");

    expect(result).toEqual({
      value: "  alpha",
      start: 2,
      end: 2,
    });
  });
});
