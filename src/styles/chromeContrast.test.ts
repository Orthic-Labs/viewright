import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("chrome contrast styles", () => {
  it("prevents accent foreground tokens from becoming unreadable inside app chrome", () => {
    const css = readFileSync(resolve(__dirname, "index.css"), "utf8");

    expect(css).toContain(".vr-chrome :where(.text-copper, .text-copper-hi)");
    expect(css).toContain(
      ".vr-chrome :where(.hover\\:text-copper:hover, .hover\\:text-copper-hi:hover)",
    );
    expect(css).toContain("color: var(--paper);");
  });
});
