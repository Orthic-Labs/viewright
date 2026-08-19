// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dropdown, Item, TBtn } from "./toolbarPrimitives";

afterEach(() => cleanup());

// Real browsers report MouseEvent.detail as the click count (1, 2, ...) for a pointer-generated
// click, and as 0 for a click produced by keyboard activation (Enter/Space) or a programmatic/
// assistive `.click()` call — see the UI Events spec's "click count" note and HTML's button
// activation behavior. jsdom's own event-map default for `fireEvent.click` leaves `detail`
// unset (0), so a *pointer* click must be simulated explicitly with `{ detail: 1 }`; the default
// `fireEvent.click(btn)` already matches the keyboard/programmatic shape without extra init.
const pointerClick = (btn: HTMLElement) => fireEvent.click(btn, { detail: 1 });

describe("TBtn activation", () => {
  it("runs onRun once on pointer mousedown, without stealing the editor selection", () => {
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    expect(fireEvent.mouseDown(btn)).toBe(false); // preventDefault'd
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("does not double-fire when a real pointer press follows mousedown with a click", () => {
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.mouseDown(btn);
    pointerClick(btn); // browsers fire a detail>0 click after mousedown/mouseup for a real press
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("runs a later keyboard/native click when the pointer click after mousedown never arrives", () => {
    // Regression: the previous implementation tracked "mousedown already ran it" in a ref that
    // stayed true forever if the matching click was cancelled (pointer released outside the
    // button, drag-away, etc). A subsequent unrelated keyboard/native activation was then
    // silently swallowed. Detecting via the click event's own `detail` instead of persisted
    // state can't go stale this way.
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.mouseDown(btn); // runs once
    // ... pointer released elsewhere: no click event ever reaches this button.
    expect(onRun).toHaveBeenCalledTimes(1);

    fireEvent.click(btn); // later, unrelated keyboard/native activation (detail 0)
    expect(onRun).toHaveBeenCalledTimes(2);
  });

  it("runs onRun exactly once for Enter activation", () => {
    // jsdom does not implement the browser default action that turns a button's Enter
    // keydown into a click event, so `fireEvent.keyDown(btn, { key: "Enter" })` alone would
    // exercise nothing here. We instead assert the browser-contract directly: per the HTML
    // spec, a button's Enter-triggered activation dispatches a `click` event with detail 0
    // and no preceding mousedown — so that is what's simulated and verified against TBtn's
    // onClick handler.
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.click(btn); // detail 0 by default — the Enter-activation shape
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("runs onRun exactly once for Space activation", () => {
    // Same browser-contract caveat as the Enter case above: Space-triggered button activation
    // also dispatches a detail-0 click with no preceding mousedown.
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.click(btn);
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("runs onRun exactly once for a synthetic/native click dispatched by assistive tech", () => {
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} />);
    const btn = screen.getByRole("button", { name: "Bold" });

    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); // detail 0
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("does not run onRun while disabled", () => {
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} disabled />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.mouseDown(btn);
    pointerClick(btn);
    fireEvent.click(btn);
    expect(onRun).not.toHaveBeenCalled();
  });

  it("decouples the accessible name from a contextual title via ariaLabel", () => {
    render(<TBtn label="B" title="Committing…" ariaLabel="Bold" onRun={vi.fn()} disabled />);
    const btn = screen.getByRole("button", { name: "Bold" });
    expect(btn).toHaveAttribute("title", "Committing…");
  });
});

describe("Dropdown menu rows", () => {
  it("keeps menu labels and shortcuts on one line", async () => {
    render(
      <Dropdown variant="menu" label="File" title="File" panelWidth={140}>
        {() => (
          <>
            <Item hint="Ctrl+Shift+S" onRun={vi.fn()}>
              Save As...
            </Item>
            <Item hint="Ctrl+A" onRun={vi.fn()}>
              Select all
            </Item>
          </>
        )}
      </Dropdown>,
    );

    fireEvent.mouseDown(screen.getByRole("button", { name: "File" }));

    // Item rows are role="menuitem" (a11y), not generic buttons.
    const saveAs = await screen.findByRole("menuitem", { name: /Save As/ });
    expect(saveAs.closest('[role="menu"]')).toHaveClass("no-print");
    expect(saveAs).toHaveClass("whitespace-nowrap");
    expect(screen.getByText("Save As...")).toHaveClass("whitespace-nowrap");
    expect(screen.getByText("Ctrl+Shift+S")).toHaveClass("whitespace-nowrap");
    expect(screen.getByText("Select all")).toHaveClass("whitespace-nowrap");
  });
});
