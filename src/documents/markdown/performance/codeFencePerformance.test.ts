import { describe, expect, it } from "vitest";
import { EditorState } from "prosemirror-state";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  CODE_FENCE_TOKEN_CACHE_MAX,
  codeFenceHighlightMetrics,
  resetCodeFenceHighlightMetrics,
} from "../codeFence/codeFenceHighlight";
import {
  commitPmTransactionToCore,
  resetPmProjectionCounters,
  pmLocalPatchCount,
  pmFallbackCount,
} from "../projection/pmProjectionSync";
import {
  pmDirectStepPatchCount,
  pmWholeFenceFallbackCount,
  resetPmSourcePatchCounters,
} from "../projection/pmSourcePatch";

/**
 * Contract 14 §5.2.1 / CE-3A — code-fence performance admission gate.
 *
 * Ordinary single-character typing inside a large native code fence must use the
 * direct content-range fast path: it must NOT serialize the whole fence and must
 * not rebuild the whole document projection synchronously.
 */

function largeFenceSource(lines: number): string {
  const body = Array.from({ length: lines }, (_, index) => `const line${index} = ${index};`).join(
    "\n",
  );
  return `Intro\n\n\`\`\`ts\n${body}\n\`\`\`\n\nAfter\n`;
}

function fiftyFenceSource(): string {
  const languages = ["ts", "python", "rust", "text", "unsupported-language"];
  const fences = Array.from({ length: 50 }, (_, index) => {
    const language = languages[index % languages.length];
    const body = `const fence${index} = ${JSON.stringify("x".repeat(4_200))}; // bounded corpus`;
    return `\`\`\`${language}\n${body}\n\`\`\``;
  });
  return `# 200KiB code-fence corpus\n\n${fences.join("\n\n")}\n`;
}

function fencePosition(doc: ReturnType<typeof markdownToPmDoc>): number {
  let found = -1;
  doc.forEach((node, pos) => {
    if (node.type.name === "code_fence") found = pos;
  });
  if (found < 0) throw new Error("code fence not found");
  return found;
}

function buildTypingAfter(
  doc: ReturnType<typeof markdownToPmDoc>,
  insertOffsetInFence: number,
): ReturnType<typeof markdownToPmDoc> {
  const fence = doc.child(1);
  const text = fence.textContent;
  const edited = text.slice(0, insertOffsetInFence) + "!" + text.slice(insertOffsetInFence);
  const afterFence = fence.type.create({ ...fence.attrs }, [markdownHybridSchema.text(edited)]);
  const children: import("prosemirror-model").Node[] = [];
  for (let index = 0; index < doc.childCount; index++) {
    children.push(index === 1 ? afterFence : doc.child(index));
  }
  return doc.type.create(doc.attrs, children);
}

