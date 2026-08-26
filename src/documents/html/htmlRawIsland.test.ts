// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { resolveSafeBlockTarget, sourceChecksum, type HtmlSafeBlockTarget } from "./sourceMap";
import { commitHtmlMutation, type HtmlMutationPlan } from "./htmlMutationEngine";
import { parseHtmlToPm } from "./htmlPmParse";
import { serializePmToHtmlFragment } from "./htmlPmSerialize";

const lockableTarget = (
  _source: string,
  tag: string,
  className: string,
  text: string,
  childPath: number[],
): HtmlSafeBlockTarget => {
  // resolveSafeBlockTarget expects `tag|id|class|rendered-text…` and matches class by index 2.
  const fingerprint = `${tag}||${className}|${text}`;
  return {
    pagePath: "D:\\site\\index.html",
    childPath,
    fingerprint,
    geometry: { left: 1, top: 1, width: 20, height: 20 },
    text,
    tagName: tag,
    classNames: className ? className.split(/\s+/).filter(Boolean) : [],
  };
};

describe("raw islands in mixed block containers (Stage 3)", () => {
  it("resolves a div containing a locked subtree instead of rejecting the container", () => {
    const source = `<div class="card"><script>window.__x = 1</script><p>Body</p></div>`;
    const match = resolveSafeBlockTarget(
      source,
      lockableTarget(source, "div", "card", "Body", [0]),
    );
    expect(match).not.toBeNull();
    expect(match?.tagName).toBe("div");
    expect(source.slice(match!.range.start, match!.range.end)).toContain("<script>");
  });

  it("preserves locked subtree bytes exactly across a sibling text edit inside the container", () => {
    const source = `<div class="card"><script>window.__x = 1</script><p>Body</p></div>`;
    const match = resolveSafeBlockTarget(
      source,
      lockableTarget(source, "div", "card", "Body", [0]),
    );
    if (!match) throw new Error("target must resolve");
    // The block editor serializes the inner projection; the raw island's bytes round-trip
    // verbatim through htmlPmSerialize (#raw_html_island -> attrs.raw). The validator must
    // accept the exact same locked bytes in a sibling edit.
    const plan: HtmlMutationPlan = {
      operation: "replaceText",
      expectedRevision: sourceChecksum(source),
      mutationBoundary: { ...match.innerRange },
      impactBoundary: { ...match.range },
      patches: [
        {
          range: { ...match.innerRange },
          expectedText: source.slice(match.innerRange.start, match.innerRange.end),
          text: `<script>window.__x = 1</script><p>Edited</p>`,
        },
      ],
    };
    const commit = commitHtmlMutation(source, plan);
    expect(commit.source).toBe(
      `<div class="card"><script>window.__x = 1</script><p>Edited</p></div>`,
    );
    // Undo restores the exact pre-edit source, locked bytes included.
    expect(commitHtmlMutation(commit.source, commit.inversePlan).source).toBe(source);
  });

  it("round-trips locked bytes verbatim through the visual projection (islands are atoms)", () => {
    // This is the editor-side guarantee: the projection wraps locked content in an inert
    // placeholder whose raw bytes are re-emitted exactly when the sibling content serializes.
    const inner = `<script>window.__x = 1</script><p>Hello <x-widget></x-widget> world</p>`;
    const doc = parseHtmlToPm(inner, 0);
    const serialized = serializePmToHtmlFragment(doc);
    expect(serialized).toContain("<script>window.__x = 1</script>");
    expect(serialized).toContain("<x-widget></x-widget>");
    expect(serialized).toContain("Hello");
    // No raw island placeholder markup leaks into the canon.
    expect(serialized).not.toContain("data-vr-raw");
    // A typed sibling edit keeps the island in place.
    const edited = serialized.replace("world</p>", "everyone</p>");
    expect(edited).toContain("<script>window.__x = 1</script>");
    expect(edited).toContain("everyone");
  });

  it("keeps inline mixed-content limitations explicit: the paragraph stays an atomic island in source", () => {
    // The current projection turns an inline container that holds locked content into ONE raw
    // island (htmlVisualSanitize INLINE_CONTAINER_TAGS branch), so the paragraph is preserved
    // wholesale instead of becoming half-editable. Containers around it still resolve.
    const source = `<div class="wrap"><p>Hello <x-widget>w</x-widget> world</p></div>`;
    const match = resolveSafeBlockTarget(
      source,
      lockableTarget(source, "div", "wrap", "Hello w world", [0]),
    );
    expect(match).not.toBeNull();
    expect(match?.tagName).toBe("div");
    // The inner range still spans the full paragraph — the inline island stays inside it.
    expect(source.slice(match!.innerRange.start, match!.innerRange.end)).toContain("<x-widget>");
  });
});
