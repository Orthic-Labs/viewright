import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("editor caret contrast", () => {
  // Regression: the vendored DOCX editor ships an unscoped global
  // `[contenteditable=true]{caret-color:#000}` that leaked onto the Markdown ProseMirror
  // surface, rendering a black caret that vanished on dark themes. Our override must stay,
  // and it must outspecify the leaked global (extra `[contenteditable="true"]` qualifier).
  it("forces a theme-accent caret on the markdown ProseMirror surface", () => {
    const css = readFileSync(resolve(__dirname, "index.css"), "utf8");

    expect(css).toContain('.vr-pm-markdown-doc[contenteditable="true"]');
    expect(css).toMatch(
      /\.vr-pm-markdown-doc\[contenteditable="true"\]\s*\{[^}]*caret-color:\s*var\(--copper\)/,
    );
  });

  it("keeps the vendored leaked global that the override defends against (guards the assumption)", () => {
    const vendorCss = readFileSync(
      resolve(__dirname, "../../vendor/docx-editor/packages/react/dist/styles.css"),
      "utf8",
    );
    // If this ever stops matching, the vendored editor changed its caret handling and the
    // override rationale should be re-checked.
    expect(vendorCss).toContain("[contenteditable=true]{caret-color:#000");
  });
});