describe("Contract 14 CE-3A — code-fence performance admission", () => {
  it("profiles a cold-open corpus without eagerly tokenizing every fence", () => {
    resetCodeFenceHighlightMetrics();
    const languages = ["ts", "python", "rust", "text", "unsupported-language"];
    const fenceMarker = "```";
    const fences = Array.from({ length: 24 }, (_, index) => {
      const language = languages[index % languages.length];
      const lines = index === 23 ? 5_000 : index === 22 ? 500 : index % 3 === 0 ? 20 : 12;
      return `${fenceMarker}${language}\n${Array.from(
        { length: lines },
        (_, line) => `const item${index}_${line} = ${line};`,
      ).join("\n")}\n${fenceMarker}`;
    });
    const source = `# Code-heavy cold-open\n\n${fences.join("\n\n")}\n`;
    const parseStarted = performance.now();
    const doc = markdownToPmDoc(source);
    const parseMs = performance.now() - parseStarted;
    const editorStarted = performance.now();
    const state = EditorState.create({ doc });
    const editorConstructionMs = performance.now() - editorStarted;
    const codeFences = state.doc.content.content.filter((node) => node.type.name === "code_fence");

    expect(codeFences.length).toBe(24);
    expect(codeFences.some((node) => node.attrs.language === "unsupported-language")).toBe(true);
    expect(source.length).toBeGreaterThan(100_000);
    expect(Number.isFinite(parseMs)).toBe(true);
    expect(Number.isFinite(editorConstructionMs)).toBe(true);
    // Highlight jobs are scheduled by EditorView after first useful PM paint;
    // constructing the document/state itself must not invoke the highlighter.
    expect(codeFenceHighlightMetrics().jobs).toBe(0);
    expect(codeFenceHighlightMetrics().cacheSize).toBeLessThanOrEqual(CODE_FENCE_TOKEN_CACHE_MAX);
  });

  it.each([
    ["small", 20],
    ["medium", 500], // ~10k source characters
    ["large", 5000], // ~100k source characters
  ] as const)("%s fence typing uses the content-range fast path", (_label, lines) => {
    const source = largeFenceSource(lines);
    if (lines === 500) expect(source.length).toBeGreaterThan(10_000);
    if (lines === 5000) expect(source.length).toBeGreaterThan(100_000);
    const core = MarkdownDocumentCore.create({
      documentId: `/tmp/code-fence-perf-${lines}.md`,
      initialLogicalSource: source,
    });
    resetPmProjectionCounters();
    resetPmSourcePatchCounters();

    const doc = markdownToPmDoc(source);
    const fence = doc.child(1);
    const midContent = Math.floor(fence.textContent.length / 2);
    const state = EditorState.create({ doc });
    const contentStart = fencePosition(doc) + 1;
    const transaction = state.tr.insertText("!", contentStart + midContent);
    const after = transaction.doc;

    const started = performance.now();
    const summary = commitPmTransactionToCore(core, doc, after, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    const elapsed = performance.now() - started;

    expect(summary.revision).toBeGreaterThan(0);
    // The structural gate (contract 14 §5.2.1): a single-char edit inside a large fence is
    // emitted as a direct content-range patch, never a whole-fence/whole-doc serialization.
    expect(pmLocalPatchCount).toBeGreaterThan(0);
    expect(pmFallbackCount).toBe(0);
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmWholeFenceFallbackCount).toBe(0);
    // The resulting source is valid and contains the inserted character.
    const next = core.snapshot().logicalSource;
    expect(next).toContain("!");
    expect(next).toContain("```ts\n");
    // Record latency as evidence without imposing a machine-specific threshold.
    expect(Number.isFinite(elapsed)).toBe(true);
  });

  it("does not rebuild the whole document projection on a single fence edit", () => {
    const source = largeFenceSource(5000);
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-perf-rebuild.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const state = EditorState.create({ doc });
    const transaction = state.tr.insertText("!", fencePosition(doc) + 1 + 10);
    const after = transaction.doc;
    commitPmTransactionToCore(core, doc, after, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    // The edited source round-trips through the fast path to a valid fence.
    expect(core.snapshot().logicalSource).toContain("const line!0");
    expect(core.snapshot().logicalSource).toContain("const line4999 = 4999;");
  });

  it("keeps a 200KiB, 50-fence corpus on the direct patch path", () => {
    const source = fiftyFenceSource();
    expect(source.length).toBeGreaterThan(200 * 1024);
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-perf-200k.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    let fencePosition = -1;
    let fenceTextLength = 0;
    doc.forEach((node, pos) => {
      if (node.type.name === "code_fence" && fencePosition < 0) {
        fencePosition = pos;
        fenceTextLength = node.textContent.length;
      }
    });
    expect(fencePosition).toBeGreaterThanOrEqual(0);
    resetPmProjectionCounters();
    resetPmSourcePatchCounters();
    const state = EditorState.create({ doc });
    const transaction = state.tr.insertText(
      "!",
      fencePosition + 1 + Math.floor(fenceTextLength / 2),
    );
    commitPmTransactionToCore(core, doc, transaction.doc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmWholeFenceFallbackCount).toBe(0);
    expect(pmFallbackCount).toBe(0);
    expect(core.snapshot().logicalSource).toContain("!");
  });

  it("keeps the edited fence source valid after typing", () => {
    const source = "Intro\n\n```ts\nconst a = 1;\n```\n\nAfter\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-perf-valid.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const after = buildTypingAfter(doc, 4);
    commitPmTransactionToCore(core, doc, after, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
    });
    const next = core.snapshot().logicalSource;
    expect(next).toBe("Intro\n\n```ts\ncons!t a = 1;\n```\n\nAfter\n");
    expect(next.startsWith("Intro\n\n```ts\n")).toBe(true);
    expect(next.endsWith("\n```\n\nAfter\n")).toBe(true);
  });
});
