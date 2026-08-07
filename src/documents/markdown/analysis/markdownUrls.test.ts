import { describe, expect, it } from "vitest";
import { isLocalMarkdownReference, splitMarkdownUrl } from "./markdownUrls";

describe("isLocalMarkdownReference", () => {
  it("treats relative paths as local", () => {
    expect(isLocalMarkdownReference("folder/file.md")).toBe(true);
    expect(isLocalMarkdownReference("./file.md")).toBe(true);
    expect(isLocalMarkdownReference("../sibling.md")).toBe(true);
  });
  it("treats fragment-only references as local", () => {
    expect(isLocalMarkdownReference("#section")).toBe(true);
  });
  it("rejects http(s) URLs", () => {
    expect(isLocalMarkdownReference("https://example.com")).toBe(false);
    expect(isLocalMarkdownReference("http://example.com")).toBe(false);
  });
  it("rejects protocol-relative URLs", () => {
    expect(isLocalMarkdownReference("//example.com")).toBe(false);
  });
  it("rejects mailto: and tel:", () => {
    expect(isLocalMarkdownReference("mailto:x@y.com")).toBe(false);
    expect(isLocalMarkdownReference("tel:+15551234")).toBe(false);
  });
  it("rejects data: URLs", () => {
    expect(isLocalMarkdownReference("data:image/png;base64,xxx")).toBe(false);
  });
  it("rejects empty input", () => {
    expect(isLocalMarkdownReference("")).toBe(false);
  });
});

describe("splitMarkdownUrl", () => {
  it("returns null fragment when no hash present", () => {
    expect(splitMarkdownUrl("folder/file.md")).toEqual({
      pathPart: "folder/file.md",
      fragment: null,
    });
  });
  it("returns the fragment when hash present", () => {
    expect(splitMarkdownUrl("folder/file.md#section")).toEqual({
      pathPart: "folder/file.md",
      fragment: "section",
    });
  });
  it("decodes URL-encoded path characters", () => {
    expect(splitMarkdownUrl("folder%20with%20spaces/file.md").pathPart).toBe(
      "folder with spaces/file.md",
    );
  });
  it("returns null fragment for an empty fragment", () => {
    expect(splitMarkdownUrl("file.md#").fragment).toBeNull();
  });
});
