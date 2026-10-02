// @vitest-environment jsdom
//
// Tests for PdfInlineTextEditor against the current frozen `PdfTextIsland`/`PdfTextDraft` shapes
// in `pdfEditModel.ts` (docs/PDF-EDITOR-NOW.md §6.1, §14.2: "toolbar interaction does not commit
// draft early", "click-away adds one command and makes zero writes", "Escape adds zero commands").
//
// `createDraft` below is a local plain-object fixture builder — `pdfEditModel.ts` is frozen and
// defines no such factory (the superseded file's `createPdfTextIsland` does not exist here), so
// building one locally in the test file (not exported) is the documented way to get a valid
// `PdfTextDraft` without touching frozen code.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfInlineTextEditor, pdfFontToCss } from "./PdfInlineTextEditor";
import type { PdfRect, PdfTextAppearance, PdfTextDraft } from "./pdfEditModel";

describe("pdfFontToCss", () => {
  it("strips subset prefixes, splits CamelCase names, and picks weight/style from the suffix", () => {
    expect(pdfFontToCss("ABCDEF+SourceSerif4-Bold")).toEqual({
      fontFamily: '"Source Serif 4", serif',
      fontWeight: 700,
      fontStyle: "normal",
    });
    expect(pdfFontToCss("Helvetica-BoldOblique")).toEqual({
      fontFamily: '"Helvetica", sans-serif',
      fontWeight: 700,
      fontStyle: "italic",
    });
    expect(pdfFontToCss("Arial,Italic").fontStyle).toBe("italic");
    expect(pdfFontToCss("Courier").fontFamily).toBe('"Courier", monospace');
    expect(pdfFontToCss("TimesNewRomanPSMT").fontFamily).toBe('"Times New Roman PSMT", serif');
    expect(pdfFontToCss("OpenSans-Regular").fontFamily).toBe('"Open Sans", sans-serif');
  });
});

describe("PdfInlineTextEditor appearance", () => {
  afterEach(cleanup);

  it("scales the font with the live viewport, masks the original glyphs, and centers on the box", () => {
    render(
      <PdfInlineTextEditor
        draft={createDraft()}
        rect={SCREEN_RECT}
        cssPerPdfUnit={2}
        coverColor={{ r: 1, g: 1, b: 0.5, alpha: 1 }}
        onTextChange={() => {}}
        onCommit={() => {}}
        onCancel={() => {}}
      />,
    );
    const el = getEditor();
    // 12pt at 2 CSS px per PDF unit → 24px, not the fixed 96/72 default.
    expect(el.style.fontSize).toBe("24px");
    expect(el.style.lineHeight).toBe(`${SCREEN_RECT.height}px`);
    expect(el.style.fontFamily).toBe('"Source Serif 4", serif');
    expect(el.style.background).toBe("rgb(255, 255, 128)");
  });

  it("stays transparent and uses the 100% default scale when the caller passes neither", () => {
    render(
      <PdfInlineTextEditor
        draft={createDraft({ kind: "addText" })}
        rect={SCREEN_RECT}
        onTextChange={() => {}}
        onCommit={() => {}}
        onCancel={() => {}}
      />,
    );
    const el = getEditor();
    expect(el.style.fontSize).toBe(`${12 * (96 / 72)}px`);
    expect(el.style.background).toBe("transparent");
  });
});

afterEach(cleanup);

const APPEARANCE: PdfTextAppearance = {
  fontId: "bundled:source-serif-4",
  family: "Source Serif 4",
  sizePt: 12,
  color: { r: 0, g: 0, b: 0, alpha: 1 },
};

const SCREEN_RECT: PdfRect = { x: 40, y: 60, width: 200, height: 24 };

function createDraft(overrides: Partial<PdfTextDraft> = {}): PdfTextDraft {
  return {
    kind: "sourceEdit",
    id: "draft-1",
    page: 1,
    rect: { x: 0, y: 0, width: 100, height: 12 },
    text: "CAR YOU LIST.",
    appearance: APPEARANCE,
    locator: {
      documentSha256: "deadbeef",
      page: 1,
      spans: [],
      islandDigest: "digest-1",
    },
    originalText: "CAR YOU LIST.",
    originalAppearance: APPEARANCE,
    availableBounds: { x: 0, y: 0, width: 100, height: 12 },
    anchor: null,
    overflow: false,
    ...overrides,
  };
}

