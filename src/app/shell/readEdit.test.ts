import { describe, expect, it } from "vitest";
import { effectiveReadEdit } from "./readEdit";

describe("effectiveReadEdit", () => {
  it("opens every editable format editable, with no mode switch", () => {
    for (const format of ["md", "mdx", "txt", "html", "docx", "pdf", "image"] as const) {
      expect(effectiveReadEdit({ format })).toBe("edit");
    }
  });

  it("keeps web previews read-only", () => {
    expect(effectiveReadEdit({ format: "web" })).toBe("read");
  });
});
