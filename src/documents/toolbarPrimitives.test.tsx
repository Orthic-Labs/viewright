// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dropdown, Item } from "./toolbarPrimitives";

afterEach(() => cleanup());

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
