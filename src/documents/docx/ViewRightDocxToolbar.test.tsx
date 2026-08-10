// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TableGridPicker } from "./ViewRightDocxToolbar";

afterEach(cleanup);

describe("TableGridPicker", () => {
  it("moves keyboard focus through table dimensions", () => {
    render(<TableGridPicker onPick={vi.fn()} />);
    const first = screen.getByRole("button", { name: "Insert 1 row by 1 column" });

    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Insert 1 row by 2 columns" }),
    );

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Insert 2 rows by 2 columns" }),
    );
  });

  it("selects keyboard-focused dimensions with Enter", () => {
    const onPick = vi.fn();
    render(<TableGridPicker onPick={onPick} />);
    const cell = screen.getByRole("button", { name: "Insert 3 rows by 4 columns" });

    cell.focus();
    fireEvent.keyDown(cell, { key: "Enter" });

    expect(onPick).toHaveBeenCalledWith(3, 4);
  });
});
