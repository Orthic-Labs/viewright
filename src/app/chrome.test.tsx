// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenUrlDialog } from "./chrome";

const inputPlaceholder = "e.g. localhost:5173 or D:\\Docs\\file.md";

describe("OpenUrlDialog", () => {
  afterEach(() => cleanup());

  it("accepts bare localhost ports", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(inputPlaceholder), {
      target: { value: "localhost:5173" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("localhost:5173");
  });

  it("accepts explicit web URLs", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(inputPlaceholder), {
      target: { value: "https://dev.oneclickdrive.biz/license/" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("https://dev.oneclickdrive.biz/license/");
  });

  it("accepts local file paths", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(inputPlaceholder), {
      target: { value: "D:\\Docs\\file.md" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).toHaveBeenCalledWith("D:\\Docs\\file.md");
  });

  it("blocks non-web input with inline validation", () => {
    const onOpen = vi.fn();
    render(<OpenUrlDialog onOpen={onOpen} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(inputPlaceholder), {
      target: { value: "not a url" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    expect(onOpen).not.toHaveBeenCalled();
    expect(
      screen.getByText("Enter a URL, localhost preview, bare domain, or local file path."),
    ).toBeInTheDocument();
  });
});
