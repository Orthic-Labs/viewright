import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const FIXTURE_ROOT = resolve(import.meta.dirname, "fixtures");

describe("Markdown architecture v2 baseline (Packet 00)", () => {
  it("exposes the LF baseline fixture", () => {
    const lfPath = resolve(FIXTURE_ROOT, "architecture-v2.md");
    expect(existsSync(lfPath)).toBe(true);
    const text = readFileSync(lfPath, "utf8");
    // No CRLF in the LF fixture.
    expect(text.includes("\r\n")).toBe(false);
    // Has at least one of every required block kind.
    expect(text).toMatch(/^# /m);
    expect(text).toMatch(/^## /m);
    expect(text).toMatch(/^### /m);
    expect(text).toMatch(/^- /m);
    expect(text).toMatch(/^1\. /m);
    expect(text).toMatch(/^> /m);
    expect(text).toMatch(/^```/m);
    expect(text).toMatch(/^\| /m);
    expect(text).toMatch(/!\[[^\]]*\]\([^)]+\)/);
    expect(text).toMatch(/\[[^\]]+\]\([^)]+\)/);
  });

  it("exposes the CRLF baseline fixture with pure CRLF endings", () => {
    const crlfPath = resolve(FIXTURE_ROOT, "architecture-v2-crlf.md");
    expect(existsSync(crlfPath)).toBe(true);
    const bytes = readFileSync(crlfPath);
    // Every LF must be preceded by CR.
    const crlfCount = bytes.toString("binary").split("\r\n").length - 1;
    const lfCount = bytes.length - bytes.toString("utf8").length;
    void lfCount;
    expect(crlfCount).toBeGreaterThan(0);
    // Bare LF (not preceded by CR) must be absent.
    const text = bytes.toString("utf8");
    const bareLf = /[^\r]\n/.test(text);
    expect(bareLf).toBe(false);
  });

  it("exposes the chapter fixture referencing sample.png", () => {
    const chapterPath = resolve(FIXTURE_ROOT, "chapter.md");
    expect(existsSync(chapterPath)).toBe(true);
    const text = readFileSync(chapterPath, "utf8");
    expect(text).toMatch(/!\[[^\]]*\]\(sample\.png\)/);
  });

  it("exposes a valid sample.png fixture", () => {
    const pngPath = resolve(FIXTURE_ROOT, "sample.png");
    expect(existsSync(pngPath)).toBe(true);
    const bytes = readFileSync(pngPath);
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });
});
