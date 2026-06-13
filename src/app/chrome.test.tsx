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

    fireEvent.change(screen.getByPlaceholderText("e.g. localhost:5173 or dev.example.com"), { target: { value: "localhost:5173" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("localhost:5173");
  });

  it("accepts explicit web URLs", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("e.g. localhost:5173 or dev.example.com"), { target: { value: "https://dev.oneclickdrive.biz/license/" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("https://dev.oneclickdrive.biz/license/");
  });

  it("blocks non-web input with inline validation", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("e.g. localhost:5173 or dev.example.com"), { target: { value: "not a url" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText("Enter an http(s) URL, localhost preview, or bare domain.")).toBeInTheDocument();
  });
});
