// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { inspectTargetFromClick, webKitSelectedWordTarget } from "./htmlViewerUtils";

// jsdom does not implement elementFromPoint/caretRangeFromPoint, so every test stubs them
// directly on `document` to control the "geometric hit" the way a real browser would report it.
function clickEvent(target: EventTarget): MouseEvent {
  return { clientX: 10, clientY: 10, target } as unknown as MouseEvent;
}

describe("inspectTargetFromClick", () => {
  it("reports an image target for a click on an <img> alone in a paragraph, without requiring a text node", () => {
    // DEFECT 1: an <img> is a void element and is never an ancestor of a text node, so the old
    // code's `parent.closest("img[src]")` (parent derived from a text node) could never match,
    // and an image-only paragraph has no text node at all, so the old code's `if (!text) return
    // null` killed the report before the image was even considered.
    document.body.innerHTML = `<p id="p"><img id="img1" src="/pics/cat.png"></p>`;
    const img = document.getElementById("img1") as HTMLImageElement;
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => img;

    const result = inspectTargetFromClick(document, window, clickEvent(img));

    // FAILS against current (pre-fix) code: returns null (no text node exists to anchor the
    // early-return check, and even if it didn't, closest("img[src]") from a text node's parent
    // can never reach a void <img>).
    // PASSES after the fix: the image is derived from the geometric hit element itself.
    expect(result).not.toBeNull();
    expect(result?.src).toBe(img.getAttribute("src"));
  });

  it("does not attribute a click to the wrong link when the geometric hit lands on the shared block instead of a specific anchor", () => {
    // DEFECT 2: when the tree-walker fallback is rooted at a block containing multiple links (a
    // realistic geometric-hit outcome when elementFromPoint resolves to the shared container
    // rather than the innermost anchor, e.g. under CSS zoom or sub-pixel rounding), it returns
    // the block's FIRST text node in document order and the old code derived the anchor from
    // THAT node's parent — reporting the FIRST link's href even though the click's geometric hit
    // (targetElement) was the block, not that link. Because the parent resolves hrefs by
    // exactly-one-match, this reports a real, existing, but WRONG link — the one the user never
    // clicked — which the parent would then successfully (and wrongly) mutate.
    document.body.innerHTML = `<p id="p"><a id="a1" href="/one">First</a> and <a id="a2" href="/two">Second</a></p>`;
    const p = document.getElementById("p") as HTMLParagraphElement;
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => p;

    const result = inspectTargetFromClick(document, window, clickEvent(p));

    // FAILS against current (pre-fix) code: returns href "/one" — the FIRST link's href, derived
    // from the fallback walker's first text node — even though nothing establishes the user
    // clicked the first link specifically.
    // PASSES after the fix: href is derived from `targetElement.closest("a[href]")` instead of
    // the text node's parent; since the geometric hit (the shared <p>) has no ancestor-or-self
    // anchor, no anchor is reported at all rather than the wrong one. It must never equal the
    // first link's href.
    expect(result?.href).not.toBe("/one");
    expect(result?.href).toBeUndefined();
  });

  it("resolves the correct link's href when the geometric hit lands precisely on that anchor", () => {
    // Companion regression test to the case above: when the geometric hit IS a specific anchor
    // (or a descendant of it), the reported href must reflect THAT anchor — never a different
    // link in the same block. This exercises the exact simulation of "click on a paragraph with
    // two different links, geometric hit on the second <a>": elementFromPoint returns the second
    // anchor directly.
    document.body.innerHTML = `<p id="p"><a id="a1" href="/one">First</a> and <a id="a2" href="/two">Second</a></p>`;
    const a2 = document.getElementById("a2") as HTMLAnchorElement;
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => a2;

    const result = inspectTargetFromClick(document, window, clickEvent(a2));

    expect(result?.href).toBe("/two");
    expect(result?.href).not.toBe("/one");
  });

  it("reports plain text with no href or src when the click lands on ordinary text", () => {
    document.body.innerHTML = `<p id="p">Just plain text here.</p>`;
    const p = document.getElementById("p") as HTMLParagraphElement;
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => p;

    const result = inspectTargetFromClick(document, window, clickEvent(p));

    expect(result).not.toBeNull();
    expect(result?.text).toBe("Just plain text here.");
    expect(result?.href).toBeUndefined();
    expect(result?.src).toBeUndefined();
  });
});

describe("webKitSelectedWordTarget", () => {
  const selectWord = (node: Text, from: number, to: number) => {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection;
  };

  it("reports the authored block for a native word selection", () => {
    document.body.innerHTML = `<ul><li id="item">Circle a button</li></ul>`;
    const item = document.getElementById("item")!;
    expect(webKitSelectedWordTarget(selectWord(item.firstChild as Text, 0, 6))).toBe(item);
  });

  it("ignores word selections inside the open block editor's own scaffold", () => {
    // An open <li> editor renders `ul > li > p` inside the authored <li>; selecting a word there
    // is editing, and its nested path never maps to source.
    document.body.innerHTML = `<ul><li class="ProseMirror" contenteditable="true"><ul><li><p id="inner">Circle a button</p></li></ul></li></ul>`;
    const inner = document.getElementById("inner")!;
    expect(webKitSelectedWordTarget(selectWord(inner.firstChild as Text, 0, 6))).toBeNull();
  });
});
