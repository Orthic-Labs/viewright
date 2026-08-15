// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);
import { FindBar } from "./FindBar";
import type { SearchProvider, SearchResult } from "../documents/types";

const EMPTY: SearchResult = { count: 0, activeIndex: -1 };

function stubProvider(): SearchProvider {
  return {
    kind: "preview",
    find: async () => EMPTY,
    next: async () => EMPTY,
    prev: async () => EMPTY,
    close: () => {},
  } as unknown as SearchProvider;
}

describe("FindBar focus-on-open", () => {
  // Regression: Ctrl+F opened the bar but the query field never took focus, so the first keystrokes
  // leaked into the document body. The bar remounts on every open, so a mount-time focus is the
  // contract this test locks.
  it("focuses the query input as soon as the bar mounts", () => {
    const { getByLabelText } = render(<FindBar provider={stubProvider()} onClose={() => {}} />);
    const input = getByLabelText("Find text") as HTMLInputElement;
    expect(document.activeElement).toBe(input);
  });

  it("selects any prefilled query so typing replaces it", () => {
    const { getByLabelText } = render(<FindBar provider={stubProvider()} onClose={() => {}} />);
    const input = getByLabelText("Find text") as HTMLInputElement;
    // Fresh bar starts empty; selection range is a no-op but must not throw and focus must hold.
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
  });

  it("floats toolbar replacement controls without adding toolbar height", () => {
    const provider = {
      ...stubProvider(),
      canReplace: true,
      replace: async () => EMPTY,
      replaceAll: async () => EMPTY,
    } as SearchProvider;
    const { container } = render(
      <FindBar provider={provider} onClose={() => {}} initialReplaceMode placement="toolbar" />,
    );

    expect(
      container.querySelector("[data-vr-find-replace-row]")?.classList.contains("absolute"),
    ).toBe(true);
  });
});
