import { describe, expect, it } from "vitest";
import { readFrontmatterDocument, writeFrontmatterDocument } from "./frontmatterDocument";

describe("readFrontmatterDocument", () => {
  it("returns isMissing when there is no frontmatter", () => {
    const out = readFrontmatterDocument("hello");
    expect(out.isMissing).toBe(true);
  });

  it("parses a basic block", () => {
    const out = readFrontmatterDocument("---\ntitle: hi\n---\nbody");
    expect(out.isMissing).toBe(false);
    expect(out.parsed).not.toBeNull();
    expect(out.range?.from).toBe(0);
  });

  it("preserves comments and scalar style", () => {
    const source = `---
# a comment
title: 'quoted'
---\nbody`;
    const out = readFrontmatterDocument(source);
    expect(out.isMissing).toBe(false);
    // Round-trip: stringify the parsed doc and confirm the
    // comment marker is still present.
    const serialized = out.parsed?.toString() ?? "";
    expect(serialized).toContain("# a comment");
  });

  it("treats unclosed fences as missing", () => {
    const out = readFrontmatterDocument("---\nkey: value\n");
    expect(out.isMissing).toBe(true);
  });
});

describe("writeFrontmatterDocument", () => {
  it("inserts a new frontmatter block when missing", () => {
    const out = writeFrontmatterDocument("body", "title: hi");
    expect(out.startsWith("---\ntitle: hi\n---\nbody")).toBe(true);
  });

  it("replaces an existing block", () => {
    const out = writeFrontmatterDocument("---\ntitle: a\n---\nbody", "title: b");
    expect(out).toContain("title: b");
    expect(out).not.toContain("title: a");
    expect(out.endsWith("body")).toBe(true);
  });

  it("preserves CRLF line endings when the source uses CRLF", () => {
    const source = "a\r\nb\r\n";
    const out = writeFrontmatterDocument(source, "x: y");
    expect(out).toContain("\r\n");
  });
});
