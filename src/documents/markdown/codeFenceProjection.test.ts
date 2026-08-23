import { describe, expect, it } from "vitest";
import { EditorState } from "prosemirror-state";
import { markdownToPmDoc, pmDocToMarkdown, pmCodeFenceToMarkdown } from "./markdownHybridMarkdown";
import { markdownHybridSchema } from "./markdownHybridSchema";
import { computePmSourcePatch } from "./projection/pmSourcePatch";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import { commitPmTransactionToCore } from "./projection/pmProjectionSync";
import {
  pmDirectStepPatchCount,
  pmWholeFenceFallbackCount,
  resetPmSourcePatchCounters,
} from "./projection/pmSourcePatch";

describe("Contract 14 CE-3 — native code_fence projection & serialization", () => {
  it("projects an ordinary fenced block to a native code_fence node", () => {
    const source = "Intro\n\n```ts {meta}\nconst x = 1;\n\nconst y = 2;\n```\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(1);
    expect(fence.type.name).toBe("code_fence");
    expect(fence.attrs.language).toBe("ts");
    expect(fence.attrs.meta).toBe("{meta}");
    expect(fence.textContent).toBe("const x = 1;\n\nconst y = 2;");
  });

  it("round-trips an untouched fenced block byte-for-byte", () => {
    const source = "~~~js\nconsole.log(1)\n~~~\n\nfoo bar\n";
    const doc = markdownToPmDoc(source);
    expect(pmDocToMarkdown(doc)).toBe(source);
  });

  it("keeps mermaid on the protected/raw path (not native)", () => {
    const source = "```mermaid\ngraph TD; A --> B;\n```\n";
    const doc = markdownToPmDoc(source);
    const block = doc.child(0);
    expect(block.type.name).toBe("raw_block");
    expect(block.attrs.mdastType).toBe("code");
  });

  it("keeps tilde Mermaid on the protected/raw path (not native)", () => {
    const source = "~~~mermaid\ngraph TD; A --> B;\n~~~\n";
    const doc = markdownToPmDoc(source);
    expect(doc.child(0).type.name).toBe("raw_block");
    expect(pmDocToMarkdown(doc)).toBe(source);
  });

  it("keeps unterminated fenced code lossless on the protected/raw path", () => {
    const source = "~~~ts\nconst x = 1;\n";
    const doc = markdownToPmDoc(source);
    expect(doc.child(0).type.name).toBe("raw_block");
    expect(pmDocToMarkdown(doc)).toBe(source);
  });

  it("falls back to raw_block for indented code (no fence)", () => {
    const source = "    indented code\n    line two\n";
    const doc = markdownToPmDoc(source);
    const block = doc.child(0);
    expect(block.type.name).toBe("raw_block");
  });

  it("preserves a tilde fence and its content when the block is regenerated", () => {
    const source = "~~~js\nconsole.log(1)\n~~~\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(0);
    expect(fence.type.name).toBe("code_fence");
    expect(pmCodeFenceToMarkdown(fence)).toBe("~~~js\nconsole.log(1)\n~~~");
  });

  it("keeps an irregular info-line byte-exact while the fence is untouched", () => {
    // Double space between lang and meta, trailing spaces before the newline —
    // normalized regeneration would not reproduce these; raw preservation must.
    const source = "Intro\n\n```ts  {meta}  \nconst x = 1;\n```\n";
    const doc = markdownToPmDoc(source);
    expect(doc.child(1).type.name).toBe("code_fence");
    expect(pmDocToMarkdown(doc)).toBe(source);
  });

  it("keeps an indented fenced block byte-exact until its first character changes", () => {
    const source = "  ```ts\n  first\n  ```\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(0);
    expect(fence.type.name).toBe("code_fence");
    expect(pmDocToMarkdown(doc)).toBe(source);
    const edited = fence.type.create(fence.attrs, [markdownHybridSchema.text("Xfirst")]);
    expect(pmDocToMarkdown(doc.type.create(doc.attrs, [edited]))).toBe(
      "  ```ts\n  Xfirst\n  ```\n",
    );
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/indented-fence.md",
      initialLogicalSource: source,
    });
    const state = EditorState.create({ doc });
    const transaction = state.tr.insertText("X", 1);
    resetPmSourcePatchCounters();
    commitPmTransactionToCore(core, doc, transaction.doc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmWholeFenceFallbackCount).toBe(0);
    expect(core.snapshot().logicalSource).toBe("  ```ts\n  Xfirst\n  ```\n");
  });

  it("maps later-line and multiline indented content through direct patches", () => {
    const source = "  ```ts\n  first\n  second\n  ```\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/indented-fence-multiline.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const state = EditorState.create({ doc });
    const transaction = state.tr.insertText("A\nB", 1 + "first".length);
    resetPmSourcePatchCounters();
    commitPmTransactionToCore(core, doc, transaction.doc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmWholeFenceFallbackCount).toBe(0);
    expect(core.snapshot().logicalSource).toBe("  ```ts\n  firstA\n  B\n  second\n  ```\n");
  });

  it("regenerates when attrs no longer match the stored raw (stale language)", () => {
    const source = "```ts\nconst x = 1;\n```\n";
    const doc = markdownToPmDoc(source);
    const staleLanguage = doc
      .child(0)
      .type.create({ ...doc.child(0).attrs, language: "rust" }, doc.child(0).content);
    // The fast path normally consumes language changes; if it ever falls through,
    // serialization must NOT emit the outdated raw source.
    expect(pmCodeFenceToMarkdown(staleLanguage)).toContain("```rust\n");
  });
});

