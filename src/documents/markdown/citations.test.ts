import { describe, expect, it } from "vitest";
import { parseCslJson, parseBibTeX } from "./citations/parser";
import {
  buildBibliographyMap,
  formatBibliographyEntry,
  formatCitation,
} from "./citations/formatter";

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
