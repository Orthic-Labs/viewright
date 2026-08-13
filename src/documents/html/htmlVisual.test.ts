// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { htmlVisualSchema, parseHtmlToPm } from "./htmlPmParse";
import { createHtmlPatchForDoc, applyHtmlRawIslandPatch, StaleRevisionError } from "./htmlSourcePatch";
import { sanitizeHtmlForVisual, projectHtmlForVisual } from "./htmlVisualSanitize";
import { getVisualEligibility } from "./htmlVisualEligibility";
import { buildHtmlShellInfo, getBodyTextNodeLocations } from "./sourceMap";
import { bytesToBase64 } from "./htmlVisualTransactions";
import { isAllowedVisualHref, isAllowedVisualImageSource } from "./htmlVisualSanitize";

function docWithChildren(sourceDoc: ReturnType<typeof parseHtmlToPm>, children: ReturnType<typeof parseHtmlToPm>["content"]) {
  return htmlVisualSchema.nodes.doc.create(sourceDoc.attrs, children);
}

describe("HTML Visual eligibility + projection", () => {
  it("encodes multi-megabyte typed image bytes in bounded chunks", () => {
    const bytes = new Uint8Array(2 * 1024 * 1024 + 17);
    bytes.fill(0xab);
    const encoded = bytesToBase64(bytes);
    expect(atob(encoded).length).toBe(bytes.length);
  });

  it("keeps links and image sources inert until explicit safe controls validate them", () => {
    expect(isAllowedVisualHref("javascript:alert(1)")).toBe(false);
    expect(isAllowedVisualHref("https://example.test/docs")).toBe(true);
    expect(isAllowedVisualImageSource("javascript:alert(1)")).toBe(false);
    expect(isAllowedVisualImageSource("assets/photo.png")).toBe(true);
  });

  it("maps parse5 shell and body text locations without regex scoring", () => {
    const source = `<!doctype html>\n<html><head><style>.x{color:red}</style><script>window.x=1</script></head><body>\n<p>Same</p>\n<p>Same</p>\n</body></html>`;
    const shell = buildHtmlShellInfo(source);
    expect(source.slice(shell.bodyInner.start, shell.bodyInner.end)).toBe("\n<p>Same</p>\n<p>Same</p>\n");
    expect(getBodyTextNodeLocations(source).map((node) => node.text)).toEqual(["\n", "Same", "\n", "Same", "\n"]);
    expect(source.slice(shell.head.start, shell.head.end)).toContain("window.x=1");
  });

  it("keeps H1 fully eligible documents distinct from H2 mixed documents", () => {
    const full = getVisualEligibility("<html><head><style>.x{}</style></head><body><p>Safe</p></body></html>");
    const mixed = getVisualEligibility("<html><body><p>Safe</p><script>window.bad=1</script><x-widget>raw</x-widget></body></html>");
    expect(full).toMatchObject({ eligible: true, fullyEligible: true });
    expect(mixed).toMatchObject({ eligible: true, fullyEligible: false });
  });

  it("keeps common main content Safe-renderable while marking it H2 mixed", () => {
    const result = getVisualEligibility("<html><body><main><p>Safe shell content</p></main></body></html>");
    expect(result).toMatchObject({ eligible: true, fullyEligible: false });
    expect(result.reason).toContain("<main>");
  });

  it("projects locked source as inert raw islands", () => {
    const body = `<p>Safe</p><script>alert(1)</script><x-widget data-x="1">raw</x-widget>`;
    const projected = projectHtmlForVisual(body);
    expect(projected).toContain("data-vr-raw-island");
    expect(projected).toContain("data-vr-raw-start");
    expect(sanitizeHtmlForVisual(projected)).not.toMatch(/<script>[^<]*<\/script>/i);
    const doc = parseHtmlToPm(body);
    expect(doc.childCount).toBe(3);
    expect(doc.child(1).type.name).toBe("raw_html_island");
    expect(doc.child(1).attrs.raw).toBe("<script>alert(1)</script>");
  });

  it("strips active Visual payloads while allowing source to remain untouched", () => {
    const clean = sanitizeHtmlForVisual(`<p onclick="bad()">x</p><a href="javascript:alert(1)">bad</a><img src="https://remote.test/x.png" onerror="bad()">`);
    expect(clean).not.toMatch(/on\w+\s*=/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toContain("https://remote.test");
    expect(clean).toContain("<p>x</p>");
  });
});

describe("HTML Visual source patches", () => {
  it.each([100 * 1024, 1024 * 1024])("maps %s-byte eligible body edits to one text range", (size) => {
    const text = "x".repeat(size);
    const body = `<p>${text}</p>`;
    const previous = parseHtmlToPm(body);
    const nextParagraph = htmlVisualSchema.nodes.paragraph.create(null, [htmlVisualSchema.text(`${text}y`)]);
    const next = docWithChildren(previous, [nextParagraph]);
    const patch = createHtmlPatchForDoc(body, previous, next);
    expect(patch).toMatchObject({ range: { start: 3, end: 3 + text.length }, text: `${text}y` });
  });

  it("patches duplicate text in exact parse5 text-node order", () => {
    const source = `<html><body>\n<p>same</p>\n<p>same</p>\n</body></html>`;
    const previous = parseHtmlToPm("\n<p>same</p>\n<p>same</p>\n");
    const second = htmlVisualSchema.nodes.paragraph.create(null, [htmlVisualSchema.text("changed")]);
    const next = docWithChildren(previous, [previous.child(0), second]);
    const patch = createHtmlPatchForDoc(source, previous, next);
    expect(patch).toBeTruthy();
    expect(source.slice(patch!.range.start, patch!.range.end)).toBe("same");
    const updated = source.slice(0, patch!.range.start) + patch!.text + source.slice(patch!.range.end);
    expect(updated).toBe(`<html><body>\n<p>same</p>\n<p>changed</p>\n</body></html>`);
  });

  it("patches structural edits at one enclosing block, preserving siblings + comments", () => {
    const source = `<html><body>\n<p>A</p><!-- keep -->\n<p>B</p>\n</body></html>`;
    const previous = parseHtmlToPm("\n<p>A</p><!-- keep -->\n<p>B</p>\n");
    const strong = htmlVisualSchema.text("A").mark([htmlVisualSchema.marks.strong.create()]);
    const first = htmlVisualSchema.nodes.paragraph.create(null, [strong]);
    const next = docWithChildren(previous, [first, previous.child(1)]);
    const patch = createHtmlPatchForDoc(source, previous, next);
    expect(source.slice(patch!.range.start, patch!.range.end)).toBe("<p>A</p>");
    expect(patch!.text).toBe("<p><strong>A</strong></p>");
    const updated = source.slice(0, patch!.range.start) + patch!.text + source.slice(patch!.range.end);
    expect(updated).toContain("<!-- keep -->");
  });

  it("targets second image attribute, preserving attribute location + quote style", () => {
    const source = `<html><body><p><img src='one.png' alt='one'><img src='two.png' alt='two'></p></body></html>`;
    const previous = parseHtmlToPm("<p><img src='one.png' alt='one'><img src='two.png' alt='two'></p>");
    const first = previous.child(0);
    const second = first.child(1).type.create({ ...first.child(1).attrs, alt: "updated & next" });
    const paragraph = first.type.create(null, [first.child(0), second]);
    const next = docWithChildren(previous, [paragraph]);
    const patch = createHtmlPatchForDoc(source, previous, next);
    expect(patch).toBeTruthy();
    expect(source.slice(patch!.range.start, patch!.range.end)).toBe("two");
    expect(patch!.text).toBe("updated &amp; next");
  });

  it("rejects stale scoped raw-island patches", () => {
    const source = "<html><body><script>old()</script></body></html>";
    expect(() => applyHtmlRawIslandPatch(source, 2, 1, { start: 19, end: 32 }, "<script>old()</script>", "<script>new()</script>")).toThrow(StaleRevisionError);
  });
});
