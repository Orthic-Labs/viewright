import { describe, expect, it } from "vitest";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";

describe("hybrid Markdown images", () => {
  it("keeps mdast image paragraphs editable instead of routing them to raw_block", () => {
    const source = "before ![alt text](images/pic.png \"Title\") after";
    const doc = markdownToPmDoc(source);
    const paragraph = doc.child(0)!;

    expect(paragraph.type.name).toBe("paragraph");
    expect(paragraph.child(1)?.type.name).toBe("image");
    expect(paragraph.child(1)?.attrs).toMatchObject({
      src: "images/pic.png",
      alt: "alt text",
      title: "Title",
    });
    expect(pmDocToMarkdown(doc)).toBe(source);
  });
});
