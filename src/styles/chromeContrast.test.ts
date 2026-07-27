import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("chrome contrast styles", () => {
  it("prevents accent foreground tokens from becoming unreadable inside app chrome", () => {
    const css = readFileSync(resolve(__dirname, "index.css"), "utf8");

    expect(css).toContain(".vr-chrome :where(.text-copper, .text-copper-hi)");
    expect(css).toContain(".vr-chrome :where(.hover\\:text-copper:hover, .hover\\:text-copper-hi:hover)");
    expect(css).toContain("color: var(--paper);");
  });

  it("keeps macOS titlebar and sidebar on one transparent native-backed material", () => {
    const css = readFileSync(resolve(__dirname, "index.css"), "utf8");

    expect(css).toContain('header.vr-chrome {\n  background: rgb(28 29 32 / 0.22);');
    expect(css).toContain('[data-vr-sidebar] {\n  background: rgb(28 29 32 / 0.22);');
    expect(css).toContain('.vr-app-shell > main {\n  background: transparent;');
  });
});
