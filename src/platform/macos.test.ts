import { describe, expect, it } from "vitest";
import { isMacOS } from "./macos";

describe("isMacOS", () => {
  it("accepts Mac user agents only", () => {
    expect(isMacOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe(true);
    expect(isMacOS("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
  });
});
