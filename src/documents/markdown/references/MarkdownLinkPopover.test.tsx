// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveMarkdownLinkModel } from "./markdownLink";
import { MarkdownLinkPopover } from "./MarkdownLinkPopover";

afterEach(cleanup);

describe("MarkdownLinkPopover", () => {
  it("renders an accessible dialog & supports keyboard Apply flow", () => {
    const onApply = vi.fn(() => null);
    const model = resolveMarkdownLinkModel({
      source: "Read",
      selection: { anchor: 0, head: 4 },
    });
    render(<MarkdownLinkPopover model={model} onApply={onApply} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("heading", { name: "Add link" })).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Address" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Address" }), {
      target: { value: "https://example.com" },
    });
    fireEvent.submit(dialog);
    expect(onApply).toHaveBeenCalledWith({
      text: "Read",
      address: "https://example.com",
      title: "",
    });
  });

  it("handles Ctrl/Cmd+K, rejects modified shortcuts, & closes on Escape", () => {
    const onShortcut = vi.fn();
    const onCancel = vi.fn();
    const model = resolveMarkdownLinkModel({
      source: "Read",
      selection: { anchor: 0, head: 4 },
    });
    render(
      <MarkdownLinkPopover
        model={model}
        onApply={() => null}
        onShortcut={onShortcut}
        onCancel={onCancel}
      />,
    );
    const shortcut = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(true);
    expect(onShortcut).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Address" }));

    const shifted = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shifted);
    expect(shifted.defaultPrevented).toBe(false);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("does not intercept Ctrl/Cmd+K for protected content", () => {
    const onShortcut = vi.fn();
    const model = resolveMarkdownLinkModel({
      source: "```md\n[Read](docs.md)\n```",
      selection: { anchor: 8, head: 8 },
      protectedRanges: [{ from: 0, to: 25, reason: "Protected block." }],
    });
    render(<MarkdownLinkPopover model={model} onApply={() => null} onShortcut={onShortcut} />);
    const shortcut = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(false);
    expect(onShortcut).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Link editing unavailable" })).toBeInTheDocument();
  });

  it("exposes Remove link when caret is inside an existing link", () => {
    const onRemove = vi.fn(() => null);
    const source = "See [Docs](docs.md)";
    const from = source.indexOf("[");
    const to = source.length;
    const model = resolveMarkdownLinkModel({
      source,
      selection: { anchor: from + 2, head: from + 2 },
      links: [{ kind: "link", range: { from, to } }],
    });
    render(<MarkdownLinkPopover model={model} onApply={() => null} onRemove={onRemove} />);
    expect(screen.getByRole("heading", { name: "Edit link" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
