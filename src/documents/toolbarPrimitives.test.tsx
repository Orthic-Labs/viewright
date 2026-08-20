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

describe("Dropdown trigger activation", () => {
  const renderDropdown = (disabled = false) =>
    render(
      <Dropdown label="Row" title="Row" disabled={disabled}>
        {() => <Item onRun={vi.fn()}>Insert below</Item>}
      </Dropdown>,
    );
  const item = () => screen.queryByRole("menuitem", { name: "Insert below" });

  it("opens exactly once on pointer mousedown followed by the pointer click", () => {
    renderDropdown();
    const trigger = screen.getByRole("button", { name: "Row" });

    fireEvent.mouseDown(trigger); // opens
    pointerClick(trigger); // pointer follow-up (detail 1) must be suppressed, not toggle again

    expect(item()).toBeInTheDocument(); // still open => toggled exactly once
  });

  it("opens on a detail-0 keyboard/programmatic/native click", () => {
    renderDropdown();
    const trigger = screen.getByRole("button", { name: "Row" });

    fireEvent.click(trigger); // detail 0 — Enter/Space/.click() shape, no preceding mousedown

    expect(item()).toBeInTheDocument();
  });

  it("a cancelled pointer sequence does not poison later activation", () => {
    renderDropdown();
    const trigger = screen.getByRole("button", { name: "Row" });

    fireEvent.mouseDown(trigger); // opens
    // ... pointer released elsewhere: the matching click never arrives.
    expect(item()).toBeInTheDocument();

    // A later, unrelated keyboard/native activation must still toggle (close), i.e. it was
    // not swallowed by stale "already ran" state.
    fireEvent.click(trigger); // detail 0
    expect(item()).not.toBeInTheDocument();
  });

  it("does nothing while disabled", () => {
    renderDropdown(true);
    const trigger = screen.getByRole("button", { name: "Row" });

    fireEvent.mouseDown(trigger);
    pointerClick(trigger);
    fireEvent.click(trigger);

    expect(item()).not.toBeInTheDocument();
  });
});

describe("Item activation", () => {
  const openMenuWithItem = (itemProps: { disabled?: boolean } = {}) => {
    const onRun = vi.fn();
    render(
      <Dropdown label="Row" title="Row">
        {() => (
          <Item onRun={onRun} {...itemProps}>
            Insert below
          </Item>
        )}
      </Dropdown>,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    return { onRun, item: screen.getByRole("menuitem", { name: "Insert below" }) };
  };

  it("runs onRun exactly once on pointer mousedown followed by the pointer click", () => {
    const { onRun, item: row } = openMenuWithItem();

    fireEvent.mouseDown(row); // runs
    pointerClick(row); // pointer follow-up (detail 1) must be suppressed

    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("runs onRun exactly once on a detail-0 keyboard/programmatic/native click", () => {
    const { onRun, item: row } = openMenuWithItem();

    fireEvent.click(row); // detail 0

    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("does nothing while disabled", () => {
    const { onRun, item: row } = openMenuWithItem({ disabled: true });

    fireEvent.mouseDown(row);
    pointerClick(row);
    fireEvent.click(row);

    expect(onRun).not.toHaveBeenCalled();
  });
});
