// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";

const ctx = { documentPath: "/site/notes.mdx", rootPath: "/site/notes.mdx" };

function bridgeStubs(
  overrides: Partial<{
    grantRelativeFile: (a: string, b: string, c: string) => Promise<string | null>;
    readRelativeScript: (a: string, b: string, c: string) => Promise<string | null>;
  }> = {},
) {
  return {
    grantRelativeFile: overrides.grantRelativeFile ?? vi.fn(async () => null),
    readRelativeScript: overrides.readRelativeScript ?? vi.fn(async () => null),
  };
}

describe("mdxResolver", () => {
  it("rejects bare imports (e.g. 'react')", async () => {
    const b = bridgeStubs();
    // @ts-expect-error — test injects a partial mock surface
    globalThis.__mdxBridgeStubs__ = b;
    // Use vi.doMock-style: call directly; resolver signature is (spec, ctx).
    const { resolveImport: r } = await importFresh(b);
    const res = await r("react", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("bare-import");
  });

  it("rejects remote imports (e.g. 'https://x.js')", async () => {
    const { resolveImport: r } = await importFresh(bridgeStubs());
    const res = await r("https://x.js", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("remote-import");
  });

  it("rejects absolute paths (e.g. '/etc/passwd')", async () => {
    const { resolveImport: r } = await importFresh(bridgeStubs());
    const res = await r("/etc/passwd", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("absolute-path");
  });

  it("rejects unknown extensions (e.g. '.css', '.svg')", async () => {
    const { resolveImport: r } = await importFresh(bridgeStubs());
    const res = await r("./style.css", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("bad-extension");
  });

  it("rejects relative paths that escape the root", async () => {
    const b = bridgeStubs({ grantRelativeFile: vi.fn(async () => null) });
    const { resolveImport: r } = await importFresh(b);
    const res = await r("../../../etc/passwd", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("escapes-root");
  });

  it("accepts contained relative imports (.mdx .md .js .jsx .ts .tsx)", async () => {
    for (const ext of ["mdx", "md", "js", "jsx", "ts", "tsx"]) {
      const b = bridgeStubs({
        grantRelativeFile: vi.fn(async () => `/site/comp.${ext}`),
        readRelativeScript: vi.fn(async () => "export default () => null;"),
      });
      const { resolveImport: r } = await importFresh(b);
      const res = await r(`./comp.${ext}`, ctx);
      expect(res.kind).toBe("source");
      expect(b.grantRelativeFile).toHaveBeenCalledWith(
        "/site/notes.mdx",
        `./comp.${ext}`,
        "/site/notes.mdx",
      );
      expect(b.readRelativeScript).toHaveBeenCalledWith(
        "/site/notes.mdx",
        `./comp.${ext}`,
        "/site/notes.mdx",
      );
    }
  });

  it("reports every successful grant via onGrant (so the owning tab can revoke it on close)", async () => {
    const b = bridgeStubs({
      grantRelativeFile: vi.fn(async () => "/site/comp.js"),
      readRelativeScript: vi.fn(async () => "export default () => null;"),
    });
    const { resolveImport: r } = await importFresh(b);
    const onGrant = vi.fn();
    const res = await r("./comp.js", { ...ctx, onGrant });
    expect(res.kind).toBe("source");
    expect(onGrant).toHaveBeenCalledWith("/site/comp.js");
  });

  it("does not call onGrant when the grant is refused (escapes-root)", async () => {
    const b = bridgeStubs({ grantRelativeFile: vi.fn(async () => null) });
    const { resolveImport: r } = await importFresh(b);
    const onGrant = vi.fn();
    const res = await r("./comp.js", { ...ctx, onGrant });
    expect(res.kind).toBe("error");
    expect(onGrant).not.toHaveBeenCalled();
  });

  it("rejects oversize imports (>2 MB)", async () => {
    const big = "x".repeat(2_000_001);
    const b = bridgeStubs({
      grantRelativeFile: vi.fn(async () => "/site/comp.js"),
      readRelativeScript: vi.fn(async () => big),
    });
    const { resolveImport: r } = await importFresh(b);
    const res = await r("./comp.js", ctx);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.code).toBe("too-large");
  });
});

// Re-import the resolver with a fresh bridge mock each test. We can't easily mock the static
// `import { ... } from "../../state/tauriBridge"` in the resolver file because it's a module-level
// binding, so we use a tiny indirection: the resolver imports the bridge, and we monkey-patch
// the bridge's exports by setting vi's `vi.mock` BEFORE each import. This helper isolates that.
async function importFresh(bridgeStubs: {
  grantRelativeFile: ReturnType<typeof vi.fn>;
  readRelativeScript: ReturnType<typeof vi.fn>;
}) {
  vi.resetModules();
  vi.doMock("../../state/tauriBridge", () => ({
    grantRelativeFile: bridgeStubs.grantRelativeFile,
    readRelativeScript: bridgeStubs.readRelativeScript,
  }));
  return await import("./mdxResolver");
}
