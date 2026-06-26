// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useFocusTrap } from "./useFocusTrap";

function Trapped() {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true);
  return (
    <div ref={ref} role="dialog">
      <button type="button">first</button>
      <button type="button">second</button>
    </div>
  );
}

afterEach(() => cleanup());

describe("useFocusTrap", () => {
  it("focuses the first control and wraps Tab at the edges, restoring focus on unmount", () => {
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.appendChild(outside);
    outside.focus();
    expect(document.activeElement).toBe(outside);

    const { getByText, unmount } = render(<Trapped />);
    const first = getByText("first");
    const second = getByText("second");
    expect(document.activeElement).toBe(first);

    // Tab off the last element wraps to the first.
    second.focus();
    fireEvent.keyDown(second, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    // Shift+Tab off the first wraps to the last.
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(second);

    unmount();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});
