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
import * as tauriBridge from "../../state/tauriBridge";
// documentPrinting.ts statically imports pdfjs-dist; its canvas module touches DOMMatrix at eval
// time, which jsdom lacks. This test never prints, so a bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import { HtmlDocument } from "./HtmlDocument";
import { interactivePreviewReady, makeProps } from "./HtmlDocument.test-utils";
import {
  INTERACTIVE_HTML_EDIT_VISUAL,
  INTERACTIVE_HTML_OPEN_DEVTOOLS,
} from "./htmlInteractiveProtocol";
import type { ViewMode } from "../types";

function ControlledHtml(props: Record<string, unknown>) {
  const initial = (props.view as ViewMode | undefined) ?? "interactive";
  const [view, setView] = useState<ViewMode>(initial);
  const requested = props.onChangeView as ((next: ViewMode) => void) | undefined;
  return (
    <HtmlDocument
      {...makeProps(props)}
      view={view}
      onChangeView={(next) => {
        requested?.(next);
        setView(next);
      }}
    />
  );
}

const renderWithRegistry = (props: Record<string, unknown>) => {
  const registry = createBlockDraftRegistry();
  render(
    <SettingsProvider>
      <BlockDraftProvider registry={registry}>
        <ControlledHtml {...props} />
      </BlockDraftProvider>
    </SettingsProvider>,
  );
  return registry;
};

/** Open through Interactive, then assert editor is mounted in Safe iframe DOM. */
const openSession = async (options?: { text?: string; tagName?: string; src?: string }) => {
  const iframe = await interactivePreviewReady();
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
  const safe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
  await waitFor(() => expect(safe.contentDocument?.querySelector(".ProseMirror")).toBeTruthy());
  return { interactive: iframe, safe, safeDocument: safe.contentDocument! };
};

const safeDocument = () =>
  (screen.getByTitle("HTML preview") as HTMLIFrameElement).contentDocument!;
const safeEditorMarker = () => safeDocument().querySelector(".ProseMirror");

describe("HTML rich-edit acceptance lock", () => {
  it("opens DevTools from a shortcut forwarded by Interactive preview", async () => {
    const openDevtools = vi.mocked(tauriBridge.openDevtools);
    openDevtools.mockClear();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>" });
    const iframe = await interactivePreviewReady();
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: { type: INTERACTIVE_HTML_OPEN_DEVTOOLS, sessionId },
      }),
    );

    await waitFor(() => expect(openDevtools).toHaveBeenCalledTimes(1));
  });

  it("restores Interactive when a transient Safe target cannot resolve against source", async () => {
    const onChangeView = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChangeView });
    const iframe = await interactivePreviewReady();
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Unmapped target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [99],
          fingerprint: "p|||Unmapped target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: {},
        },
      }),
    );

    await waitFor(() => expect(onChangeView).toHaveBeenCalledWith("preview"));
    await waitFor(() => expect(onChangeView).toHaveBeenCalledWith("interactive"));
    expect(await interactivePreviewReady()).toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull();
  });

  it("pins the rich-edit controls into the document top toolbar, not the overlay", async () => {
    const onChangeView = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>", onChangeView });
    await openSession();
    expect(onChangeView).toHaveBeenCalledWith("preview");

    // The session controls live in the shared top chrome — split across the contextual block bar
    // ("HTML block edit") and the inline format bar ("HTML rich edit"), both inside one row.
    const toolbar = screen.getByRole("toolbar", { name: "HTML rich edit" });
    expect(within(toolbar).getByRole("button", { name: "Done" })).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    const blockToolbar = screen.getByRole("toolbar", { name: "HTML block edit" });
    expect(within(blockToolbar).getByRole("button", { name: "Block type" })).toBeInTheDocument();

    // Parent has no editor overlay; Safe owns the live ProseMirror DOM.
    expect(screen.queryByTestId("html-safe-block-editor")).toBeNull();
    expect(safeEditorMarker()).toBeTruthy();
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
    // The block bar and format bar (findings §2 item 5 split) each sit in their own
    // ".vr-document-toolbar-main" wrapper inside the row; scope to the format bar's own
    // ancestor instead of the row's first match, which would silently pick the block bar's.
    expect(toolbar.closest(".vr-document-toolbar-main")).toContainElement(toolbar);
    expect(authoringRow).toContainElement(toolbar.closest(".vr-document-toolbar-main"));

    const safeDoc = safeDocument();
    const proseMirror = safeDoc.querySelector<HTMLElement>(".ProseMirror");
    const authoredTarget = safeDoc.querySelector<HTMLElement>("h1");
    expect(authoredTarget).toBeTruthy();
    expect(authoredTarget).toBe(proseMirror);
    expect(authoredTarget).toHaveClass("ProseMirror");
    expect(authoredTarget?.querySelector("h1")).toBeNull();
    // Paragraph/heading/link-like hosts use an inline* fragment: PM must not add a nested block
    // wrapper that changes authored CSS selectors or invalidates heading flow.
    expect(proseMirror?.querySelector("p, h1, h2, h3, h4, h5, h6")).toBeNull();
    const textNode = proseMirror?.firstChild;
    expect(textNode).toBeTruthy();
    if (textNode) {
      const selection = safeDoc.getSelection();
      const range = safeDoc.createRange();
      range.selectNodeContents(textNode);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    safeDoc.dispatchEvent(new Event("selectionchange", { bubbles: true }));

    fireEvent.click(screen.getByRole("button", { name: "Block type" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "<h2>" }));

    expect(screen.getByRole("button", { name: "Block type" })).toHaveTextContent("<h2>");
    const renamedTarget = safeDoc.querySelector<HTMLElement>("h2");
    expect(renamedTarget).toBeTruthy();
    expect(renamedTarget).toHaveClass("ProseMirror");
    expect(renamedTarget?.querySelector("p, h1, h2, h3, h4, h5, h6")).toBeNull();
    expect(renamedTarget?.textContent).toContain("Original text");
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange.mock.calls[0]?.[0]).toBe("<h2>Original text</h2>");
  });

  it("refuses Source while an HTML edit session is active", async () => {
    renderWithRegistry({ view: "interactive", text: "<p>Original text</p>" });
    await openSession();

    // The editing capsule replaces the address capsule in the one docked row, so the plain
    // Source toggle isn't offered mid-edit (More → Edit source routes through a discard).
    expect(screen.queryByRole("button", { name: "Toggle source" })).toBeNull();

    expect(document.querySelector(".cm-editor")).toBeNull();
    expect(screen.getByRole("toolbar", { name: "HTML rich edit" })).toBeInTheDocument();
    expect(safeEditorMarker()).toBeTruthy();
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

    const safe = (screen.getByTitle("HTML preview") as HTMLIFrameElement).contentDocument!;
    const second = safe.body.querySelectorAll("p")[1];
    expect(second).toBeTruthy();
    if (second) fireEvent.doubleClick(second);

    expect(safeEditorMarker()).toBeTruthy();
    expect(safe.querySelector(".ProseMirror")?.textContent).toContain("First");
  });
});
