import { describe, expect, it } from "vitest";
import { documentRouterPropsEqual } from "./DocumentRouter";
import type { LoadedDocument } from "./types";

const doc = (format: LoadedDocument["format"]): LoadedDocument => ({
  path: `/test/file.${format}`,
  displayName: `file.${format}`,
  format,
  content: "body",
});

const props = (format: LoadedDocument["format"], active: boolean, findBar?: unknown) => ({
  doc: doc(format),
  active,
  view: "preview" as const,
  text: "body",
  findBar,
});

describe("documentRouterPropsEqual", () => {
  it.each(["web"] as const)(
    "keeps a warm %s viewer isolated from active-only wrapper changes",
    (format) => {
      const previous = props(format, false);
      expect(documentRouterPropsEqual(previous, { ...previous, active: true })).toBe(true);
    },
  );

  it.each(["pdf", "image", "html", "docx", "mdx", "md", "txt"] as const)(
    "rerenders %s when active changes because the viewer owns active side effects",
    (format) => {
      const previous = props(format, false);
      expect(documentRouterPropsEqual(previous, { ...previous, active: true })).toBe(false);
    },
  );

  it("rerenders when the viewer-hosted find bar changes", () => {
    const previous = props("txt", true);
    expect(documentRouterPropsEqual(previous, { ...previous, findBar: { type: "find" } })).toBe(
      false,
    );
  });

  it("rerenders HTML router when view-change callback changes", () => {
    const previous = props("html", true);
    const onChangeView = () => {};
    expect(documentRouterPropsEqual(previous, { ...previous, onChangeView })).toBe(false);
  });

  it.each(["image", "web"] as const)(
    "ignores find-bar changes for %s because it is not passed to that viewer",
    (format) => {
      const previous = props(format, false);
      expect(documentRouterPropsEqual(previous, { ...previous, findBar: { type: "find" } })).toBe(
        true,
      );
    },
  );
});
