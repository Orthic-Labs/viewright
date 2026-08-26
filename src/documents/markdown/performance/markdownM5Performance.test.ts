import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownTextBuffer } from "../core/MarkdownTextBuffer";
import type { MarkdownCommand } from "../core/MarkdownDocumentTypes";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import {
  assertMarkdownPerformanceBudget,
  M5_MARKDOWN_PERFORMANCE_BUDGETS,
  percentile,
  runMarkdownPerformanceProbe,
} from "./markdownPerformanceProbe";
import {
  createMarkdownPerformanceFixture,
  MARKDOWN_PERFORMANCE_SIZES,
} from "./markdownPerformanceFixtures";

function typingCommand(from: number, insert: string): MarkdownCommand {
  return {
    edits: [{ from, to: from, insert, inheritMode: "preserve" }],
    origin: "source",
    label: insert.split(/\s+/).length > 100 ? "Paste" : "Typing",
    coalesceKey: "m5-performance",
    isolateHistory: true,
    timestampMs: 0,
  };
}

describe("Markdown M5 performance corpus", () => {
  it("contains every required syntax family at every exact fixture size", () => {
    for (const size of MARKDOWN_PERFORMANCE_SIZES) {
      const source = createMarkdownPerformanceFixture(size);
      expect(source).toHaveLength(size);
      expect(source).toContain("title: Markdown performance fixture");
      expect(source).toContain("[editable link]");
      expect(source).toContain("![diagram");
      expect(source).toContain("| Name | Value | Notes |");
      expect(source).toContain("- checklist item");
      expect(source).toContain("```ts");
      expect(source).toContain("<!-- protected fixture block");
    }
  });

  it("uses stable p95 calculation and rejects invalid sample counts", () => {
    expect(percentile([8, 2, 5, 1, 9], 0.95)).toBe(9);
    expect(percentile([8, 2, 5], 0)).toBe(2);
    expect(() => runMarkdownPerformanceProbe("input-latency", () => {}, { samples: 0 })).toThrow(
      /positive integer/,
    );
  });

  it.each(MARKDOWN_PERFORMANCE_SIZES)(
    "%s-character local typing stays within budget without LCS",
    (size) => {
      const source = createMarkdownPerformanceFixture(size);
      const core = MarkdownDocumentCore.create({
        documentId: `m5-${size}`,
        initialLogicalSource: source,
      });
      const from = source.indexOf("editable link") + "editable link".length;
      expect(from).toBeGreaterThan(0);
      if (size >= 50_000) {
        expect(MarkdownDocumentCore.willDiffUseLcs(source, `${source}x`)).toBe(false);
      }

      const result = runMarkdownPerformanceProbe(
        "input-latency",
        () => core.applyCommand(typingCommand(from, "x")),
        { warmup: 1, samples: 5, afterSample: () => expect(core.undo()).not.toBeNull() },
      );

      expect(core.snapshot().logicalSource).toBe(source);
      expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS["input-latency"]);
      assertMarkdownPerformanceBudget(result);
    },
  );

  it.each(MARKDOWN_PERFORMANCE_SIZES)("%s-character local source patch stays bounded", (size) => {
    const source = createMarkdownPerformanceFixture(size);
    let buffer = MarkdownTextBuffer.fromRaw(source);
    const from = source.indexOf("local-first");
    let undoEdit: ReturnType<MarkdownTextBuffer["apply"]>["inverse"] = [];
    const result = runMarkdownPerformanceProbe(
      "local-source-patch",
      () => {
        const applied = buffer.apply([{ from, to: from, insert: "x", inheritMode: "preserve" }]);
        buffer = applied.buffer;
        undoEdit = applied.inverse;
      },
      {
        warmup: 1,
        samples: 5,
        afterSample: () => {
          buffer = buffer.applyResolved(undoEdit);
        },
      },
    );

    expect(buffer.toRaw()).toBe(source);
    expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS["local-source-patch"]);
    assertMarkdownPerformanceBudget(result);
  });

  it.each(MARKDOWN_PERFORMANCE_SIZES)("%s-character undo/redo remains exact", (size) => {
    const source = createMarkdownPerformanceFixture(size);
    const core = MarkdownDocumentCore.create({
      documentId: `m5-history-${size}`,
      initialLogicalSource: source,
    });
    const from = source.indexOf("local-first");
    core.applyCommand(typingCommand(from, "x"));

    const result = runMarkdownPerformanceProbe(
      "undo-redo",
      () => {
        expect(core.undo()).not.toBeNull();
        expect(core.redo()).not.toBeNull();
      },
      { warmup: 1, samples: 5 },
    );

    expect(core.snapshot().logicalSource).toBe(source.slice(0, from) + "x" + source.slice(from));
    expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS["undo-redo"]);
    assertMarkdownPerformanceBudget(result);
  });

  it("keeps a 500-word paste within budget and undoable", () => {
    const source = createMarkdownPerformanceFixture(50_000);
    const core = MarkdownDocumentCore.create({
      documentId: "m5-paste",
      initialLogicalSource: source,
    });
    const paste = Array.from({ length: 500 }, (_, index) => `word${index}`).join(" ");
    const from = source.indexOf("local-first");
    const result = runMarkdownPerformanceProbe(
      "paste",
      () => core.applyCommand(typingCommand(from, paste)),
      { warmup: 1, samples: 5, afterSample: () => expect(core.undo()).not.toBeNull() },
    );

    expect(core.snapshot().logicalSource).toBe(source);
    expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS.paste);
    assertMarkdownPerformanceBudget(result);
  });

  it.each([10_000, 50_000])(
    "%s-character source/render parse stays within switch budget",
    (size) => {
      const source = createMarkdownPerformanceFixture(size);
      const result = runMarkdownPerformanceProbe(
        "source-render-switch",
        () => {
          expect(markdownToPmDoc(source).childCount).toBeGreaterThan(0);
        },
        { warmup: 1, samples: 3 },
      );

      expect(result.p95Ms).toBeLessThanOrEqual(
        M5_MARKDOWN_PERFORMANCE_BUDGETS["source-render-switch"],
      );
      assertMarkdownPerformanceBudget(result);
    },
  );
});
