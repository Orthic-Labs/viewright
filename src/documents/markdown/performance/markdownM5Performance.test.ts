import { describe, expect, it } from "vitest";
import { createInitialMarkdownSourceMap } from "../core/buildMarkdownSourceMap";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownNodeIdFactory } from "../core/MarkdownNodeIdFactory";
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

function editCommand(from: number, to: number, insert: string): MarkdownCommand {
  return {
    edits: [{ from, to, insert, inheritMode: "preserve" }],
    origin: "source",
    label: insert.includes("\n") ? "Enter" : "Delete",
    coalesceKey: "m5-newline",
    isolateHistory: true,
    timestampMs: 0,
  };
}

function occurrences(source: string, needle: string): number[] {
  const found: number[] = [];
  for (let at = source.indexOf(needle); at >= 0; at = source.indexOf(needle, at + 1)) {
    found.push(at);
  }
  return found;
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

  // Newline edits used to fall off the local reconcile path into a full
  // re-parse (2–4 s at 250k). Every sample edits a different paragraph so
  // no sample is served from the core's source-map cache.
  const NEWLINE_EDITS: Array<[string, (source: string, at: number) => [number, number, string]]> = [
    ["Enter (paragraph split)", (_source, at) => [at + 20, at + 20, "\n\n"]],
    ["soft line break", (_source, at) => [at + 20, at + 20, "\n"]],
    [
      "Backspace joining a paragraph into its heading",
      (source, at) => {
        const heading = source.lastIndexOf("\n\n", at - 1);
        return [heading, at, ""];
      },
    ],
  ];

  describe.each(MARKDOWN_PERFORMANCE_SIZES)("%s-character newline edits", (size) => {
    it.each(NEWLINE_EDITS)("%s stays within the newline-edit budget", (_name, makeEdit) => {
      const source = createMarkdownPerformanceFixture(size);
      const core = MarkdownDocumentCore.create({
        documentId: `m5-newline-${size}`,
        initialLogicalSource: source,
      });
      const paragraphs = occurrences(source, "This paragraph repeats");
      expect(paragraphs.length).toBeGreaterThanOrEqual(7);
      let sample = 0;
      const result = runMarkdownPerformanceProbe(
        "newline-edit",
        () => {
          const [from, to, insert] = makeEdit(source, paragraphs[sample++]);
          core.applyCommand(editCommand(from, to, insert));
        },
        { warmup: 1, samples: 5, afterSample: () => expect(core.undo()).not.toBeNull() },
      );

      expect(core.snapshot().logicalSource).toBe(source);
      expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS["newline-edit"]);
      assertMarkdownPerformanceBudget(result);
    });
  });

  it.each(MARKDOWN_PERFORMANCE_SIZES)(
    "%s-character multi-paragraph paste stays within the paste budget",
    (size) => {
      const source = createMarkdownPerformanceFixture(size);
      const core = MarkdownDocumentCore.create({
        documentId: `m5-newline-paste-${size}`,
        initialLogicalSource: source,
      });
      const paragraphs = occurrences(source, "This paragraph repeats");
      const words = Array.from({ length: 500 }, (_, index) => `word${index}`);
      // 500 words in paragraphs of 50, pasted mid-paragraph.
      const paste = Array.from({ length: 10 }, (_, index) =>
        words.slice(index * 50, index * 50 + 50).join(" "),
      ).join("\n\n");
      let sample = 0;
      const result = runMarkdownPerformanceProbe(
        "paste",
        () => {
          const at = paragraphs[sample++] + 20;
          core.applyCommand(editCommand(at, at, `\n\n${paste}\n\n`));
        },
        { warmup: 1, samples: 5, afterSample: () => expect(core.undo()).not.toBeNull() },
      );

      expect(core.snapshot().logicalSource).toBe(source);
      expect(result.p95Ms).toBeLessThanOrEqual(M5_MARKDOWN_PERFORMANCE_BUDGETS.paste);
      assertMarkdownPerformanceBudget(result);
    },
  );

  it("keeps the Enter source map identical to a full rebuild", () => {
    const source = createMarkdownPerformanceFixture(10_000);
    const core = MarkdownDocumentCore.create({
      documentId: "m5-newline-oracle",
      initialLogicalSource: source,
    });
    const before = core.snapshot().sourceMap;
    const at = occurrences(source, "This paragraph repeats")[3] + 20;
    core.applyCommand(editCommand(at, at, "\n\n"));
    const after = core.snapshot().sourceMap;
    const rebuilt = createInitialMarkdownSourceMap(
      after.logicalSource,
      after.revision,
      new MarkdownNodeIdFactory("oracle"),
    );
    const shape = (map: typeof after) =>
      map.nodes.map(({ id: _id, parentId, ...rest }) => ({
        ...rest,
        hasParent: parentId !== null,
      }));
    expect(shape(after)).toEqual(shape(rebuilt));
    // Every block other than the split paragraph keeps its identity.
    const kept = new Set(after.nodes.map((node) => node.id));
    const lost = before.nodes.filter((node) => !kept.has(node.id));
    expect(lost.every((node) => node.range.from >= at - 20 && node.range.to <= at + 400)).toBe(
      true,
    );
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
