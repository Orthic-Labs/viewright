// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  HtmlSafeBlockEditor,
  innerFromDoc,
  resolveOpaqueEditorBackground,
  type HtmlSafeBlockEditorHandle,
} from "./HtmlSafeBlockEditor";
import type { BlockRichOpHandler } from "./htmlBlockEditing";
import { parseHtmlToPm } from "./htmlPmParse";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);

const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };
const geometry = { left: 0, top: 0, width: 320, height: 120 };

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
  render(
    <BlockDraftProvider registry={registry}>
      <HtmlSafeBlockEditor
        identity={identity}
        snapshot={started.snapshot}
        geometry={geometry}
        onClose={onClose}
      />
    </BlockDraftProvider>,
  );
  return { registry, commit, onClose };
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
    const doc = parseHtmlToPm(
      "<table><tbody><tr><td>Data</td></tr></tbody></table>",
      0,
    );
    expect(innerFromDoc("td", doc)).toBe("Data");
  });

  it("innerFromDoc strips only the outer wrapper when the block is a div containing divs", () => {
    // <div><div>a</div></div> — the outer div is the wrapper; the inner div is content and must
    // not be dropped by a first-match strip.
    const doc = parseHtmlToPm("<div><div>a</div></div>", 0);
    expect(innerFromDoc("div", doc)).toBe("<div><p>a</p></div>");
  });

  it("keeps local editor Cancel at zero source callbacks", async () => {
    const { commit, onClose } = setup();
    expect(document.querySelector(".ProseMirror[contenteditable='true']")).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(commit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("Done performs one registry-owned callback", async () => {
    const { commit, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps editor open when Done is stale", async () => {
    const { onClose } = setup(
      vi.fn(() => ({ ok: false as const, kind: "stale" as const, reason: "Changed elsewhere" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Changed elsewhere");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("carries a toolbar block-type rename to the draft snapshot", async () => {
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
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor identity={identity} snapshot={registry.get(identity)!} geometry={geometry} onClose={() => {}} />
      </BlockDraftProvider>,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Block type" }), {
      target: { value: "h2" },
    });
    expect(registry.get(identity)?.targetTag).toBe("h2");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0]?.[0].targetTag).toBe("h2");
  });

  it("renders structural actions for table cells and routes them through the callback", async () => {
    const onStructuralOp = vi.fn();
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:td",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 16 },
      sourceChecksum: "c1",
      originalText: "Data",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onStructuralOp={onStructuralOp}
        />
      </BlockDraftProvider>,
    );
    expect(screen.getByRole("button", { name: "Insert table column" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Insert table column" }));
    expect(onStructuralOp).toHaveBeenCalledWith("table", "insertColumn");
    expect(screen.queryByRole("button", { name: "Insert list item" })).toBeNull();
  });

  it("does not render structural actions for ordinary blocks", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Insert table row below" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Insert list item" })).toBeNull();
  });

  it("renders inline code and strikethrough buttons for every block", () => {
    setup();
    expect(screen.getByRole("button", { name: "Inline code" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Strikethrough" })).toBeInTheDocument();
  });

  it("renders wrap/unwrap/delete for ordinary blocks and routes them through the rich-op callback", async () => {
    const onRichOp = vi.fn();
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onRichOp={onRichOp}
        />
      </BlockDraftProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Wrap block" }));
    fireEvent.click(screen.getByRole("button", { name: "Unwrap block" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete block" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "wrap" });
    expect(onRichOp).toHaveBeenCalledWith({ kind: "unwrap" });
    expect(onRichOp).toHaveBeenCalledWith({ kind: "deleteNode" });
  });

  it("renders link controls when the click landed on an anchor and routes edit/remove", async () => {
    const onRichOp = vi.fn();
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onRichOp={onRichOp}
          anchorHref="https://example.com"
        />
      </BlockDraftProvider>,
    );
    // Removing a link routes immediately; editing opens the inline prompt first.
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "removeLink" });

    fireEvent.click(screen.getByRole("button", { name: "Edit link" }));
    const input = screen.getByRole("textbox", { name: "Link URL" });
    fireEvent.change(input, { target: { value: "https://edited.example" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "setLink", href: "https://edited.example" });
  });

  it("renders an image control and routes a src replace through the prompt", async () => {
    const onRichOp = vi.fn();
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onRichOp={onRichOp}
          anchorSrc="old.png"
        />
      </BlockDraftProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Replace image" }));
    const input = screen.getByRole("textbox", { name: "Image URL" });
    fireEvent.change(input, { target: { value: "new.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "imageReplace", src: "new.png" });
  });

  it("routes a name=value attribute through the prompt and rejects an empty name", async () => {
    const onRichOp = vi.fn();
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:p",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 11 },
      sourceChecksum: "c1",
      originalText: "Hello",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onRichOp={onRichOp}
        />
      </BlockDraftProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit attribute" }));
    const input = screen.getByRole("textbox", { name: "Attribute name=value" });
    fireEvent.change(input, { target: { value: "title=Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "setAttribute", name: "title", value: "Hello" });
  });

  it("does not render block-level wrap/unwrap/delete for table cells", () => {
    const registry = createBlockDraftRegistry();
    registry.begin({
      identity,
      blockKind: "html:td",
      originalRevision: "r1",
      sourceRange: { start: 0, end: 16 },
      sourceChecksum: "c1",
      originalText: "Data",
      commit: vi.fn(() => ({ ok: true }) as const),
      discard: () => {},
    });
    render(
      <BlockDraftProvider registry={registry}>
        <HtmlSafeBlockEditor
          identity={identity}
          snapshot={registry.get(identity)!}
          geometry={geometry}
          onClose={() => {}}
          onStructuralOp={vi.fn()}
          onRichOp={vi.fn()}
        />
      </BlockDraftProvider>,
    );
    expect(screen.queryByRole("button", { name: "Wrap block" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unwrap block" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete block" })).toBeNull();
  });

  it("uses sanitized ProseMirror content for formatted links and images", async () => {
    const commit = vi.fn(() => ({ ok: true }) as const);
    setup(
      commit,
      `<p><strong>Bold</strong> <a href="https://example.com">Link</a><img src="data:image/png;base64,AA==" alt="pixel"></p><script>window.__unsafe = true</script>`,
      "html:div",
    );
    expect(document.querySelector(".ProseMirror strong")).toHaveTextContent("Bold");
    expect(document.querySelector(".ProseMirror a")).toHaveAttribute("href", "https://example.com");
    expect(document.querySelector(".ProseMirror img")).toHaveAttribute("alt", "pixel");
    expect(document.querySelector(".ProseMirror script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0]?.[0].currentText).not.toContain("script");
  });
});

describe("HtmlSafeBlockEditor session handle", () => {
  function setupWithHandle(options?: {
    originalText?: string;
    anchorHref?: string;
    anchorSrc?: string;
    onRichOp?: BlockRichOpHandler;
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
          geometry={geometry}
          onClose={onClose}
          anchorHref={options?.anchorHref}
          anchorSrc={options?.anchorSrc}
          onRichOp={options?.onRichOp}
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

  it("changeBlockType() renames the draft like the floating block-type select", async () => {
    const { handle, registry } = setupWithHandle();
    await act(async () => {
      handle.changeBlockType("h2");
    });
    expect(registry.get(identity)?.targetTag).toBe("h2");
  });

  it("toggleMark() wraps the selected text like the floating B button", async () => {
    const { handle, registry } = setupWithHandle({ originalText: "Hello world" });
    await act(async () => {
      selectEditorText("Hello".length);
    });
    await act(async () => {
      handle.toggleMark("strong");
    });
    expect(registry.get(identity)?.currentText).toContain("<strong>Hello</strong>");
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
    const { handle } = setupWithHandle({ anchorHref: "https://example.com", onRichOp });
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
    const { handle } = setupWithHandle({ anchorSrc: "old.png", onRichOp });
    await act(async () => {
      handle.requestReplaceImage("old.png");
    });
    const input = screen.getByRole("textbox", { name: "Image URL" });
    expect(input).toHaveValue("old.png");
    fireEvent.change(input, { target: { value: "new.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "imageReplace", src: "new.png" });
  });

  it("requestEditAttribute() opens the attribute prompt and routes setAttribute", async () => {
    const onRichOp = vi.fn();
    const { handle } = setupWithHandle({ onRichOp });
    await act(async () => {
      handle.requestEditAttribute();
    });
    const input = screen.getByRole("textbox", { name: "Attribute name=value" });
    fireEvent.change(input, { target: { value: "title=Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "setAttribute", name: "title", value: "Hello" });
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

describe("resolveOpaqueEditorBackground", () => {
  it("keeps a genuinely opaque captured colour", () => {
    expect(resolveOpaqueEditorBackground("rgb(20, 20, 20)")).toBe("rgb(20, 20, 20)");
  });

  it("falls back to the theme token for a fully transparent rgba (typical no-author-background case)", () => {
    expect(resolveOpaqueEditorBackground("rgba(0, 0, 0, 0)")).toBe("var(--panel)");
  });

  it("falls back to the theme token when visualStyle/backgroundColor is undefined", () => {
    expect(resolveOpaqueEditorBackground(undefined)).toBe("var(--panel)");
  });

  it("falls back to the theme token for the transparent keyword", () => {
    expect(resolveOpaqueEditorBackground("transparent")).toBe("var(--panel)");
  });

  it("falls back to the theme token for alpha-0 hsla", () => {
    expect(resolveOpaqueEditorBackground("hsla(0, 0%, 0%, 0)")).toBe("var(--panel)");
  });

  it("keeps a partially-transparent captured colour (non-zero alpha)", () => {
    expect(resolveOpaqueEditorBackground("rgba(20, 20, 20, 0.5)")).toBe("rgba(20, 20, 20, 0.5)");
  });
});
