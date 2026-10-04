// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownSelectionBubble } from "./MarkdownSelectionBubble";

afterEach(cleanup);

describe("MarkdownSelectionBubble", () => {
  it("stays hidden without an editor selection", () => {
    render(<MarkdownSelectionBubble getEditorView={() => null} onCommand={vi.fn()} />);
    document.dispatchEvent(new Event("selectionchange"));
    expect(document.querySelector("[data-vr-selection-bubble]")).toBeNull();
  });
});
