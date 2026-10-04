// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextEditor } from "./TxtEditor";
import { SettingsProvider } from "../../settings/settings";
import type { SearchProvider, SearchResult } from "../types";
import type { EditorView } from "@codemirror/view";

vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

afterEach(cleanup);

// Render the source editor and hand back its registered search provider.
function renderEditor(text: string) {
  let provider: SearchProvider | null = null;
  let editorView: EditorView | null = null;
  const register = vi.fn((p: SearchProvider | null) => {
    if (p) provider = p;
  });
  render(
    <SettingsProvider>
      <TextEditor
        text={text}
        onChange={() => {}}
        onSave={() => {}}
        registerSearchProvider={register}
        onEditorReady={(view) => {
          editorView = view;
        }}
      />
    </SettingsProvider>,
  );
  return { getProvider: () => provider, getEditorView: () => editorView };
}

describe("source editor search — find must not steal focus from the FindBar", () => {
  it("selects the match WITHOUT focusing the editor (so find-as-you-type keeps working)", () => {
    const { getProvider } = renderEditor("alpha beta alpha gamma");

    // Stand-in for the FindBar's query input, which must keep focus while the user types.
    const findInput = document.createElement("input");
    document.body.appendChild(findInput);
    findInput.focus();
    expect(document.activeElement).toBe(findInput);

    const provider = getProvider();
    expect(provider?.kind).toBe("source");

    let result: SearchResult | undefined;
    act(() => {
      result = provider?.find("alpha", { matchCase: false, wholeWord: false }) as SearchResult;
    });

    // Both matches found, the active one selected — but focus stayed on the find input.
    expect(result).toEqual({ count: 2, activeIndex: 0 });
    expect(document.activeElement).toBe(findInput);
    expect(document.activeElement?.getAttribute("aria-label")).not.toBe("Source editor");

    // next() must also not steal focus.
    act(() => {
      result = provider?.next() as SearchResult;
    });
    expect(result).toEqual({ count: 2, activeIndex: 1 });
    expect(document.activeElement).toBe(findInput);

    findInput.remove();
  });

  it("paints CodeMirror decorations so matches are visible without the editor being focused", () => {
    const { getProvider } = renderEditor("alpha beta alpha gamma");
    const provider = getProvider();
    act(() => {
      provider?.find("alpha", { matchCase: false, wholeWord: false });
    });

    const marks = document.querySelectorAll(".cm-vr-searchMatch");
    expect(marks.length).toBe(2);
    expect(marks[0].textContent).toBe("alpha");
    expect(marks[0]).toHaveClass("cm-vr-searchMatchActive");
    expect(marks[1]).not.toHaveClass("cm-vr-searchMatchActive");
  });

  it("focuses the editor without collapsing the selected match when its active highlight is clicked", () => {
    const { getProvider, getEditorView } = renderEditor("alpha beta alpha gamma");
    const findInput = document.createElement("input");
    document.body.appendChild(findInput);
    findInput.focus();

    act(() => {
      getProvider()?.find("alpha", { matchCase: false, wholeWord: false });
    });
    expect(getEditorView()?.state.selection.main).toMatchObject({ from: 0, to: 5 });

    const activeMatch = document.querySelector(".cm-vr-searchMatchActive");
    expect(activeMatch).toBeInTheDocument();
    act(() => {
      activeMatch?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });

    expect(getEditorView()?.hasFocus).toBe(true);
    expect(getEditorView()?.state.selection.main).toMatchObject({ from: 0, to: 5 });
    findInput.remove();
  });

  it("clears source search marks when the find query is emptied", () => {
    const { getProvider } = renderEditor("alpha beta alpha gamma");
    const provider = getProvider();

    act(() => {
      provider?.find("alpha", { matchCase: false, wholeWord: false });
    });
    expect(document.querySelectorAll(".cm-vr-searchMatch").length).toBe(2);

    act(() => {
      provider?.find("", { matchCase: false, wholeWord: false });
    });
    expect(document.querySelectorAll(".cm-vr-searchMatch").length).toBe(0);
  });

  it("rechecks replacement ranges after edits shorten the document", () => {
    const text = "x".repeat(1124) + "q".repeat(113);
    const { getProvider, getEditorView } = renderEditor(text);
    const provider = getProvider();
    const view = getEditorView();
    if (!provider || !view) throw new Error("Source editor did not mount");

    act(() => {
      provider.find("q".repeat(113), { matchCase: true, wholeWord: false });
      view.dispatch({ changes: { from: 1234, to: 1237, insert: "" } });
    });
    expect(view.state.doc.length).toBe(1234);

    let result: SearchResult | undefined;
    act(() => {
      result = provider.replace?.("replacement");
    });
    expect(result).toEqual({ count: 0, activeIndex: -1 });
    expect(view.state.doc.toString()).toBe(text.slice(0, 1234));
  });

  it("replaces the live match after edits shift a selected search result", () => {
    const { getProvider, getEditorView } = renderEditor("prefix alpha suffix");
    const provider = getProvider();
    const view = getEditorView();
    if (!provider || !view) throw new Error("Source editor did not mount");

    act(() => {
      provider.find("alpha", { matchCase: true, wholeWord: false });
      view.dispatch({ changes: { from: 0, insert: "new " } });
    });
    act(() => {
      provider.replace?.("beta");
    });
    expect(view.state.doc.toString()).toBe("new prefix beta suffix");
  });

  it("rechecks search navigation after edits remove every match", () => {
    const { getProvider, getEditorView } = renderEditor("prefix alpha");
    const provider = getProvider();
    const view = getEditorView();
    if (!provider || !view) throw new Error("Source editor did not mount");

    act(() => {
      provider.find("alpha", { matchCase: true, wholeWord: false });
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "short" } });
    });
    let result: SearchResult | undefined;
    act(() => {
      result = provider.next();
    });
    expect(result).toEqual({ count: 0, activeIndex: -1 });
    expect(view.state.doc.toString()).toBe("short");
  });
});
