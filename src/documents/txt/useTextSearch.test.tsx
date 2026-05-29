// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextEditor } from "./TxtEditor";
import { SettingsProvider } from "../../settings/settings";
import type { SearchProvider, SearchResult } from "../types";

afterEach(cleanup);

// Render the source editor and hand back its registered search provider.
function renderEditor(text: string) {
  let provider: SearchProvider | null = null;
  const register = vi.fn((p: SearchProvider | null) => {
    if (p) provider = p;
  });
  render(
    <SettingsProvider>
      <TextEditor text={text} onChange={() => {}} onSave={() => {}} registerSearchProvider={register} />
    </SettingsProvider>,
  );
  return { getProvider: () => provider };
}

describe("useTextSearch — find must not steal focus from the FindBar", () => {
  it("selects the match WITHOUT focusing the textarea (so find-as-you-type keeps working)", () => {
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
      result = provider!.find("alpha", { matchCase: false, wholeWord: false }) as SearchResult;
    });

    // Both matches found, the active one selected — but focus stayed on the find input.
    expect(result).toEqual({ count: 2, activeIndex: 0 });
    expect(document.activeElement).toBe(findInput);
    expect((document.activeElement as HTMLElement)?.tagName).not.toBe("TEXTAREA");

    // next() must also not steal focus.
    act(() => {
      result = provider!.next() as SearchResult;
    });
    expect(result).toEqual({ count: 2, activeIndex: 1 });
    expect(document.activeElement).toBe(findInput);

    findInput.remove();
  });

  it("paints a highlight overlay so matches are visible without the textarea being focused", () => {
    const { getProvider } = renderEditor("alpha beta alpha gamma");
    const provider = getProvider();
    act(() => {
      provider!.find("alpha", { matchCase: false, wholeWord: false });
    });

    const marks = document.querySelectorAll("mark");
    expect(marks.length).toBe(2);
    expect(marks[0].textContent).toBe("alpha");
    // Active match (index 0 after a fresh find) is solid copper; the rest are a dimmer copper (opacity).
    // Both use a real copper background — never the <mark> UA-default yellow.
    expect(marks[0].style.backgroundColor).toBe("var(--copper)");
    expect(marks[0].style.opacity).toBe("1");
    expect(marks[1].style.opacity).toBe("0.5");
  });
});
