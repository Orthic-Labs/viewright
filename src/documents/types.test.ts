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
  it("names an unsaved doc by its first line", () => {
    expect(untitledTitle("Meeting notes for Tuesday\nagenda")).toBe("Meeting notes for Tuesday");
    expect(untitledTitle("We are shipping the redesign today\n\nmore")).toBe(
      "We are shipping the redesign today",
    );
  });

  it("skips leading blank lines and Unicode spaces, and collapses inner whitespace", () => {
    expect(untitledTitle("   \n\t Grocery list\nmilk")).toBe("Grocery list");
    expect(untitledTitle("　 ﻿Report draft")).toBe("Report draft");
    expect(untitledTitle("tab\tseparated\tvalues\r\nnext")).toBe("tab separated values");
  });

  it("caps long first lines at 60 characters", () => {
    const long = "x".repeat(80);
    expect(untitledTitle(long)).toBe(`${"x".repeat(60)}…`);
    expect(untitledTitle(`${"a".repeat(59)}\nb`)).toBe("a".repeat(59));
  });

  it("falls back to Untitled for empty or whitespace-only text", () => {
    expect(untitledTitle("")).toBe("Untitled");
    expect(untitledTitle(" \n\t　 ")).toBe("Untitled");
  });

  it("reads only the head of a very large buffer", () => {
    const big = `Pasted log\n${"line of text ".repeat(400_000)}`;
    expect(untitledTitle(big)).toBe("Pasted log");
  });
});
