// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlCloseConfirm } from "./chrome";

afterEach(cleanup);

describe("HtmlCloseConfirm", () => {
  const setup = (mode: "save" | "close") => {
    const h = { onSaveCurrent: vi.fn(), onSaveAll: vi.fn(), onDiscardAll: vi.fn(), onCancel: vi.fn() };
    render(
      <HtmlCloseConfirm
        title="index.html"
        mode={mode}
        activeName="about.html"
        dirtyNames={["index.html", "about.html"]}
        {...h}
      />,
    );
    return h;
  };

  it("lists every dirty page name", () => {
    setup("close");
    // about.html only appears in the dirty list (the heading names the entry, index.html).
    expect(screen.getByText(/about\.html/)).toBeInTheDocument();
  });

  it("wires Save current / Save all / Discard all / Cancel to their handlers", () => {
    const h = setup("close");
    fireEvent.click(screen.getByText("Save all"));
    fireEvent.click(screen.getByText("Save current"));
    fireEvent.click(screen.getByText("Discard all"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(h.onSaveAll).toHaveBeenCalledTimes(1);
    expect(h.onSaveCurrent).toHaveBeenCalledTimes(1);
    expect(h.onDiscardAll).toHaveBeenCalledTimes(1);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
  });

  it("frames the prompt around closing only in close mode", () => {
    setup("save");
    expect(screen.getByText("Unsaved pages")).toBeInTheDocument();
    cleanup();
    setup("close");
    expect(screen.getByText("Save changes before closing?")).toBeInTheDocument();
  });
});
