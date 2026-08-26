// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createRef, useEffect, useState } from "react";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  HtmlSafeBlockEditor,
  editorTypographyForTag,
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

  it("keeps a handle cancel() at zero source callbacks", async () => {
    const { commit, onClose, handle } = setup();
    expect(document.querySelector(".ProseMirror[contenteditable='true']")).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      await handle.cancel();
    });
    expect(commit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("handle done() performs one registry-owned callback", async () => {
    const { commit, onClose, handle } = setup();
    await act(async () => {
      await handle.done();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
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

  it("carries a handle block-type rename to the draft snapshot", async () => {
    const commit = vi.fn(() => ({ ok: true }) as const);
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit,
      discard: () => {},
    });
    const handleRef = createRef<HtmlSafeBlockEditorHandle>();
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          ref={handleRef}
          identity={identity}
          snapshot={registry.get(identity)!}
          onClose={() => {}}
        />
      </BlockDraftProvider>,
    );
    act(() => {
      handleRef.current?.changeBlockType("h2");
    });
    expect(registry.get(identity)?.targetTag).toBe("h2");
    await act(async () => {
      await handleRef.current?.done();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0]?.[0].targetTag).toBe("h2");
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

  it("edits authored target in-frame without same-tag descendants", async () => {
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:h1",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    const target = document.createElement("h1");
    target.id = "hero";
    target.className = "authored";
    target.style.cssText = "color: red; margin: 12px 0";
    target.textContent = "Hello";
    document.body.appendChild(target);
    const handleRef = createRef<HtmlSafeBlockEditorHandle>();
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          ref={handleRef}
          identity={identity}
          snapshot={registry.get(identity)!}
          onClose={() => {}}
          iframeTarget={target}
          mountMode="inframe"
          iframeGeneration="one"
        />
      </BlockDraftProvider>,
    );

    const proseMirror = target;
    expect(proseMirror).toHaveClass("ProseMirror");
    expect(target).toBe(proseMirror);
    expect(target.querySelector("h1")).toBeNull();
    expect(proseMirror.querySelector("h1")).toBeNull();
    expect(target.tagName).toBe("H1");
    expect(target).toHaveAttribute("id", "hero");
    expect(target).toHaveClass("authored");
    expect(target.style.cssText).toContain("color: red");
    await act(async () => {
      await handleRef.current?.cancel();
    });
  });

  it("renames outer target while preserving flow, selection, and editor history", async () => {
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:h1",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    const initialTarget = document.createElement("h1");
    initialTarget.setAttribute("data-flow", "keep");
    initialTarget.style.cssText = "margin: 20px 0; color: blue";
    initialTarget.textContent = "Hello";
    document.body.appendChild(initialTarget);
    const handleRef = createRef<HtmlSafeBlockEditorHandle>();
    const initialSnapshot = registry.get(identity)!;
    function InFrameHarness() {
      const [target, setTarget] = useState(initialTarget);
      const [snapshot, setSnapshot] = useState(initialSnapshot);
      const [closed, setClosed] = useState(false);
      const [, rerender] = useState(0);
      useEffect(
        () =>
          registry.subscribe(() => {
            const next = registry.get(identity);
            if (next) setSnapshot(next);
            rerender((value) => value + 1);
          }),
        [],
      );
      if (closed) return null;
      return (
        <HtmlSafeBlockEditor
          ref={handleRef}
          identity={identity}
          snapshot={snapshot}
          onClose={() => setClosed(true)}
          iframeTarget={target}
          mountMode="inframe"
          iframeGeneration="one"
          onIframeTargetChange={setTarget}
        />
      );
    }
    render(
      <BlockDraftProvider registry={registry}>
        <InFrameHarness />
      </BlockDraftProvider>,
    );
    const before = initialTarget;
    expect(before).toHaveClass("ProseMirror");
    const textNode = before?.firstChild;
    expect(textNode).toBeTruthy();
    const range = document.createRange();
    range.setStart(textNode as Node, 0);
    range.setEnd(textNode as Node, 2);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    fireEvent.focus(before!);
    document.dispatchEvent(new Event("selectionchange"));

    act(() => {
      handleRef.current?.changeBlockType("h2");
    });

    const renamed = document.body.querySelector("h2");
    expect(renamed).toBeInTheDocument();
    expect(renamed).toHaveAttribute("data-flow", "keep");
    expect(renamed).toHaveStyle({ margin: "20px 0", color: "rgb(0, 0, 255)" });
    const after = renamed;
    expect(after).toHaveClass("ProseMirror");
    expect(after).not.toBe(before);
    expect(renamed?.querySelector("h1, h2")).toBeNull();
    expect(document.getSelection()?.anchorNode?.textContent).toContain("Hello");
    act(() => {
      handleRef.current?.toggleMark("strong");
    });
    expect(registry.get(identity)?.currentText).toContain("<strong>He</strong>");
    fireEvent.keyDown(after!, { key: "z", ctrlKey: true });
    expect(registry.get(identity)?.currentText).not.toContain("<strong>He</strong>");
    await act(async () => {
      await handleRef.current?.cancel();
    });
    const restored = document.body.querySelector('h1[data-flow="keep"]');
    expect(restored).toBeInTheDocument();
    expect(restored).toHaveAttribute("data-flow", "keep");
    expect(restored?.textContent).toBe("Hello");
    expect(document.body.querySelector("h2")).toBeNull();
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

  // ProseMirror reads the DOM selection on focus + selectionchange; mirror a user drag-select.
  function selectEditorText(length: number) {
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror).not.toBeNull();
    proseMirror?.focus();
    const textNode = proseMirror?.querySelector("p")?.firstChild;
    expect(textNode).toBeTruthy();
    const range = document.createRange();
    range.setStart(textNode as Node, 0);
    range.setEnd(textNode as Node, length);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  }

  it("done() commits once and closes like the Done button", async () => {
    const { handle, commit, onClose } = setupWithHandle();
    await act(async () => {
      await handle.done();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cancel() discards without committing and closes like Cancel", async () => {
    const { handle, commit, onClose } = setupWithHandle();
    await act(async () => {
      await handle.cancel();
    });
    expect(commit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is modeless and outside clicks do not commit or close the session", async () => {
    const { commit, onClose } = setupWithHandle();
    const editor = screen.getByRole("group", { name: "Inline HTML editor" });
    expect(editor).not.toHaveAttribute("aria-modal");
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(commit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape in a prompt closes only the prompt and keeps the edit session", async () => {
    const { handle, commit, onClose } = setupWithHandle();
    await act(async () => {
      handle.requestEditLink("https://example.com");
    });
    const input = screen.getByRole("textbox", { name: "Link URL" });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Link URL" })).toBeNull();
    expect(screen.getByRole("group", { name: "Inline HTML editor" })).toBeInTheDocument();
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

  it("changeBlockType() renames the draft like the top-toolbar block-type select", async () => {
    const { handle, registry } = setupWithHandle();
    await act(async () => {
      handle.changeBlockType("h2");
    });
    expect(registry.get(identity)?.targetTag).toBe("h2");
  });

  it("toggleMark() wraps the selected text like the top-toolbar Bold button", async () => {
    const { handle, registry } = setupWithHandle({ originalText: "Hello world" });
    await act(async () => {
      selectEditorText("Hello".length);
    });
    await act(async () => {
      handle.toggleMark("strong");
    });
    expect(registry.get(identity)?.currentText).toContain("<strong>Hello</strong>");
  });

  it("toggleMark() exposes existing underline support through rich editing", async () => {
    const { handle, registry } = setupWithHandle({ originalText: "Hello world" });
    await act(async () => selectEditorText("Hello".length));
    await act(async () => handle.toggleMark("underline"));
    expect(registry.get(identity)?.currentText).toContain("<u>Hello</u>");
  });

  it("applies font, size, text color, and highlight to selected text", async () => {
    const { handle, registry } = setupWithHandle({ originalText: "Hello world" });
    await act(async () => selectEditorText("Hello".length));
    await act(async () => handle.applyTextStyle("fontFamily", "Arial"));
    await act(async () => handle.applyTextStyle("fontSize", "18pt"));
    await act(async () => handle.applyTextStyle("color", "#E5484D"));
    await act(async () => handle.applyTextStyle("backgroundColor", "#FFFF00"));
    expect(registry.get(identity)?.currentText).toContain(
      '<span style="font-family:Arial;font-size:18pt;color:#E5484D;background-color:#FFFF00">Hello</span>',
    );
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

  it("requestAddLink() opens the add-link prompt for a selection and Apply wraps it", async () => {
    const { handle, registry } = setupWithHandle({ originalText: "Hello world" });
    await act(async () => {
      selectEditorText("Hello".length);
    });
    await act(async () => {
      handle.requestAddLink();
    });
    expect(screen.getByRole("textbox", { name: "Link URL" })).toHaveValue("https://");
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(registry.get(identity)?.currentText).toContain('<a href="https://">Hello</a>');
  });

  it("requestEditLink() opens the edit-link prompt prefilled and routes setLink", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestEditLink("https://example.com");
    });
    const input = screen.getByRole("textbox", { name: "Link URL" });
    expect(input).toHaveValue("https://example.com");
    fireEvent.change(input, { target: { value: "https://edited.example" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "setLink", href: "https://edited.example" });
  });

  it("requestReplaceImage() opens the image prompt prefilled and routes imageReplace", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestReplaceImage("old.png");
    });
    const input = screen.getByRole("textbox", { name: "Image URL" });
    expect(input).toHaveValue("old.png");
    fireEvent.change(input, { target: { value: "new.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "imageReplace", src: "new.png" });
  });

  it("requestInsertImage() opens an empty image prompt and routes imageInsert", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestInsertImage();
    });
    const input = screen.getByRole("textbox", { name: "Image URL" });
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "assets/new.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({
      kind: "imageInsert",
      src: "assets/new.png",
      position: "end",
    });
  });

  it("requestProperties() opens separate attribute fields and routes setAttribute", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestProperties();
    });
    expect(screen.getByRole("group", { name: "HTML properties" })).toHaveTextContent("<p>");
    fireEvent.change(screen.getByRole("textbox", { name: "Attribute name" }), {
      target: { value: "title" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Attribute value" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply properties" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "setAttribute", name: "title", value: "Hello" });
  });

  it("shows authored attributes and routes removal through the planner operation seam", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({
      onRichOp,
      propertyAttributes: [
        { name: "data-label", value: "Draft" },
        { name: "title", value: "Keep me" },
      ],
    });
    await act(async () => handle.requestProperties());
    expect(screen.getByTestId("html-authored-attributes")).toHaveTextContent("data-label");
    expect(screen.getByRole("textbox", { name: "Attribute value: title" })).toHaveValue("Keep me");
    fireEvent.click(screen.getByRole("button", { name: "Remove attribute: title" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "removeAttribute", name: "title" });
  });

  it("Properties rejects an empty name without closing its UI", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestProperties();
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Attribute value" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply properties" }));
    expect(onRichOp).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Attribute needs a name");
    expect(screen.getByRole("group", { name: "HTML properties" })).toBeInTheDocument();
  });

  it("Properties owns Escape before the rich-edit session", async () => {
    const { handle, onClose, commit } = setup();
    await act(async () => {
      handle.requestProperties();
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Attribute name" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "HTML properties" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it("Escape from a prompt action button closes its prompt before rich-edit session", async () => {
    const { handle, onClose, commit } = setup();
    await act(async () => {
      handle.requestEditLink("https://example.test");
    });
    const apply = screen.getByRole("button", { name: "Apply prompt" });
    apply.focus();
    fireEvent.keyDown(apply, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Link URL" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it("Escape from a Properties action button closes Properties before rich-edit session", async () => {
    const { handle, onClose, commit } = setup();
    await act(async () => {
      handle.requestProperties();
    });
    const apply = screen.getByRole("button", { name: "Apply properties" });
    apply.focus();
    fireEvent.keyDown(apply, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "HTML properties" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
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

describe("editorTypographyForTag", () => {
  it("updates visible heading scale during a draft-only rename", () => {
    expect(editorTypographyForTag("h2", "h1", { fontSize: "48px" }).fontSize).toBe("1.5em");
    expect(editorTypographyForTag("h2", "h1", { fontSize: "48px" }).fontWeight).toBe("bold");
    expect(editorTypographyForTag("h1", "h1", { fontSize: "48px" }).fontSize).toBe("48px");
  });
});
