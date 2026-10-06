// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createRef, useState } from "react";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  HtmlSafeBlockEditor,
  type HtmlPropertyAttribute,
  innerFromDoc,
  resolveMarkdownBlockRule,
  resolveOpaqueEditorBackground,
  type HtmlSafeBlockEditorHandle,
} from "./HtmlSafeBlockEditor";
import type { RichBlockOp } from "./htmlOperationPlanner";
import { parseHtmlToPm } from "./htmlPmParse";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { getHtmlResourceCounters, resetHtmlResourceCounters } from "./htmlResourceLifecycle";

afterEach(cleanup);

const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };

function setup(
  commit = vi.fn(() => ({ ok: true }) as const),
  originalText = "Hello",
  blockKind = "html:p",
) {
  const registry = createBlockDraftRegistry();
  const started = registry.begin({
    identity,
    blockKind,
    originalRevision: "r1",
    sourceRange: { start: 0, end: 11 },
    sourceChecksum: "c1",
    originalText,
    commit,
    discard: () => {},
  });
  const onClose = vi.fn();
  const handleRef = createRef<HtmlSafeBlockEditorHandle>();
  render(
    <BlockDraftProvider registry={registry}>
      <HtmlSafeBlockEditor
        ref={handleRef}
        identity={identity}
        snapshot={started.snapshot}
        onClose={onClose}
      />
    </BlockDraftProvider>,
  );
  return { registry, commit, onClose, handle: handleRef.current as HtmlSafeBlockEditorHandle };
}

