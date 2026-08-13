import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildEigenpalThemeCss } from "./eigenpalTheme";
import { THEMES } from "../../settings/themes";

// Regression guard for the original toolbar bug: the @eigenpal fork reads a fixed set of CSS vars
// and silently falls back to *unset* (transparent/white) for any DocxPane forgets to define. The
// first integration defined 11 of 22 --doc-* vars → white chrome. This test parses the SHIPPED fork
// dist for every var it references and asserts buildEigenpalThemeCss covers all of them. If the fork is
// re-pulled and adds a var, this fails loudly instead of regressing the theme.

function readDist(pkg: string): string {
  const dir = join(process.cwd(), "node_modules", pkg, "dist");
  let blob = "";
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(css|js|mjs)$/.test(e.name)) blob += readFileSync(p, "utf8");
    }
  };
  walk(dir);
  return blob;
}

describe("eigenpal fork CSS var coverage", () => {
  // The react package owns all themed chrome (toolbar, menus, dialogs) — where the original white-bar
  // bug lived, and the only @eigenpal package hoisted to top-level node_modules (core/agents/i18n are
  // transitive, nested in pnpm's store). core is the headless engine; its layout-painter renders the
  // document "paper" page, intentionally left white.
  const dist = readDist("@eigenpal/docx-editor-react");
  const theme = THEMES[0];
  const css = buildEigenpalThemeCss(theme.tokens, theme.tokens.primary, theme.mode);
  const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1].toLowerCase()));

  it("defines every --doc-* var the fork chrome references", () => {
    const referenced = new Set(
      [...dist.matchAll(/var\((--doc-[a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()),
    );
    expect(referenced.size).toBeGreaterThan(10); // sanity: fork really does use the palette
    const missing = [...referenced].filter((v) => !defined.has(v));
    expect(
      missing,
      `fork references --doc-* vars DocxPane does not define: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("defines every shadcn var the fork consumes as hsl(var(--x))", () => {
    const referenced = new Set(
      [...dist.matchAll(/hsl\(var\((--[a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()),
    );
    expect(referenced.size).toBeGreaterThan(0);
    const missing = [...referenced].filter((v) => !defined.has(v));
    expect(
      missing,
      `fork consumes hsl(var(--x)) DocxPane does not define: ${missing.join(", ")}`,
    ).toEqual([]);
  });
});
