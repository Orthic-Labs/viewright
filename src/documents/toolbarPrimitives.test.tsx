// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dropdown, Item, TBtn } from "./toolbarPrimitives";

afterEach(() => cleanup());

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
    fireEvent.click(btn); // browsers fire click after mousedown/mouseup for a real press
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("runs onRun exactly once for keyboard activation (Enter/Space produce a click with no prior mousedown)", () => {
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

    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("does not run onRun while disabled", () => {
    const onRun = vi.fn();
    render(<TBtn label="B" title="Bold" onRun={onRun} disabled />);
    const btn = screen.getByRole("button", { name: "Bold" });

    fireEvent.mouseDown(btn);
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