describe("HtmlSafeBlockEditor", () => {
  it("innerFromDoc strips the single parse wrapper block", () => {
    // <p>Hello</p> -> doc{paragraph} -> the wrapper's innerHTML "Hello" is the block inner.
    const doc = parseHtmlToPm("<p>Hello</p>", 0);
    expect(innerFromDoc("p", doc)).toBe("Hello");
  });

  it("innerFromDoc keeps every block when the doc splits (Enter) instead of dropping after the first", () => {
    // Splitting a paragraph on Enter produces two top-level blocks; stripping to the first
    // matching <p> would silently lose everything after it.
    const doc = parseHtmlToPm("<p>a</p><p>b</p>", 0);
    expect(innerFromDoc("p", doc)).toBe("<p>a</p><p>b</p>");
  });

  it("innerFromDoc strips the ul wrapper but keeps every list item", () => {
    // A pasted second item must survive; the anchor item's inner is what a single item commits.
    // (ProseMirror normalizes item text into paragraphs.)
    const multi = parseHtmlToPm("<ul><li>one</li><li>two</li></ul>", 0);
    expect(innerFromDoc("li", multi)).toBe("<li><p>one</p></li><li><p>two</p></li>");
    const single = parseHtmlToPm("<ul><li>solo</li></ul>", 0);
    expect(innerFromDoc("li", single)).toBe("<p>solo</p>");
  });

  it("innerFromDoc strips the synthetic table wrapper to the single cell's content", () => {
    const doc = parseHtmlToPm("<table><tbody><tr><td>Data</td></tr></tbody></table>", 0);
    expect(innerFromDoc("td", doc)).toBe("Data");
  });

  it("innerFromDoc strips only the outer wrapper when the block is a div containing divs", () => {
    // <div><div>a</div></div> — the outer div is the wrapper; the inner div is content and must
    // not be dropped by a first-match strip.
    const doc = parseHtmlToPm("<div><div>a</div></div>", 0);
    expect(innerFromDoc("div", doc)).toBe("<div><p>a</p></div>");
  });

  it("keeps editor open when done() is stale", async () => {
    const { onClose, handle } = setup(
      vi.fn(() => ({ ok: false as const, kind: "stale" as const, reason: "Changed elsewhere" })),
    );
    await act(async () => {
      await handle.done();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Changed elsewhere");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("uses sanitized ProseMirror content for formatted links and images", async () => {
    const commit = vi.fn(() => ({ ok: true }) as const);
    const { handle } = setup(
      commit,
      `<p><strong>Bold</strong> <a href="https://example.com">Link</a><img src="data:image/png;base64,AA==" alt="pixel"></p><script>window.__unsafe = true</script>`,
      "html:div",
    );
    expect(document.querySelector(".ProseMirror strong")).toHaveTextContent("Bold");
    expect(document.querySelector(".ProseMirror a")).toHaveAttribute("href", "https://example.com");
    expect(document.querySelector(".ProseMirror img")).toHaveAttribute("alt", "pixel");
    expect(document.querySelector(".ProseMirror script")).toBeNull();
    await act(async () => {
      await handle.done();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0]?.[0].currentText).not.toContain("script");
  });

  it("destroys stale in-frame view on iframe generation replacement", async () => {
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 10 },
      sourceChecksum: "c1",
      originalText: "Old",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    const oldTarget = document.createElement("p");
    oldTarget.textContent = "Old";
    const newTarget = document.createElement("p");
    newTarget.textContent = "Fresh";
    document.body.append(oldTarget, newTarget);
    const handleRef = createRef<HtmlSafeBlockEditorHandle>();
    resetHtmlResourceCounters();
    function ReplacementHarness() {
      const [target, setTarget] = useState(oldTarget);
      const [generation, setGeneration] = useState("old");
      (globalThis as { replaceIframeTarget?: () => void }).replaceIframeTarget = () => {
        setTarget(newTarget);
        setGeneration("new");
      };
      return (
        <HtmlSafeBlockEditor
          ref={handleRef}
          identity={identity}
          snapshot={registry.get(identity)!}
          onClose={() => {}}
          iframeTarget={target}
          mountMode="inframe"
          iframeGeneration={generation}
        />
      );
    }
    render(
      <BlockDraftProvider registry={registry}>
        <ReplacementHarness />
      </BlockDraftProvider>,
    );
    expect(oldTarget).toHaveClass("ProseMirror");
    expect(getHtmlResourceCounters().liveProseMirrors).toBe(1);
    act(() => (globalThis as { replaceIframeTarget: () => void }).replaceIframeTarget());
    expect(oldTarget).not.toHaveClass("ProseMirror");
    expect(newTarget).toHaveClass("ProseMirror");
    expect(getHtmlResourceCounters().liveProseMirrors).toBe(1);
    await act(async () => {
      await handleRef.current?.cancel();
    });
    delete (globalThis as { replaceIframeTarget?: () => void }).replaceIframeTarget;
  });
});

describe("HtmlSafeBlockEditor session handle", () => {
  function setupWithHandle(options?: {
    originalText?: string;
    onRichOp?: (op: RichBlockOp) => void;
    propertyAttributes?: HtmlPropertyAttribute[];
    selectionBookmark?: unknown;
    onToolbarStateChange?: (state: import("./HtmlSafeBlockEditor").HtmlEditorToolbarState) => void;
  }) {
    const handleRef = createRef<HtmlSafeBlockEditorHandle>();
    const commit = vi.fn(() => ({ ok: true }) as const);
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: options?.originalText ?? "Hello",
      selectionBookmark: options?.selectionBookmark,
      commit,
      discard: () => {},
    });
    const onClose = vi.fn();
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          ref={handleRef}
          identity={identity}
          snapshot={registry.get(identity)!}
          onClose={onClose}
          onRichOp={options?.onRichOp}
          propertyAttributes={options?.propertyAttributes}
          onToolbarStateChange={options?.onToolbarStateChange}
        />
      </BlockDraftProvider>,
    );
    const handle = handleRef.current;
    expect(handle).not.toBeNull();
    return { handle: handle as HtmlSafeBlockEditorHandle, registry, commit, onClose };
  }

  it("is modeless and outside clicks do not commit or close the session", async () => {
    const { commit, onClose } = setupWithHandle();
    const editor = screen.getByRole("group", { name: "Inline HTML editor" });
    expect(editor).not.toHaveAttribute("aria-modal");
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(commit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape in the editor discards without committing", async () => {
    const { commit, onClose } = setupWithHandle();
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror).not.toBeNull();
    await act(async () => {
      fireEvent.keyDown(proseMirror as HTMLElement, { key: "Escape" });
    });
    expect(commit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores native selected-word offsets before enabling Add link", async () => {
    const states: import("./HtmlSafeBlockEditor").HtmlEditorToolbarState[] = [];
    const { handle } = setupWithHandle({
      originalText: "Hello world",
      selectionBookmark: { kind: "html-text", from: 0, to: 5 },
      onToolbarStateChange: (state) => states.push(state),
    });
    expect(states.at(-1)?.canAddLink).toBe(true);
    await act(async () => handle.requestAddLink());
    expect(screen.getByRole("textbox", { name: "Link URL" })).toBeInTheDocument();
  });

  it("requestAddLink() errors when the selection is empty", async () => {
    const { handle } = setupWithHandle();
    await act(async () => {
      handle.requestAddLink();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Select some text first");
    expect(screen.queryByRole("textbox", { name: "Link URL" })).toBeNull();
  });

  it("focus() returns focus to the transient editor", async () => {
    const { handle } = setupWithHandle();
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror).not.toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).not.toBe(proseMirror);
    await act(async () => {
      handle.focus();
    });
    expect(document.activeElement).toBe(proseMirror);
  });
});

