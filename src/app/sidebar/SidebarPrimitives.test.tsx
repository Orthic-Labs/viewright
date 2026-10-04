// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PopItem, Popover } from "./SidebarPrimitives";

afterEach(cleanup);

describe("sidebar Popover keyboard support", () => {
  it("focuses the first item, moves with arrows, and closes on Escape", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(
      <Popover onClose={onClose} className="">
        <PopItem onClick={vi.fn()}>First</PopItem>
        <PopItem onClick={vi.fn()}>Second</PopItem>
      </Popover>,
    );
    expect(screen.getByRole("menuitem", { name: "First" })).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Second" })).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    act(() => vi.advanceTimersByTime(100));
    expect(onClose).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
