// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const win = vi.hoisted(() => ({
  setBackgroundColor: vi.fn(async () => {}),
  show: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }));

describe("useReadyShow", () => {
  it("prepaints, runs beforeShow, then shows once after first layout commit", async () => {
    const { useReadyShow } = await import("./useReadyShow");
    const beforeShow = vi.fn(async () => {});
    function Root() { useReadyShow(beforeShow); return null; }

    render(<Root />);
    await vi.waitFor(() => expect(win.show).toHaveBeenCalledOnce());
    expect(win.setBackgroundColor).toHaveBeenCalledBefore(beforeShow);
    expect(beforeShow).toHaveBeenCalledBefore(win.show);
  });
});