describe("Contract 14 CE-3 — code_fence source patching fast path", () => {
  it("emits a narrow content-range edit for a single-character code edit", () => {
    const source = "Intro\n\n```ts\nconst x = 1;\nconst y = 2;\n```\nAfter\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(1);
    const contentFrom = Number(fence.attrs.contentFrom);
    const contentTo = Number(fence.attrs.contentTo);

    const editedContent = "const x = 1;\nconst y = 2;!";
    const after = fence.type.create(
      {
        ...fence.attrs,
      },
      editedContent ? [markdownHybridSchema.text(editedContent)] : null,
    );
    const patch = computePmSourcePatch(after, "Intro\n\n", () => pmCodeFenceToMarkdown(after));
    expect(patch).not.toBeNull();
    const beforeContent = "const x = 1;\nconst y = 2;";
    // contentFrom/contentTo are RELATIVE to the block's sourceFrom; computePmSourcePatch
    // adds the block's absolute sourceFrom itself.
    expect(patch!.from).toBe(Number(fence.attrs.sourceFrom) + contentFrom + beforeContent.length);
    expect(patch!.to).toBe(Number(fence.attrs.sourceFrom) + contentTo);
    expect(patch!.insert).toBe("!");
  });

  it("patches the info string for a language-only change", () => {
    const source = "```ts {meta}\nconst x = 1;\n```\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(0);
    const after = fence.type.create(
      {
        ...fence.attrs,
        language: "rust",
      },
      fence.content,
    );
    const patch = computePmSourcePatch(after, "", () => pmCodeFenceToMarkdown(after));
    expect(patch).not.toBeNull();
    // Info range is relative to block sourceFrom; the block starts at offset 0 here.
    expect(patch!.from).toBe(Number(fence.attrs.sourceFrom) + 3);
    expect(patch!.to).toBe(Number(fence.attrs.sourceFrom) + 12);
    expect(patch!.insert).toBe("rust {meta}");
  });

  it("falls back to a widened whole-fence regeneration when content could close the fence", () => {
    const source = "```ts\nconst x = 1;\n```\n";
    const doc = markdownToPmDoc(source);
    const fence = doc.child(0);
    const dangerousContent = "const x = 1;\n```";
    const after = fence.type.create(
      {
        ...fence.attrs,
      },
      [markdownHybridSchema.text(dangerousContent)],
    );
    const patch = computePmSourcePatch(after, "", () => pmCodeFenceToMarkdown(after));
    // The fast path declines (content would close the fence); the caller's bounded
    // whole-fence regeneration path serializes a widened fence.
    expect(patch).not.toBeNull();
    expect(patch!.insert).toContain("````ts");
  });

  it("applies a code-fence content edit through the core without disturbing siblings", () => {
    const source = "Intro\n\n```ts\nconst x = 1;\n```\n\nAfter\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-e2e.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const fence = doc.child(1);
    const editedContent = "const x = 1;\nconst y = 2;";
    const afterFence = fence.type.create(
      {
        ...fence.attrs,
      },
      [markdownHybridSchema.text(editedContent)],
    );
    const afterChildren: import("prosemirror-model").Node[] = [];
    for (let index = 0; index < doc.childCount; index++) {
      afterChildren.push(index === 1 ? afterFence : doc.child(index));
    }
    const afterDoc = doc.type.create(doc.attrs, afterChildren);
    const summary = commitPmTransactionToCore(core, doc, afterDoc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
    });
    expect(summary.revision).toBeGreaterThan(0);
    const next = core.snapshot().logicalSource;
    expect(next).toContain("const x = 1;\nconst y = 2;");
    expect(next).toContain("```ts\n");
    // Siblings remain byte-exact.
    expect(next.startsWith("Intro\n\n```ts\n")).toBe(true);
    expect(next.endsWith("\n```\n\nAfter\n")).toBe(true);
  });

  it("falls back to bounded fence regeneration when a transaction closes its fence", () => {
    const source = "```ts\nconst value = 1;\n```\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-safety-transaction.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const state = EditorState.create({ doc });
    const fence = doc.child(0);
    const contentStart = 1;
    const transaction = state.tr.insertText("\n```", contentStart + fence.textContent.length);
    resetPmSourcePatchCounters();
    commitPmTransactionToCore(core, doc, transaction.doc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    expect(pmDirectStepPatchCount).toBe(0);
    expect(pmWholeFenceFallbackCount).toBe(1);
    expect(core.snapshot().logicalSource).toContain("````ts");
  });

  it("keeps multiple composition ReplaceSteps on the direct patch path", () => {
    const source = "```ts\nabc\n```\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-composition-steps.md",
      initialLogicalSource: source,
    });
    const doc = markdownToPmDoc(source);
    const state = EditorState.create({ doc });
    const transaction = state.tr.insertText("A", 2).insertText("B", 3);
    resetPmSourcePatchCounters();
    commitPmTransactionToCore(core, doc, transaction.doc, {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:ime",
      expectedRevision: core.snapshot().revision,
      transaction,
    });
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmWholeFenceFallbackCount).toBe(0);
    expect(core.snapshot().logicalSource).toContain("aABbc");
  });
});