function getEditor(): HTMLElement {
  return screen.getByRole("textbox");
}

describe("PdfInlineTextEditor", () => {
  it("renders the draft's initial text", () => {
    const draft = createDraft({ text: "CAR YOU LIST." });
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(getEditor().textContent).toBe("CAR YOU LIST.");
  });

  it("exposes an editing name and describes overflow validation", () => {
    const draft = createDraft({ overflow: true });
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const editor = getEditor();
    expect(editor.getAttribute("aria-label")).toBe("Edit PDF text on page 1");
    expect(editor.getAttribute("aria-invalid")).toBe("true");
    expect(editor.getAttribute("aria-describedby")).toBe("pdf-inline-text-editor-feedback-draft-1");
    expect(document.getElementById("pdf-inline-text-editor-feedback-draft-1")?.textContent).toBe(
      "Text exceeds available space.",
    );
  });

  it("reports live edits via onTextChange without committing", () => {
    const onTextChange = vi.fn();
    const onCommit = vi.fn();
    const draft = createDraft();
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={onTextChange}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    const el = getEditor();
    el.textContent = "CAR YOU LIST, YOU WIN.";
    fireEvent.input(el);
    expect(onTextChange).toHaveBeenCalledWith("CAR YOU LIST, YOU WIN.");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits on Enter", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const draft = createDraft();
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(getEditor(), { key: "Enter" });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels on Escape without committing", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const draft = createDraft();
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(getEditor(), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits on click-away (blur)", () => {
    const onCommit = vi.fn();
    const draft = createDraft();
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    const el = getEditor();
    fireEvent.focus(el);
    fireEvent.blur(el);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("does not commit on Enter during IME composition, and commits after composition ends", () => {
    const onCommit = vi.fn();
    const onTextChange = vi.fn();
    const draft = createDraft();
    render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={onTextChange}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    const el = getEditor();

    fireEvent.compositionStart(el);
    // Enter while composing (e.g. confirming an IME candidate) must not commit the draft.
    fireEvent.keyDown(el, { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();

    el.textContent = "日本語";
    fireEvent.compositionEnd(el, { data: "日本語" });
    expect(onTextChange).toHaveBeenCalledWith("日本語");

    // Blur immediately after composition ends still commits normally (composition is over).
    fireEvent.blur(el);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("signals overflow when content exceeds availableBounds and clears it when it fits again", () => {
    const onOverflowChange = vi.fn();
    const draft = createDraft();
    const { rerender } = render(
      <PdfInlineTextEditor
        draft={draft}
        rect={SCREEN_RECT}
        onTextChange={vi.fn()}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onOverflowChange={onOverflowChange}
      />,
    );
    const el = getEditor();

    // jsdom never computes real layout, so scrollWidth/scrollHeight and clientWidth/clientHeight
    // are simulated directly to exercise the measurement branch deterministically.
    Object.defineProperty(el, "clientWidth", { value: 200, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: 24, configurable: true });
    Object.defineProperty(el, "scrollWidth", { value: 200, configurable: true });
    Object.defineProperty(el, "scrollHeight", { value: 24, configurable: true });

    // Growing the text triggers a re-measure (effect keyed on draft.text); simulate the resulting
    // overflow by widening scrollWidth past clientWidth before the next measurement pass.
    Object.defineProperty(el, "scrollWidth", { value: 480, configurable: true });
    const overflowingDraft = createDraft({ text: "CAR YOU LIST, YOU WIN THE GRAND PRIZE TODAY." });
    act(() => {
      rerender(
        <PdfInlineTextEditor
          draft={overflowingDraft}
          rect={SCREEN_RECT}
          onTextChange={vi.fn()}
          onCommit={vi.fn()}
          onCancel={vi.fn()}
          onOverflowChange={onOverflowChange}
        />,
      );
    });
    expect(onOverflowChange).toHaveBeenCalledWith(true);

    onOverflowChange.mockClear();
    Object.defineProperty(el, "scrollWidth", { value: 200, configurable: true });
    const fittingDraft = createDraft({ text: "OK." });
    act(() => {
      rerender(
        <PdfInlineTextEditor
          draft={fittingDraft}
          rect={SCREEN_RECT}
          onTextChange={vi.fn()}
          onCommit={vi.fn()}
          onCancel={vi.fn()}
          onOverflowChange={onOverflowChange}
        />,
      );
    });
    expect(onOverflowChange).toHaveBeenCalledWith(false);
  });
});
