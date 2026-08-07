// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { renderMarkdownExport } from "./renderMarkdownExport";

describe("renderMarkdownExport", () => {
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      queueMicrotask(() => callback(performance.now()));
      return 1;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("renders one immutable core revision through the canonical body & cleans its host", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/example.md",
      initialLogicalSource: "---\ntitle: Export title\n---\n\n# First\n",
    });
    const captured = core.snapshot();
    const resultPromise = renderMarkdownExport({
      snapshot: captured,
      documentPath: "/tmp/example.md",
      fallbackTitle: "example",
      theme: "light",
      remoteImages: "preserve",
    });
    core.applyCommand({
      edits: [
        {
          from: captured.logicalSource.length,
          to: captured.logicalSource.length,
          insert: "# Later\n",
          inheritMode: "inherit",
        },
      ],
      expectedRevision: captured.revision,
      origin: "source",
      label: "later edit",
    });
    const result = await resultPromise;
    expect(result.revision).toBe(captured.revision);
    expect(result.title).toBe("Export title");
    expect(result.htmlFragment).toContain("First");
    expect(result.htmlFragment).not.toContain("Later");
    expect(result.htmlDocument).toContain("default-src 'none'");
    expect(document.querySelector("[data-vr-markdown-export-host]")).toBeNull();
  });

  it("renders safe HTML only when export explicitly enables it", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/example.md",
      initialLogicalSource: '<p onclick="alert(1)">safe</p><script>bad()</script>',
    });
    const base = {
      snapshot: core.snapshot(),
      fallbackTitle: "example",
      theme: "light" as const,
      remoteImages: "omit" as const,
    };
    const off = await renderMarkdownExport(base);
    const on = await renderMarkdownExport({ ...base, safeHtmlEnabled: true });
    expect(off.htmlFragment).not.toContain("safe");
    expect(on.htmlFragment).toContain("safe");
    expect(on.htmlFragment).not.toContain("script");
    expect(on.htmlFragment).not.toContain("onclick");
  });
});
