// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastViewport } from "./ToastViewport";
import { toast } from "../state/toastBus";

afterEach(() => cleanup());

describe("ToastViewport", () => {
  it("shows a toast pushed onto the bus and dismisses it on click", () => {
    vi.useFakeTimers();
    try {
      render(<ToastViewport />);
      act(() => void toast("Saved notes.md", "success"));
      expect(screen.getByText("Saved notes.md")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
      // exit animation plays for 150ms before the element is removed
      act(() => vi.advanceTimersByTime(160));
      expect(screen.queryByText("Saved notes.md")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks error toasts as alerts and lives in a polite live region", () => {
    const { container } = render(<ToastViewport />);
    act(() => void toast("Couldn't save", "error"));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save");
    expect(container.querySelector('[aria-live="polite"]')).toBeInTheDocument();
  });

  it("auto-dismisses after its TTL", () => {
    vi.useFakeTimers();
    try {
      render(<ToastViewport />);
      act(() => void toast("Heads up", "info"));
      expect(screen.getByText("Heads up")).toBeInTheDocument();
      // TTL fires at 3000ms; separate act for the 150ms exit animation timer
      act(() => vi.advanceTimersByTime(3001));
      act(() => vi.advanceTimersByTime(200));
      expect(screen.queryByText("Heads up")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a compact scrollable stack inside short and narrow viewports", () => {
    const { container } = render(<ToastViewport />);
    const viewport = container.querySelector('[aria-live="polite"]');

    expect(viewport).toHaveClass("max-h-[calc(100vh-1rem)]");
    expect(viewport).toHaveClass("w-[min(20rem,calc(100vw-1rem))]");
    expect(viewport).toHaveClass("overflow-y-auto");

    act(() => void toast("Compact", "info"));
    expect(screen.getByText("Compact").parentElement).toHaveClass("px-2.5", "py-1.5");
  });
});
