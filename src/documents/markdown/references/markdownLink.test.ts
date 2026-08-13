import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  applyMarkdownLinkCommand,
  buildMarkdownInlineLink,
  buildMarkdownLinkEdit,
  isAllowedLinkDestination,
  parseLinkSyntax,
  relativeMarkdownLinkPath,
  resolveMarkdownLinkModel,
  validateLinkDestination,
} from "./markdownLink";

describe("markdown link URL model", () => {
  it("allows supported schemes, relative paths, and fragments", () => {
    for (const value of [
      "https://example.com",
      "mailto:team@example.com",
      "tel:+1555",
      "notes/a.md",
      "#details",
    ]) {
      expect(isAllowedLinkDestination(value)).toBe(true);
    }
    for (const value of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,alert(1)",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://example.com",
    ]) {
      expect(isAllowedLinkDestination(value)).toBe(false);
    }
    expect(isAllowedLinkDestination("//example.com")).toBe(false);
    expect(validateLinkDestination("  https://example.com  ")).toEqual({
      valid: true,
      value: "https://example.com",
    });
  });

  it("escapes labels, destinations, titles, spaces, parentheses, and backslashes", () => {
    const markdown = buildMarkdownInlineLink("Read [this]", "docs/a (copy)\\draft.md", 'A "note"');
    expect(markdown).toBe('[Read \\[this\\]](docs/a%20\\(copy\\)\\\\draft.md "A \\"note\\"")');
    expect(parseLinkSyntax(markdown)).toEqual({
      label: "Read [this]",
      destination: "docs/a (copy)\\draft.md",
      title: 'A "note"',
    });
  });

  it("wraps selected text, defaults collapsed text to address, and preserves direction", () => {
    const selected = resolveMarkdownLinkModel({
      source: "Read this",
      selection: { anchor: 0, head: 4 },
    });
    const selectedEdit = buildMarkdownLinkEdit(selected, {
      text: selected.text,
      address: "https://example.com",
      title: "",
    });
    expect(selectedEdit.ok && selectedEdit.edit.insert).toBe("[Read](https://example.com)");
    expect(selectedEdit.ok && selectedEdit.selection).toEqual({ anchor: 1, head: 5 });
    const reversed = resolveMarkdownLinkModel({
      source: "Read this",
      selection: { anchor: 4, head: 0 },
    });
    const reversedEdit = buildMarkdownLinkEdit(reversed, {
      text: reversed.text,
      address: "https://example.com",
      title: "",
    });
    expect(reversedEdit.ok && reversedEdit.selection).toEqual({ anchor: 5, head: 1 });

    const collapsed = resolveMarkdownLinkModel({
      source: "Read this",
      selection: { anchor: 4, head: 4 },
    });
    const collapsedEdit = buildMarkdownLinkEdit(collapsed, {
      text: "",
      address: "#details",
      title: "",
    });
    expect(collapsedEdit.ok && collapsedEdit.edit.insert).toBe("[#details](#details)");
  });

  it("opens existing links in edit mode and removes only their wrapper", () => {
    const source = 'Before [Docs](docs/a%20b.md "Guide") after';
    const linkFrom = source.indexOf("[");
    const linkTo = source.indexOf(" after");
    const model = resolveMarkdownLinkModel({
      source,
      selection: { anchor: linkFrom + 2, head: linkFrom + 2 },
      links: [{ kind: "link", range: { from: linkFrom, to: linkTo } }],
    });
    expect(model.mode).toBe("edit");
    expect(model.address).toBe("docs/a b.md");
    expect(model.title).toBe("Guide");
    const edited = buildMarkdownLinkEdit(model, {
      text: "Documentation",
      address: "#guide",
      title: "Updated",
    });
    expect(edited.ok && edited.edit.insert).toBe('[Documentation](#guide "Updated")');
    const removed = buildMarkdownLinkEdit(model, { text: "", address: "", title: "" }, true);
    expect(removed.ok && source.slice(removed.edit.from, removed.edit.to)).toBe(
      '[Docs](docs/a%20b.md "Guide")',
    );
    expect(removed.ok && removed.edit.insert).toBe("Docs");
    expect(removed.ok && removed.selection).toEqual({ anchor: 11, head: 11 });
  });

  it("returns protected fallback instead of pretending a link is editable", () => {
    const model = resolveMarkdownLinkModel({
      source: "```x\n[Docs](docs.md)\n```",
      selection: { anchor: 8, head: 8 },
      protectedRanges: [{ from: 0, to: 25, reason: "Code blocks are source-only." }],
    });
    expect(model.mode).toBe("protected");
    expect(buildMarkdownLinkEdit(model, { text: "Docs", address: "docs.md", title: "" })).toEqual({
      ok: false,
      error: "Code blocks are source-only.",
    });
  });

  it("computes local paths relative to document parent", () => {
    expect(relativeMarkdownLinkPath("/docs/readme.md", "/docs/sub/chapter.md")).toBe(
      "sub/chapter.md",
    );
    expect(relativeMarkdownLinkPath("/docs/sub/readme.md", "/docs/chapter.md")).toBe(
      "../chapter.md",
    );
    expect(relativeMarkdownLinkPath(undefined, "/docs/chapter.md")).toBeNull();
    expect(relativeMarkdownLinkPath("C:\\docs\\readme.md", "C:\\docs\\sub\\chapter.md")).toBe(
      "sub/chapter.md",
    );
    expect(relativeMarkdownLinkPath("C:\\docs\\sub\\readme.md", "C:\\docs\\chapter.md")).toBe(
      "../chapter.md",
    );
  });

  it("commits a single core command for apply", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/docs/readme.md",
      initialLogicalSource: "Read",
    });
    const model = resolveMarkdownLinkModel({ source: "Read", selection: { anchor: 0, head: 4 } });
    const result = applyMarkdownLinkCommand(core, model, {
      text: "Read",
      address: "https://example.com",
      title: "",
    });
    expect(result.ok).toBe(true);
    expect(core.snapshot().logicalSource).toBe("[Read](https://example.com)");
    expect(result.ok && result.summary.forwardEdits).toHaveLength(1);
    expect(result.ok && result.summary.selectionHint).toEqual({
      surface: "prosemirror",
      nodeId: null,
      anchor: 1,
      head: 5,
      assoc: 1,
    });
  });

  it("preserves soft wraps, nested marks, & atom-adjacent labels", () => {
    expect(buildMarkdownInlineLink("**Bold**", "docs.md")).toBe("[**Bold**](docs.md)");
    expect(buildMarkdownInlineLink("*soft\nwrap*", "#details")).toBe("[*soft\nwrap*](#details)");
    expect(buildMarkdownInlineLink("[[atom]] Docs", "docs.md")).toBe(
      "[\\[\\[atom\\]\\] Docs](docs.md)",
    );
  });
});
