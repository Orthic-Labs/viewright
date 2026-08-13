// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownImageDialog } from "./MarkdownImageDialog";

afterEach(cleanup);

describe("MarkdownImageDialog", () => {
  it("exposes dialog semantics, closes on Escape, & restores focus", () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const onClose = vi.fn();
    const core = MarkdownDocumentCore.create({
      documentId: "image-dialog",
      initialLogicalSource: "text",
    });
    const view = render(
      <MarkdownImageDialog
        core={core}
        initialSelection={{ from: 2, to: 2 }}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Insert image" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.activeElement).toBe(screen.getByPlaceholderText("e.g. Checkout flow diagram"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
    core.dispose();
  });
});