describe("resolveMarkdownBlockRule (improvement #4: markdown input rules)", () => {
  it("maps 1-6 leading #'s to the matching heading level", () => {
    expect(resolveMarkdownBlockRule("p", "#")).toBe("h1");
    expect(resolveMarkdownBlockRule("p", "##")).toBe("h2");
    expect(resolveMarkdownBlockRule("p", "###")).toBe("h3");
    expect(resolveMarkdownBlockRule("p", "######")).toBe("h6");
  });

  it("maps > to blockquote and ``` to a code block", () => {
    expect(resolveMarkdownBlockRule("p", ">")).toBe("blockquote");
    expect(resolveMarkdownBlockRule("p", "```")).toBe("pre");
  });

  it("only triggers on a plain paragraph, never re-triggering an already-typed block", () => {
    expect(resolveMarkdownBlockRule("h1", "#")).toBeNull();
    expect(resolveMarkdownBlockRule("blockquote", ">")).toBeNull();
    expect(resolveMarkdownBlockRule("pre", "```")).toBeNull();
    expect(resolveMarkdownBlockRule("div", "##")).toBeNull();
  });

  it("does not trigger on 7+ #'s, mid-text markers, or unmatched markers", () => {
    expect(resolveMarkdownBlockRule("p", "#######")).toBeNull();
    expect(resolveMarkdownBlockRule("p", "hello #")).toBeNull();
    expect(resolveMarkdownBlockRule("p", "``")).toBeNull();
    expect(resolveMarkdownBlockRule("p", "-")).toBeNull();
    expect(resolveMarkdownBlockRule("p", "")).toBeNull();
  });
});

describe("resolveOpaqueEditorBackground", () => {
  it("keeps a genuinely opaque captured colour", () => {
    expect(resolveOpaqueEditorBackground("rgb(20, 20, 20)")).toBe("rgb(20, 20, 20)");
  });

  it("uses the browser canvas for a fully transparent rgba so ordinary black page text stays visible", () => {
    expect(resolveOpaqueEditorBackground("rgba(0, 0, 0, 0)")).toBe("rgb(255, 255, 255)");
  });

  it("uses the browser canvas when visualStyle/backgroundColor is undefined", () => {
    expect(resolveOpaqueEditorBackground(undefined)).toBe("rgb(255, 255, 255)");
  });

  it("uses the browser canvas for the transparent keyword", () => {
    expect(resolveOpaqueEditorBackground("transparent")).toBe("rgb(255, 255, 255)");
  });

  it("uses the browser canvas for alpha-0 hsla", () => {
    expect(resolveOpaqueEditorBackground("hsla(0, 0%, 0%, 0)")).toBe("rgb(255, 255, 255)");
  });

  it("keeps a partially-transparent captured colour (non-zero alpha)", () => {
    expect(resolveOpaqueEditorBackground("rgba(20, 20, 20, 0.5)")).toBe("rgba(20, 20, 20, 0.5)");
  });
});
