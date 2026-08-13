// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextEditor } from "./TxtEditor";
import { SettingsProvider } from "../../settings/settings";
import type { SearchProvider, SearchResult } from "../types";

vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

afterEach(cleanup);

// Render the source editor and hand back its registered search provider.
function renderEditor(text: string) {
  let provider: SearchProvider | null = null;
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
      />
    </SettingsProvider>,
  );
  return { getProvider: () => provider };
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
});
