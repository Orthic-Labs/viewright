import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guards Phosphor icon import style.
 *
 * `@phosphor-icons/react`'s barrel entry re-exports from ~3,000 separate module files. Importing it
 * as a VALUE pulls that whole graph into every module that touches it: production output is still
 * tree-shaken, but Vite's dev server and vitest resolve the graph per file, which measured as
 * ~2s → ~40-157s of import time on `App.test.tsx` alone (2026-08-09). That surfaced as timing-out,
 * apparently-flaky tests rather than an obvious perf bug, which is why this is pinned.
 *
 * Per-icon entries (`@phosphor-icons/react/dist/icons/<Name>`) load 3 modules instead.
 * TYPE-only imports from the barrel are fine — they are erased before runtime.
 */
const SRC = import.meta.dirname;
const VALUE_IMPORT = /import\s+(?!type\s)\{[^}]*\}\s*from\s*["']@phosphor-icons\/react["']/;

describe("Phosphor icon imports", () => {
  it("never imports icons from the barrel entry", () => {
    // One recursive walk with dirents — a per-file statSync walk is slow enough to blow the
    // default 5s test timeout when the whole suite is running.
    const offenders = readdirSync(SRC, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((file) => VALUE_IMPORT.test(readFileSync(file, "utf8")));

    expect(offenders).toEqual([]);
  });
});
