// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenUrlDialog } from "./chrome";

describe("OpenUrlDialog", () => {
  afterEach(() => cleanup());

  it("accepts bare localhost ports", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("e.g. localhost:5173"), { target: { value: "localhost:5173" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("localhost:5173");
  });

  it("blocks non-loopback URLs with inline validation", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("e.g. localhost:5173"), { target: { value: "https://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText("Use localhost, 127.0.0.1, or [::1].")).toBeInTheDocument();
  });
});
