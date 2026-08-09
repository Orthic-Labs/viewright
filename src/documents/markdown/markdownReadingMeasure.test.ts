import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("markdown hybrid editor geometry", () => {
  const css = readFileSync(resolve(__dirname, "../../styles/index.css"), "utf8");

  it("restores the document width cap", () => {
    expect(css).toMatch(/\.vr-pm-markdown-doc\s*\{[^}]*max-width:\s*96rem/);
  });

  it("keeps protected blocks within document width & scrollable locally", () => {
    expect(css).toMatch(
      /#root \.vr-pm-markdown-doc > \.vr-pm-protected-block\s*\{[^}]*max-width:\s*100%[^}]*min-width:\s*0[^}]*overflow-x:\s*auto/,
    );
  });

  it("removes prose measure breakout rules", () => {
    expect(css).not.toMatch(/@property --vr-doc-measure/);
    expect(css).not.toMatch(/--vr-doc-measure/);
    expect(css).not.toMatch(/max-width:\s*(?:72|96)ch/);
  });
});
