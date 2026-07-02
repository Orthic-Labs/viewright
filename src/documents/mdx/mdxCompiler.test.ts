// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const rootCtx = {
  documentPath: "/site/notes.mdx",
  rootPath: "/site",
};

describe("compileMdx", () => {
  it("builds a contained module graph for relative mdx + tsx imports", async () => {
    const files = new Map<string, string>([
      [
        "/site/Counter.tsx",
        [
          'import { shout } from "./words.ts";',
          "",
          "export default function Counter({ label }: { label: string }) {",
          "  return <section>{shout(label)}</section>;",
          "}",
          "",
        ].join("\n"),
      ],
      [
        "/site/words.ts",
        [
          "export function shout(value: string) {",
          "  return value.toUpperCase();",
          "}",
          "",
        ].join("\n"),
      ],
    ]);

    const { compileMdx } = await importFresh(files);
    const result = await compileMdx(
      ['import Counter from "./Counter.tsx";', "", '<Counter label="hi" />', ""].join("\n"),
      rootCtx,
    );

    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(result.entryId).toBe("https://viewright.invalid/site/notes.mdx");
    expect(Object.keys(result.modules)).toEqual(
      expect.arrayContaining([
        "https://viewright.invalid/site/notes.mdx",
        "https://viewright.invalid/site/Counter.tsx",
        "https://viewright.invalid/site/words.ts",
      ]),
    );
    expect(result.modules["https://viewright.invalid/site/notes.mdx"]).toMatchObject({ kind: "mdx" });
    expect(result.modules["https://viewright.invalid/site/Counter.tsx"]).toMatchObject({ kind: "cjs" });
    expect(result.modules["https://viewright.invalid/site/Counter.tsx"]?.code).toContain("require('./words.ts')");
    expect(result.modules["https://viewright.invalid/site/Counter.tsx"]?.code).toContain("createElement('section'");
  });

  it("includes side-effect-only local imports in the contained module graph", async () => {
    const files = new Map<string, string>([
      [
        "/site/setup.js",
        [
          "globalThis.__viewrightSideEffect = (globalThis.__viewrightSideEffect ?? 0) + 1;",
          "export const loaded = true;",
          "",
        ].join("\n"),
      ],
    ]);

    const { compileMdx } = await importFresh(files);
    const result = await compileMdx(
      ['import "./setup.js";', "", "# hi", ""].join("\n"),
      rootCtx,
    );

    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(Object.keys(result.modules)).toContain(
      "https://viewright.invalid/site/setup.js",
    );
    expect(result.modules["https://viewright.invalid/site/setup.js"]).toMatchObject({
      kind: "cjs",
    });
  });

  it("compiles the root MDX dogfood fixture with same-folder imports", async () => {
    const names = [
      "MDX-COVERAGE-DOGFOOD.mdx",
      "MDX-COVERAGE-CHILD.mdx",
      "MDX-COVERAGE-IMPORT.tsx",
    ];
    const files = new Map<string, string>(
      names.map((name) => [`/${name}`, readFileSync(join(process.cwd(), name), "utf8")]),
    );

    const { compileMdx } = await importFresh(files);
    const result = await compileMdx(files.get("/MDX-COVERAGE-DOGFOOD.mdx") ?? "", {
      documentPath: "/MDX-COVERAGE-DOGFOOD.mdx",
      rootPath: "/MDX-COVERAGE-DOGFOOD.mdx",
    });

    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(Object.keys(result.modules)).toEqual(
      expect.arrayContaining([
        "https://viewright.invalid/MDX-COVERAGE-DOGFOOD.mdx",
        "https://viewright.invalid/MDX-COVERAGE-CHILD.mdx",
        "https://viewright.invalid/MDX-COVERAGE-IMPORT.tsx",
      ]),
    );
  });

  it("fails closed when a contained child module uses a bare import", async () => {
    const files = new Map<string, string>([
      [
        "/site/Counter.tsx",
        [
          'import React from "react";',
          "",
          "export default function Counter() {",
          '  return <div>bad</div>;',
          "}",
          "",
        ].join("\n"),
      ],
    ]);

    const { compileMdx } = await importFresh(files);
    const result = await compileMdx(
      ['import Counter from "./Counter.tsx";', "", "<Counter />", ""].join("\n"),
      rootCtx,
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("bare-import");
    expect(result.error.message).toContain("react");
  });
});

async function importFresh(files: Map<string, string>) {
  vi.resetModules();
  vi.doMock("../../state/tauriBridge", () => ({
    grantRelativeFile: vi.fn(async (docPath: string, rel: string) => {
      const base = docPath.replace(/\\/g, "/").replace(/\/[^/]*$/, "");
      const resolved = new URL(rel, `https://viewright.invalid${base}/`).pathname;
      return files.has(resolved) ? resolved : null;
    }),
    readRelativeScript: vi.fn(async (docPath: string, rel: string) => {
      const base = docPath.replace(/\\/g, "/").replace(/\/[^/]*$/, "");
      const resolved = new URL(rel, `https://viewright.invalid${base}/`).pathname;
      return files.get(resolved) ?? null;
    }),
  }));
  return await import("./mdxCompiler");
}

