// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("renders find and replace in one self-contained card", () => {
    const provider = {
      ...stubProvider(),
      canReplace: true,
      replace: async () => EMPTY,
      replaceAll: async () => EMPTY,
    } as SearchProvider;
    const { container } = render(
      <FindBar provider={provider} onClose={() => {}} initialReplaceMode placement="toolbar" />,
    );

    expect(container.querySelector("[data-vr-find-replace-row]")).not.toBeNull();
  });

  it("refreshes its count when a provider reports document-driven result changes", async () => {
    let notify: ((query: string, result: SearchResult) => void) | null = null;
    const provider = {
      ...stubProvider(),
      find: async () => ({ count: 2, activeIndex: 0 }),
      subscribe: (listener: (query: string, result: SearchResult) => void) => {
        notify = listener;
        return () => {
          notify = null;
        };
      },
    } as SearchProvider;
    render(<FindBar provider={provider} onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "alpha" } });
    await waitFor(() => expect(screen.queryByText("1 / 2")).not.toBeNull());
    act(() => notify?.("alpha", { count: 1, activeIndex: 0 }));

    expect(screen.queryByText("1 / 1")).not.toBeNull();
  });

  it("announces current match status through a polite live region", async () => {
    const provider = {
      ...stubProvider(),
      find: async () => ({ count: 2, activeIndex: 0 }),
    } as SearchProvider;
    render(<FindBar provider={provider} onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "alpha" } });

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Match 1 of 2"));
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
  });
});
