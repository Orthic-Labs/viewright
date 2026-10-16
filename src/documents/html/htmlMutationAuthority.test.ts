import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = __dirname;
const sources = readdirSync(dir)
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.|\.bridge-mock\./.test(f))
  .map((f) => ({ f, text: readFileSync(join(dir, f), "utf8") }));

describe("HTML mutation authority", () => {
  it("only the mutation engine splices page source by range", () => {
    const splicers = sources
      .filter(({ text }) => /\.slice\(0,\s*[\w.]*range\.start\)\s*\+/.test(text))
      .map(({ f }) => f);
    expect(splicers).toEqual(["htmlMutationEngine.ts"]);
  });

  it("every page-source commit follows a commitPageMutation result", () => {
    for (const { f, text } of sources) {
      for (const m of text.matchAll(/commitSource\((\w+)(?:\.source)?\)/g)) {
        const arg = m[1];
        if (f === "HtmlDocument.tsx" && arg === "nextSource") continue; // the definition's own param
        expect(
          text.includes(`${arg} = commitPageMutation(`) || text.includes(`committed = commitPageMutation(`),
          `${f}: commitSource(${arg}) without commitPageMutation`,
        ).toBe(true);
      }
    }
  });

  it("no non-engine file builds source from innerRange slices", () => {
    for (const { f, text } of sources) {
      if (f === "htmlMutationEngine.ts") continue;
      expect(/innerRange[^;]*\)\s*\+\s*\w/.test(text), f).toBe(false);
    }
  });
});
