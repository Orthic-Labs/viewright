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

  it("keeps the supported table on the reader surface with no duplicate overlay editor", () => {
    // Contract 14: the ordinary table's only editing surface is the native PM
    // cells; the overlay editor and its occlusion rules must stay removed.
    expect(css).not.toMatch(/\.vr-markdown-table-block-editor/);
    expect(css).not.toMatch(/vr-markdown-table-occluded/);
    expect(css).not.toMatch(/vr-markdown-table-edit-open/);
  });

  it("keeps protected block editors continuous with the reader surface", () => {
    const protectedCss = readFileSync(resolve(__dirname, "./ProtectedBlock.css"), "utf8");
    expect(protectedCss).toMatch(
      /#root \.vr-protected-editor-shell\s*\{[^}]*background:\s*var\(--reader-surface\)[^}]*color:\s*var\(--doc-fg\)/,
    );
    expect(protectedCss).toMatch(
      /#root \.vr-protected-editor-textarea\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--reader-surface\) 94%, var\(--panel\)\)[^}]*color:\s*var\(--doc-fg\)/,
    );
  });
});
