import { describe, expect, it } from "vitest";
import { effectiveReadEdit, hasReadEditMode } from "./ReadEditControl";

describe("effectiveReadEdit", () => {
  it("has no Read/Edit switch for plain text, which is simply editable", () => {
    expect(hasReadEditMode("txt")).toBe(false);
    expect(effectiveReadEdit({ path: "/d/notes.txt", format: "txt" }, undefined)).toBe("edit");
  });

  it("opens new untitled documents in Edit so you can type straight away", () => {
    expect(effectiveReadEdit({ path: "untitled:1", format: "md" }, undefined)).toBe("edit");
  });

  it("opens existing files in Read and respects an explicit choice", () => {
    expect(effectiveReadEdit({ path: "/d/a.md", format: "md" }, undefined)).toBe("read");
    expect(effectiveReadEdit({ path: "/d/a.md", format: "md" }, "edit")).toBe("edit");
    expect(effectiveReadEdit({ path: "untitled:1", format: "md" }, "read")).toBe("read");
  });
});
