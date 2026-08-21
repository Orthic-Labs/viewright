// @vitest-environment jsdom
/**
 * Acceptance lock for the HTML rich-edit session surface (Steps 3–4 of the
 * format-architecture plan).
 *
 * The block editor exposes a parent-owned session seam (focus, changeBlockType,
 * toggleMark, requestAddLink/requestEditLink/requestReplaceImage/requestProperties,
 * done, cancel) and every rich-edit control lives in the document's top toolbar
 * (PreviewChrome) — the editor overlay itself carries no buttons.
 *
 * These tests pin that contract end-to-end at the HtmlDocument level so a future
 * refactor cannot silently move the controls back into the overlay, drop the
 * seam, or break the one-transaction-per-Done rule.
 */
import "@testing-library/jest-dom/vitest";
import "./HtmlDocument.bridge-mock";
// documentPrinting.ts statically imports pdfjs-dist; its canvas module touches DOMMatrix at eval
// time, which jsdom lacks. This test never prints, so a bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import { HtmlDocument } from "./HtmlDocument";
import { makeProps } from "./HtmlDocument.test-utils";
import { INTERACTIVE_HTML_EDIT_VISUAL } from "./htmlInteractiveProtocol";

const renderWithRegistry = (props: Record<string, unknown>) => {
  const registry = createBlockDraftRegistry();
  render(
    <SettingsProvider>
      <BlockDraftProvider registry={registry}>
        <HtmlDocument {...makeProps(props)} />
      </BlockDraftProvider>
    </SettingsProvider>,
  );
  return registry;
};

