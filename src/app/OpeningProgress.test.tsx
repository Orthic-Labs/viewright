// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPENING_PROGRESS_DELAY_MS, OpeningProgress } from "./OpeningProgress";

describe("OpeningProgress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays hidden for a fast load", () => {
    render(<OpeningProgress fileName="small.docx" />);
    act(() => {
      vi.advanceTimersByTime(OPENING_PROGRESS_DELAY_MS - 1);
    });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an accessible progress bar once the load exceeds the delay", () => {
    render(<OpeningProgress fileName="big.pdf" />);
    act(() => {
      vi.advanceTimersByTime(OPENING_PROGRESS_DELAY_MS);
    });
    const bar = screen.getByRole("progressbar", { name: "Opening big.pdf" });
    expect(bar).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Opening big.pdf…");
  });

  it("falls back to a generic label when the file name is empty", () => {
    render(<OpeningProgress fileName="" />);
    act(() => {
      vi.advanceTimersByTime(OPENING_PROGRESS_DELAY_MS);
    });
    expect(screen.getByRole("progressbar", { name: "Opening document" })).toBeInTheDocument();
  });

  it("cancels the pending reveal when unmounted before the delay", () => {
    const { unmount } = render(<OpeningProgress fileName="quick.png" />);
    unmount();
    act(() => {
      vi.advanceTimersByTime(OPENING_PROGRESS_DELAY_MS * 2);
    });
    expect(document.querySelector("[role=progressbar]")).toBeNull();
  });
});
