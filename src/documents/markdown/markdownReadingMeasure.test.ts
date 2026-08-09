import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Regression for the Markdown hybrid reading measure: on a wide window the ProseMirror host
// used to render full-bleed prose (up to ~96rem, effectively unconstrained at real window
// widths). Prose blocks now sit in a centred, font-relative ~72ch column, while tables/code/
// Mermaid/protected blocks are allowed to break out to a wider ~96ch column instead of being
// squeezed into reading width. See src/styles/index.css for the full rationale.
describe("markdown hybrid editor reading measure", () => {
  const css = readFileSync(resolve(__dirname, "../../styles/index.css"), "utf8");

  it("caps the editor column at a breakout width, scoped to the live app tree only", () => {
    // Scoped under `#root` (not the bare class) so the print-only clone that
    // documentPrinting.ts mounts as a sibling of #root, and the standalone export renderer,
    // are never constrained by this measure.
    expect(css).toMatch(/#root \.vr-pm-markdown-doc\s*\{[^}]*max-width:\s*96ch/);
  });

  it("gives prose blocks (paragraphs, headings, lists, blockquotes) the shared reading column", () => {
    expect(css).toMatch(
      /#root \.vr-pm-markdown-doc > :where\(p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, dl\)\s*\{[^}]*max-width:\s*var\(--vr-doc-measure\)[^}]*margin-left:\s*auto[^}]*margin-right:\s*auto/,
    );
  });

  it("lets protected/raw blocks (tables, code, Mermaid) break out to the wider column", () => {
    expect(css).toMatch(
      /#root \.vr-pm-markdown-doc > \.vr-pm-protected-block\s*\{[^}]*max-width:\s*96ch/,
    );
  });

  it("uses a font-relative unit (ch) rather than a fixed px measure, so it scales with --doc-size", () => {
    expect(css).toMatch(/--vr-doc-measure:\s*\d+ch/);
    expect(css).not.toMatch(/--vr-doc-measure:\s*\d+px/);
  });

  // The bug this guards: `ch` resolves against each element's OWN font-size. With a bare
  // `max-width: 72ch` on the shared prose selector, an h1 (font-size: 1.5em) got a ~50% wider
  // measure than its own body text, overflowed the 96ch cap, and visibly hung to the left of the
  // paragraph beneath it. Registering the custom property as a <length> makes the measure compute
  // once at the container's font-size and inherit already-resolved, so every prose block — heading
  // or paragraph — shares one left edge.
  it("resolves the measure once at the container so headings share the body text's edge", () => {
    expect(css).toMatch(
      /@property --vr-doc-measure\s*\{[^}]*syntax:\s*"<length>"[^}]*inherits:\s*true[^}]*\}/,
    );
    // The measure must be declared on the container, not re-declared per prose block.
    const proseBlock = css.match(
      /#root \.vr-pm-markdown-doc > :where\(p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, dl\)\s*\{[^}]*\}/,
    )?.[0];
    expect(proseBlock).toBeDefined();
    expect(proseBlock).not.toMatch(/max-width:\s*\d+ch/);
  });
});
