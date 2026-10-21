// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownLinkPopover } from "./references/MarkdownLinkPopover";
import { useSlashMenuEscape } from "./useSlashMenuEscape";

const model = {
  mode: "insert",
  from: 0,
  to: 0,
  text: "",
  address: "",
  title: "",
} as never;

function Harness({ close, cancel }: { close: (r: boolean) => void; cancel: () => void }) {
  useSlashMenuEscape(true, close);
  return <MarkdownLinkPopover model={model} onApply={() => null} onCancel={cancel} />;
}

describe("slash menu over link popover", () => {
  it("one Escape with focus in the popover closes only the slash menu", () => {
    const close = vi.fn();
    const cancel = vi.fn();
    render(<Harness close={close} cancel={cancel} />);
    const input = screen.getAllByRole("textbox")[0];
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith(true);
    expect(cancel).not.toHaveBeenCalled();
  });
});
