import { describe, expect, it, vi } from "vitest";
import { firstVisibleMarkdownBlock } from "./markdownLineTracking";

describe("firstVisibleMarkdownBlock", () => {
  it("chooses the first block reaching the reading line and falls back to the first block", () => {
    const above = {
      getBoundingClientRect: vi.fn(() => ({ bottom: 20 })),
    } as unknown as HTMLElement;
    const visible = {
      getBoundingClientRect: vi.fn(() => ({ bottom: 60 })),
    } as unknown as HTMLElement;

    expect(firstVisibleMarkdownBlock([above, visible], 40)).toBe(visible);
    expect(firstVisibleMarkdownBlock([above], 40)).toBe(above);
  });
});
