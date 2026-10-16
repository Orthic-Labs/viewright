// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.fn();
vi.mock("../../state/tauriBridge", () => ({ readRelativeAsset: (...a: unknown[]) => read(...a) }));
vi.mock("@rightkit/platform-ui/headless", () => ({ toast: vi.fn() }));

import { toast } from "@rightkit/platform-ui/headless";
import { MAX_INLINE_TOTAL_BASE64_CHARS, buildPreviewHtml } from "./htmlInline";

describe("buildPreviewHtml aggregate budget", () => {
  beforeEach(() => {
    read.mockReset();
    vi.mocked(toast).mockClear();
  });

  it("stops reading once the aggregate cap is hit and tells the user", async () => {
    const chunk = "A".repeat(Math.floor(MAX_INLINE_TOTAL_BASE64_CHARS / 4) + 1);
    read.mockImplementation(async () => ({ mime: "image/png", base64: chunk }));
    const imgs = Array.from({ length: 100 }, (_, i) => `<img src="a${i}.png">`).join("");
    await buildPreviewHtml(`<html><body>${imgs}</body></html>`, "/d/p.html");
    expect(read.mock.calls.length).toBeLessThan(20);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("does not warn when within budget", async () => {
    read.mockResolvedValue({ mime: "image/png", base64: "AAAA" });
    await buildPreviewHtml(`<img src="a.png"><img src="b.png">`, "/d/p.html");
    expect(read).toHaveBeenCalledTimes(2);
    expect(toast).not.toHaveBeenCalled();
  });
});
