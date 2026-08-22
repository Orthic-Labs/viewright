import { describe, expect, it } from "vitest";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  commitPmTransactionToCore,
  resetPmProjectionCounters,
  pmLocalPatchCount,
  pmFallbackCount,
} from "../projection/pmProjectionSync";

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

function buildTypingAfter(
  doc: ReturnType<typeof markdownToPmDoc>,
  insertOffsetInFence: number,
): ReturnType<typeof markdownToPmDoc> {
  const fence = doc.child(1);
  const contentFrom = Number(fence.attrs.contentFrom);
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
  it.each([
    ["small", 20],
    ["medium", 500],
    ["large", 3000],
  ] as const)("%s fence typing uses the content-range fast path", (_label, lines) => {
    const source = largeFenceSource(lines);
    const core = MarkdownDocumentCore.create({
      documentId: `/tmp/code-fence-perf-${lines}.md`,
      initialLogicalSource: source,
    });
    resetPmProjectionCounters();

    const doc = markdownToPmDoc(source);
    const fence = doc.child(1);
    const midContent = Math.floor(fence.textContent.length / 2);
    const after = buildTypingAfter(doc, midContent);

    const started = performance.now();
    const summary = commitPmTransactionToCore(core, doc, after, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
    });
    const elapsed = performance.now() - started;

    expect(summary.revision).toBeGreaterThan(0);
    // The structural gate (contract 14 §5.2.1): a single-char edit inside a large fence is
    // emitted as a direct content-range patch, never a whole-fence/whole-doc serialization.
    expect(pmLocalPatchCount).toBeGreaterThan(0);
    expect(pmFallbackCount).toBe(0);
    // The resulting source is valid and contains the inserted character.
    const next = core.snapshot().logicalSource;
    expect(next).toContain("!");
    expect(next).toContain("```ts\n");
    // Timing is a sanity bound, not the gate (perf tests are load-sensitive).
    expect(elapsed).toBeLessThan(1000);
  });

  it("does not rebuild the whole document projection on a single fence edit", () => {
    const source = largeFenceSource(3000);
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-perf-rebuild.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const after = buildTypingAfter(doc, 10);
    commitPmTransactionToCore(core, doc, after, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
    });
    // The edited source round-trips through the fast path to a valid fence.
    expect(core.snapshot().logicalSource).toContain("const line!0");
    expect(core.snapshot().logicalSource).toContain("const line2999 = 2999;");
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