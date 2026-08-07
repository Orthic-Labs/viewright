import { describe, expect, it } from "vitest";
import { parseToTree } from "./parseMarkdown";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";
import { parseCslJson, parseBibTeX } from "./citations/parser";
import {
  buildBibliographyMap,
  formatBibliographyEntry,
  formatCitation,
} from "./citations/formatter";

function paragraph(source: string) {
  const tree = parseToTree(source);
  const first = tree.children[0];
  if (!first || first.type !== "paragraph") throw new Error("Expected paragraph");
  return first;
}

describe("citation syntax", () => {
  it("parses a simple citation", () => {
    const p = paragraph("See [@knuth74].");
    const children = (
      p as unknown as {
        children: { type: string; key?: string; locator?: string; value?: string }[];
      }
    ).children;
    expect(children).toHaveLength(3);
    expect(children[1]).toMatchObject({ type: "citation", key: "knuth74", locator: undefined });
  });

  it("parses a citation with a locator", () => {
    const p = paragraph("See [@knuth74 p.12].");
    const children = (
      p as unknown as { children: { type: string; key?: string; locator?: string }[] }
    ).children;
    expect(children[1]).toMatchObject({ type: "citation", key: "knuth74", locator: "p.12" });
  });

  it("round-trips a citation through the hybrid editor", () => {
    const source = "See [@knuth74 p.12].";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });

  it("round-trips a bibliography marker", () => {
    const source = "[bibliography]";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });
});

describe("CSL-JSON parser", () => {
  it("parses a CSL-JSON array", () => {
    const entries = parseCslJson(JSON.stringify([{ id: "x", type: "book", title: "Book" }]));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe("x");
  });

  it("parses a wrapped references object", () => {
    const entries = parseCslJson(JSON.stringify({ references: [{ id: "y", type: "article" }] }));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe("y");
  });
});

describe("BibTeX parser", () => {
  it("parses a BibTeX article entry", () => {
    const source = `@article{key, title={Title}, author={Doe, Jane}, journal={J}, year={2020}}`;
    const entries = parseBibTeX(source);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: "key", type: "article-journal", title: "Title" });
  });
});

describe("citation formatter", () => {
  const entry = {
    id: "k",
    type: "book",
    title: "The Book",
    author: [{ family: "Doe", given: "Jane" }],
    issued: { "date-parts": [[2021]] },
  };

  it("formats an in-text citation", () => {
    expect(formatCitation(entry)).toBe("(Doe, Jane, 2021)");
  });

  it("formats a citation with a locator", () => {
    expect(formatCitation(entry, "p.12")).toBe("(Doe, Jane, 2021, p.12)");
  });

  it("formats a bibliography entry", () => {
    expect(formatBibliographyEntry(entry)).toContain("Doe, Jane");
    expect(formatBibliographyEntry(entry)).toContain("(2021)");
  });

  it("builds a bibliography map keyed by id", () => {
    const map = buildBibliographyMap([entry as unknown as import("./citations/types").CslEntry]);
    expect(map.get("k")).toBe(entry);
  });
});
