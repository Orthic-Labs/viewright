import { beforeEach, describe, expect, it } from "vitest";
import {
  clearMarkdownParseCache,
  getMarkdownParseCacheEntryCount,
  parseToTree,
} from "./parseMarkdown";
import {
  clearMarkdownToPmDocCache,
  getMarkdownPmDocCacheEntryCount,
  markdownToPmDoc,
} from "./markdownHybridMarkdown";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import {
  clearMarkdownProjectionCache,
  getMarkdownProjectionCacheEntryCount,
  projectMarkdownToPm,
} from "./projection/MarkdownProjection";
import { markdownHybridSchema } from "./markdownHybridSchema";

describe("Markdown bounded caches", () => {
  beforeEach(() => {
    clearMarkdownParseCache();
    clearMarkdownToPmDocCache();
    clearMarkdownProjectionCache();
  });

  it("bounds parsed trees at eight entries", () => {
    for (let i = 0; i < 12; i++) parseToTree(`# ${i}`);
    expect(getMarkdownParseCacheEntryCount()).toBe(8);
  });

  it("bounds PM projections at four entries", () => {
    for (let i = 0; i < 8; i++) markdownToPmDoc(`# ${i}`);
    expect(getMarkdownPmDocCacheEntryCount()).toBe(4);
  });

  it("reports live core projection cache entries & clears deterministically", () => {
    const one = MarkdownDocumentCore.create({ documentId: "one", initialLogicalSource: "# One" });
    const two = MarkdownDocumentCore.create({ documentId: "two", initialLogicalSource: "# Two" });
    projectMarkdownToPm(one, markdownHybridSchema);
    projectMarkdownToPm(two, markdownHybridSchema);
    expect(getMarkdownProjectionCacheEntryCount()).toBe(2);
    clearMarkdownProjectionCache();
    expect(getMarkdownProjectionCacheEntryCount()).toBe(0);
  });
});
