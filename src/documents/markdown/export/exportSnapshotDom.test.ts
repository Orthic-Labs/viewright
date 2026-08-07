// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { snapshotMarkdownDom } from "./exportSnapshotDom";

describe("snapshotMarkdownDom", () => {
  it("removes controls & scripts, freezes tasks, & expands details", () => {
    const article = document.createElement("article");
    article.innerHTML =
      '<button>Copy</button><script>boom()</script><input type="checkbox" checked><details><summary>More</summary><p>Body</p></details>';
    document.body.append(article);
    const result = snapshotMarkdownDom(article, { remoteImages: "preserve" });
    expect(result.fragment).not.toContain("<button");
    expect(result.fragment).not.toContain("<script");
    expect(result.fragment).toContain("☑");
    expect(result.fragment).toContain('<details open=""');
    article.remove();
  });

  it("warns for retained remote images & can replace them", () => {
    const article = document.createElement("article");
    article.innerHTML = '<img src="https://example.com/a.png" alt="cover">';
    const kept = snapshotMarkdownDom(article, { remoteImages: "preserve" });
    expect(kept.warnings).toEqual(["Remote image retained: https://example.com/a.png"]);
    const omitted = snapshotMarkdownDom(article, { remoteImages: "omit" });
    expect(omitted.fragment).toContain("[Image omitted: cover]");
    expect(omitted.fragment).not.toContain("<img");
  });

  it("rejects unresolved local images", () => {
    const article = document.createElement("article");
    article.innerHTML = '<img src="./local.png">';
    expect(() => snapshotMarkdownDom(article, { remoteImages: "preserve" })).toThrow(
      "unresolved local image",
    );
  });
});
