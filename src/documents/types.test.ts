import { describe, expect, it } from "vitest";
import {
  displayTitle,
  formatFromPath,
  isUnsupportedBinary,
  safeFileStem,
  untitledTitle,
} from "./types";

describe("document type detection", () => {
  it("recognizes common standalone image formats as image documents", () => {
    for (const name of [
      "photo.png",
      "portrait.JPG",
      "scan.jpeg",
      "cover.webp",
      "diagram.svg",
      "icon.ico",
      "bitmap.bmp",
      "animation.gif",
      "image.avif",
    ]) {
      expect(formatFromPath(name)).toBe("image");
      expect(isUnsupportedBinary(name)).toBe(false);
    }
  });

  it("keeps unsupported binary formats blocked", () => {
    expect(isUnsupportedBinary("archive.zip")).toBe(true);
    expect(isUnsupportedBinary("slides.pptx")).toBe(true);
  });

  it("does not silently classify unknown extensions as text", () => {
    expect(formatFromPath("notes.customext")).toBe("unknown");
    expect(formatFromPath("README.")).toBe("unknown");
    expect(formatFromPath("README..")).toBe("unknown");
  });

  it("opens JSON Lines and friends as plain text instead of rejecting them", () => {
    for (const name of [
      "events.jsonl",
      "events.NDJSON",
      "with-comments.json5",
      "app.properties",
      "captions.srt",
      "captions.vtt",
      ".dockerignore",
    ]) {
      expect(formatFromPath(name)).toBe("txt");
    }
  });

  it("treats extensionless files as text like the native document reader", () => {
    for (const path of ["LICENSE", "README", "/tmp/LICENSE", "/tmp.dir/LICENSE", ".profile"]) {
      expect(formatFromPath(path)).toBe("txt");
    }
  });

  it("strips image extensions from display titles", () => {
    expect(displayTitle("D:/Pictures/summer.photo.JPG")).toBe("summer.photo");
    expect(displayTitle("C:/icons/viewright.svg")).toBe("viewright");
  });
});

describe("safeFileStem", () => {
  const BACKSLASH = String.fromCharCode(92);
  const BELL = String.fromCharCode(7);

  it("keeps an ordinary title (spaces and hyphens preserved)", () => {
    expect(safeFileStem("Project plan")).toBe("Project plan");
    expect(safeFileStem("notes-2026")).toBe("notes-2026");
  });

  it("strips path separators and Windows-illegal characters", () => {
    expect(safeFileStem("a/b:c")).toBe("abc");
    expect(safeFileStem(`a${BACKSLASH}b*c?d"e<f>g|h`)).toBe("abcdefgh");
  });

  it("strips control characters", () => {
    expect(safeFileStem(`a${BELL}b`)).toBe("ab");
  });

  it("trims leading/trailing dots and spaces and collapses whitespace", () => {
    expect(safeFileStem("  ..Hello   world.. ")).toBe("Hello world");
  });

  it("caps length at 50 characters", () => {
    expect(safeFileStem("x".repeat(200))).toHaveLength(50);
  });

  it("rejects Windows reserved device names (case-insensitive)", () => {
    expect(safeFileStem("CON")).toBeNull();
    expect(safeFileStem("nul")).toBeNull();
    expect(safeFileStem("Com1")).toBeNull();
    expect(safeFileStem("LPT9")).toBeNull();
    // ...but a name that merely starts with a reserved word is fine.
    expect(safeFileStem("console")).toBe("console");
  });

  it("returns null when nothing usable remains (caller falls back to 'untitled')", () => {
    expect(safeFileStem("")).toBeNull();
    expect(safeFileStem("///")).toBeNull();
    expect(safeFileStem("   ...   ")).toBeNull();
  });
});

describe("untitledTitle", () => {
  // The previous whole-buffer implementation, kept as the behavioural reference.
  const reference = (text: string) => {
    const t = text.trim();
    if (!t) return "Untitled";
    const words = t.split(/\s+/).slice(0, 2).join(" ");
    return (words.length > 28 ? `${words.slice(0, 28)}…` : words) || "Untitled";
  };

  it("names by the first two words", () => {
    expect(untitledTitle("Meeting notes for Tuesday")).toBe("Meeting notes");
    expect(untitledTitle("hello\n\n\tworld again")).toBe("hello world");
  });

  it("skips leading whitespace, including Unicode spaces", () => {
    expect(untitledTitle("   \n\t Grocery list\nmilk")).toBe("Grocery list");
    expect(untitledTitle("　 ﻿Report draft")).toBe("Report draft");
  });

  it("returns a single word as-is", () => {
    expect(untitledTitle("Solo")).toBe("Solo");
    expect(untitledTitle("  Solo  \n")).toBe("Solo");
  });

  it("truncates titles longer than 28 characters with an ellipsis", () => {
    expect(untitledTitle("Supercalifragilisticexpialidocious rest")).toBe(
      "Supercalifragilisticexpialid…",
    );
    expect(untitledTitle("Twelve-chars twenty-chars-exactly!! x")).toBe(
      "Twelve-chars twenty-chars-ex…",
    );
    expect(untitledTitle("a".repeat(28))).toBe("a".repeat(28));
    expect(untitledTitle("a".repeat(29))).toBe(`${"a".repeat(28)}…`);
  });

  it("falls back to Untitled for empty or whitespace-only text", () => {
    expect(untitledTitle("")).toBe("Untitled");
    expect(untitledTitle(" \n\t　 ")).toBe("Untitled");
  });

  it("matches the whole-buffer reference on edge cases", () => {
    const cases = [
      "a b",
      "a",
      "ab cd ef",
      `x${" ".repeat(2000)}y`,
      `${" ".repeat(5000)}late start here`,
      `${"w".repeat(27)} ${"z".repeat(40)}`,
      `${"w".repeat(28)} z`,
      `${"w".repeat(10)}\r\n${"z".repeat(17)}`,
      `${"w".repeat(10)}\r\n${"z".repeat(18)}`,
      "😀😀 emoji words",
      "one two three",
      "tab\tseparated\tvalues",
    ];
    for (const text of cases) {
      expect(untitledTitle(text), JSON.stringify(text)).toBe(reference(text));
    }
  });

  it("reads only the head of a very large buffer", () => {
    const big = `Pasted log ${"line of text ".repeat(400_000)}`;
    expect(untitledTitle(big)).toBe("Pasted log");
  });
});