/** Open a block edit session the way the interactive preview does (double-click hint message). */
const openSession = async (options?: { text?: string; tagName?: string; src?: string }) => {
  const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
  await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
  const sessionId = JSON.parse(
    (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
  );
  const text = options?.text ?? "Original text";
  window.dispatchEvent(
    new MessageEvent("message", {
      source: iframe.contentWindow,
      data: {
        type: INTERACTIVE_HTML_EDIT_VISUAL,
        sessionId,
        text,
        tagName: options?.tagName ?? "p",
        pagePath: "D:\\site\\index.html",
        childPath: [0],
        fingerprint: `${options?.tagName ?? "p"}|||${text}`,
        src: options?.src,
        geometry: { left: 10, top: 20, width: 240, height: 36 },
        style: {},
      },
    }),
  );
  await screen.findByRole("group", { name: "Inline HTML editor" });
};

describe("HTML rich-edit acceptance lock", () => {
  it("pins the rich-edit controls into the document top toolbar, not the overlay", async () => {
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>" });
    await openSession();

    // The session controls live in the shared top chrome…
    const toolbar = screen.getByRole("toolbar", { name: "HTML rich edit" });
    expect(within(toolbar).getByRole("button", { name: "Done" })).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: "Block type" })).toBeInTheDocument();

    // …and the overlay itself carries no buttons at all (the floating toolbar is gone).
    const overlay = screen.getByRole("group", { name: "Inline HTML editor" });
    expect(within(overlay).queryAllByRole("button")).toHaveLength(0);
  });

  it("commits a top-toolbar block rename as one atomic source transaction", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChange });
    await openSession();

    fireEvent.click(screen.getByRole("button", { name: "Block type" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "<h2>" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0]?.[0]).toBe("<h2>Original text</h2>");
    // The session (and its toolbar) closes after the single commit.
    await waitFor(() =>
      expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull(),
    );
    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();
  });

  it("updates the live H1 DOM and authoring row before Done without writing canonical source", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<h1>Original text</h1>", onChange });
    await openSession({ tagName: "h1" });

    const toolbar = screen.getByRole("toolbar", { name: "HTML rich edit" });
    const authoringRow = screen.getByTestId("html-rich-edit-row");
    expect(authoringRow).toContainElement(toolbar);
    expect(authoringRow).toHaveClass(
      "vr-chrome",
      "vr-document-toolbar",
      "vr-document-toolbar-search-layout",
    );
    expect(toolbar.closest(".vr-chrome")).toBe(authoringRow);
    expect(authoringRow.querySelector(".vr-document-toolbar-main")).toContainElement(toolbar);

    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror?.querySelector("h1")).toBeInTheDocument();
    const textNode = proseMirror?.querySelector("h1")?.firstChild;
    expect(textNode).toBeTruthy();
    if (textNode) {
      const selection = document.getSelection();
      const range = document.createRange();
      range.selectNodeContents(textNode);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    document.dispatchEvent(new Event("selectionchange", { bubbles: true }));

    fireEvent.click(screen.getByRole("button", { name: "Block type" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "<h2>" }));

    await waitFor(() => expect(proseMirror?.querySelector("h2")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Block type" })).toHaveTextContent("<h2>");
    expect(onChange).not.toHaveBeenCalled();
    expect(document.getSelection()?.toString()).toBe("Original text");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0]?.[0]).toBe("<h2>Original text</h2>");
  });

  it("commits a top-toolbar bold toggle as one atomic source transaction", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChange });
    await openSession();

    // Select the block's text inside the transient ProseMirror instance, then bold it
    // from the top toolbar. jsdom does not fire selectionchange on its own, so dispatch
    // it to make ProseMirror sync the DOM selection into its editor state.
    await waitFor(() => expect(document.querySelector(".ProseMirror")).toBeInTheDocument());
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror).toBeTruthy();
    proseMirror?.focus();
    const firstChild = proseMirror?.firstChild;
    expect(firstChild).toBeTruthy();
    if (firstChild) document.getSelection()?.selectAllChildren(firstChild);
    document.dispatchEvent(new Event("selectionchange", { bubbles: true }));
    const bold = screen.getByRole("button", { name: "Bold" });
    await waitFor(() => expect(bold).toBeEnabled());
    fireEvent.click(bold);
    await waitFor(() => expect(document.querySelector(".ProseMirror strong")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0]?.[0]).toBe("<p><strong>Original text</strong></p>");
  });

  it("preserves authored inline wrapper bytes when top-toolbar Bold targets nested text", async () => {
    const onChange = vi.fn();
    const authored = `<p data-block='root'>Hello&nbsp;<span class='brand' data-origin="legacy">world</span> tail</p>`;
    renderWithRegistry({ view: "interactive", text: authored, onChange });
    await openSession({ text: "world" });

    await waitFor(() => expect(document.querySelector(".ProseMirror")).toBeInTheDocument());
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    expect(proseMirror).toBeTruthy();
    const nestedText = proseMirror?.querySelector("span")?.firstChild;
    expect(nestedText?.textContent).toBe("world");
    if (nestedText) {
      const selection = document.getSelection();
      const range = document.createRange();
      range.selectNodeContents(nestedText);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    document.dispatchEvent(new Event("selectionchange", { bubbles: true }));

    const bold = screen.getByRole("button", { name: "Bold" });
    await waitFor(() => expect(bold).toBeEnabled());
    fireEvent.click(bold);
    await waitFor(() =>
      expect(proseMirror?.querySelector("span strong")).toHaveTextContent("world"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0]?.[0] ?? "";
    expect(next).toContain(`<p data-block='root'>Hello&nbsp;`);
    expect(next).toContain(
      `<span class='brand' data-origin="legacy"><strong>world</strong></span>`,
    );
  });

  it("keeps authored link bytes when real ProseMirror Bold targets its text", async () => {
    const onChange = vi.fn();
    const authored = `<p>See <a data-origin="x" href='https://example.test/?x=1&amp;y=2'>hello world</a> now</p>`;
    renderWithRegistry({ view: "interactive", text: authored, onChange });
    await openSession({ text: "world" });

    await waitFor(() => expect(document.querySelector(".ProseMirror")).toBeInTheDocument());
    const proseMirror = document.querySelector<HTMLElement>(".ProseMirror");
    const anchor = proseMirror?.querySelector("a");
    const anchorText = anchor?.firstChild;
    expect(anchorText?.textContent).toBe("hello world");
    if (anchorText) {
      const selection = document.getSelection();
      const range = document.createRange();
      range.setStart(anchorText, 6);
      range.setEnd(anchorText, 11);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    document.dispatchEvent(new Event("selectionchange", { bubbles: true }));

    const bold = screen.getByRole("button", { name: "Bold" });
    await waitFor(() => expect(bold).toBeEnabled());
    fireEvent.click(bold);
    // ProseMirror's DOM renderer nests marks in schema order (`strong > a`); only selected
    // `world` is strong while the same logical link still covers `hello world`.
    await waitFor(() => expect(proseMirror?.querySelector("strong a")).toHaveTextContent("world"));
    const liveLinks = Array.from(proseMirror?.querySelectorAll("a") ?? []);
    expect(liveLinks.map((link) => link.textContent)).toEqual(["hello ", "world"]);
    expect(liveLinks.map((link) => link.getAttribute("href"))).toEqual([
      "https://example.test/?x=1&y=2",
      "https://example.test/?x=1&y=2",
    ]);
    expect(proseMirror?.textContent).toContain("hello world");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0]?.[0] ?? "";
    expect(next).toBe(
      `<p>See <a data-origin="x" href='https://example.test/?x=1&amp;y=2'>hello <strong>world</strong></a> now</p>`,
    );
    expect((next.match(/<a\b/g) ?? []).length).toBe(1);
  });

  it("closes the session from the top-toolbar Cancel with zero source writes", async () => {
    const onChange = vi.fn();
    const registry = renderWithRegistry({
      view: "interactive",
      text: "<p>Original text</p>",
      onChange,
    });
    await openSession();

    // Dirty the draft the way typing would, then cancel from the toolbar.
    act(() => {
      registry.update(
        { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" },
        "Typed text",
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // closeInlineEditor defers the overlay teardown behind a ~1.2s settle timer when the
    // source did not change; wait past it.
    await waitFor(
      () => expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull(),
      { timeout: 2500 },
    );
    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("refuses Source while an HTML edit session is active", async () => {
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>" });
    await openSession();

    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));

    expect(document.querySelector(".cm-editor")).toBeNull();
    expect(screen.getByRole("toolbar", { name: "HTML rich edit" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Inline HTML editor" })).toBeInTheDocument();
  });

  it("routes advanced Edit source through a discard before opening Source", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChange });
    await openSession();

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit source" }));

    await waitFor(() => expect(document.querySelector(".cm-editor")).not.toBeNull());
    expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("routes image Properties to resolved img bytes, never its containing block", async () => {
    const onChange = vi.fn();
    renderWithRegistry({
      view: "interactive",
      text: `<p data-container='keep'><img src="hero.png" alt='old' title="old"></p>`,
      onChange,
    });
    await openSession({ text: "", src: "hero.png" });

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Properties" }));
    expect(screen.getByRole("group", { name: "HTML properties" })).toHaveTextContent("<img>");
    fireEvent.change(screen.getByRole("textbox", { name: "Attribute name" }), {
      target: { value: "alt" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Attribute value" }), {
      target: { value: "new alt" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply properties" }));

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0]?.[0]).toBe(
      `<p data-container='keep'><img src="hero.png" alt='new alt' title="old"></p>`,
    );
  });

  it("Escape from the top toolbar discards without a source write", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChange });
    await openSession();

    const done = screen.getByRole("button", { name: "Done" });
    done.focus();
    fireEvent.keyDown(done, { key: "Escape" });

    await waitFor(
      () => expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull(),
      { timeout: 2500 },
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not retarget an active session when another block is reported", async () => {
    renderWithRegistry({ view: "interactive", text: "<p>First</p><p>Second</p>" });
    await openSession({ text: "First" });

    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Second",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [1],
          fingerprint: "p|||Second",
          geometry: { left: 20, top: 40, width: 240, height: 36 },
          style: {},
        },
      }),
    );

    expect(screen.getByRole("group", { name: "Inline HTML editor" })).toBeInTheDocument();
    expect(document.querySelector(".ProseMirror")).toHaveTextContent("First");
  });
});
