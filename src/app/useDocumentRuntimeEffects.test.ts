import { describe, expect, it, vi } from "vitest";
import { handleOpenFileEvent } from "./useDocumentRuntimeEffects";

describe("native open-file image-drop coordination", () => {
  it("opens each open-file event once", () => {
    const open = vi.fn();

    handleOpenFileEvent("c:/docs/first.png", open);

    expect(open).toHaveBeenCalledWith("c:/docs/first.png");
  });
});
