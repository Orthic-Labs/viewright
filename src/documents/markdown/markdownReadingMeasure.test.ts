import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("markdown hybrid editor geometry", () => {
  const css = readFileSync(resolve(__dirname, "../../styles/index.css"), "utf8");

  it("centres prose on the persisted measure inside a full-width document", () => {
    // The doc element fills the scroller; padding (resolved against the doc's own width via the
    // registered --vr-doc-pad <length>) insets the text to --doc-measure (full width default,
    // Settings.readingWidthPx). No hard width cap — the cap IS the padding.
    expect(css).toMatch(
      /\.vr-markdown-document-geometry,\s*\n\.vr-reading-measure\s*\{[^}]*--doc-measure, 100cqi[^}]*padding-inline:\s*var\(--vr-doc-pad\)/,
    );
    expect(css).toMatch(
      /\.vr-markdown-document-geometry,\s*\n\.vr-reading-measure\s*\{[^}]*max-width:\s*none/,
    );
    expect(css).not.toMatch(/\.vr-pm-markdown-doc\s*\{[^}]*max-width:\s*96rem/);
  });

  it("lets tables and code break out of the measure but never past the edge margin", () => {
    // --vr-breakout = min(2.5rem, pad − 1.25rem): positive only when there is real slack, so the
    // overhang can never reach the hidden-x scroller's clip edge.
    expect(css).toMatch(/--vr-breakout:\s*min\(2\.5rem, calc\(var\(--vr-doc-pad\) - 1\.25rem\)\)/);
    expect(css).toMatch(
      /\.vr-pm-code-fence,[^}]*\{[^}]*width:\s*calc\(100% \+ 2 \* var\(--vr-breakout\)\)[^}]*margin-inline:\s*calc\(-1 \* var\(--vr-breakout\)\)/,
    );
    expect(css).toMatch(/@property --vr-breakout/);
    expect(css).toMatch(/@property --vr-doc-pad/);
  });

  it("keeps protected blocks within document width & scrollable locally", () => {
    expect(css).toMatch(
      /#root \.vr-pm-markdown-doc > \.vr-pm-protected-block\s*\{[^}]*max-width:\s*100%[^}]*min-width:\s*0[^}]*overflow-x:\s*auto/,
    );
  });

  it("removes legacy prose measure breakout rules", () => {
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
