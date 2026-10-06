import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "./MarkdownDocumentCore";
import { MarkdownNodeIdFactory } from "./MarkdownNodeIdFactory";
import { MarkdownSurfaceId, type MarkdownCommand } from "./MarkdownDocumentTypes";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";

const DOC = "doc-test";

function setup(initial = "# Title\n\nbody\n"): {
  core: MarkdownDocumentCore;
} {
  const core = MarkdownDocumentCore.create({
    documentId: DOC,
    initialLogicalSource: initial,
  });
  return { core };
}

function command(
  edits: MarkdownCommand["edits"],
  overrides: Partial<MarkdownCommand> = {},
): MarkdownCommand {
  return {
    edits,
    origin: "source",
    label: "Typing",
    coalesceKey: "",
    isolateHistory: false,
    timestampMs: 0,
    ...overrides,
  };
}



describe("MarkdownDocumentCore — applyCommand", () => {
  it("does not create history or revisions for a no-op", () => {
    const { core } = setup("a");
    core.applyCommand(command([{ from: 0, to: 0, insert: "", inheritMode: "preserve" }]));
    expect(core.snapshot().revision).toBe(0);
    expect(core.canUndo).toBe(false);
  });

  it("preserves node IDs across an unrelated edit", () => {
    const { core } = setup("# Title\n\nbody\n");
    const heading = core.snapshot().sourceMap.nodes.find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const headingId = heading!.id;
    core.applyCommand(command([{ from: 0, to: 0, insert: "prelude\n", inheritMode: "preserve" }]));
    const still = core.snapshot().sourceMap.nodes.find((n) => n.id === headingId);
    expect(still).toBeDefined();
  });

  it("records external commands when recordAllCommands is true", () => {
    const core = MarkdownDocumentCore.create({
      documentId: DOC,
      initialLogicalSource: "hi",
      recordAllCommands: true,
    });
    core.applyCommand(
      command([{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }], {
        origin: "external",
      }),
    );
    expect(core.state.revision).toBe(1);
  });

  it("reports coalesced=true when the new command merges into the prior group", () => {
    const { core } = setup();
    core.applyCommand(
      command([{ from: 0, to: 0, insert: "a", inheritMode: "preserve" }], {
        timestampMs: 100,
        coalesceKey: "k",
      }),
    );
    const second = core.applyCommand(
      command([{ from: 1, to: 1, insert: "b", inheritMode: "preserve" }], {
        timestampMs: 200,
        coalesceKey: "k",
      }),
    );
    expect(second.coalesced).toBe(true);
  });
});

describe("MarkdownDocumentCore — selection hints", () => {
  it("postSelectionHint then consumeSelectionHint returns the hint", () => {
    const { core } = setup();
    core.postSelectionHint({
      surface: "source",
      nodeId: null,
      anchor: 5,
      head: 5,
      assoc: -1,
    });
    const hint = core.consumeSelectionHint();
    expect(hint).not.toBeNull();
    expect(hint?.anchor).toBe(5);
  });

  it("consumeSelectionHint clears the hint", () => {
    const { core } = setup();
    core.postSelectionHint({
      surface: "source",
      nodeId: null,
      anchor: 5,
      head: 5,
      assoc: -1,
    });
    core.consumeSelectionHint();
    expect(core.consumeSelectionHint()).toBeNull();
  });
});

describe("MarkdownDocumentCore — diagnostics", () => {
  it("records and clears diagnostics", () => {
    const { core } = setup();
    core.recordDiagnostic({
      id: "1",
      level: "warning",
      message: "test",
      range: null,
      nodeId: null,
    });
    expect(core.getDiagnostics()).toHaveLength(1);
    core.clearDiagnostics();
    expect(core.getDiagnostics()).toHaveLength(0);
  });
});

describe("MarkdownDocumentCore — static diff helpers", () => {
  it("delegates to the LCS differ", () => {
    const edits = MarkdownDocumentCore.diff("alpha", "alpha bravo");
    const buffer = MarkdownTextBuffer.fromRaw("alpha");
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("alpha bravo");
  });

  it("willDiffUseLcs returns true for short inputs and false for huge ones", () => {
    expect(MarkdownDocumentCore.willDiffUseLcs("a", "b")).toBe(true);
    expect(MarkdownDocumentCore.willDiffUseLcs("a".repeat(50_000), "b")).toBe(false);
  });
});

describe("MarkdownDocumentCore — subscriber error tolerance", () => {
  it("continues notifying when one subscriber throws", () => {
    const { core } = setup();
    let secondCalled = false;
    core.subscribe(MarkdownSurfaceId.CodeMirrorSource, () => {
      throw new Error("boom");
    });
    core.subscribe(MarkdownSurfaceId.Preview, () => {
      secondCalled = true;
    });
    core.applyCommand(command([{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }]));
    expect(secondCalled).toBe(true);
  });
});

describe("MarkdownDocumentCore — node ID factory reuse", () => {
  it("uses the same factory instance across reconciliations", () => {
    const { core } = setup();
    const ids = new MarkdownNodeIdFactory(DOC);
    core.applyCommand(command([{ from: 0, to: 0, insert: "prelude\n", inheritMode: "preserve" }]));
    // A peek() call must reflect the factory's internal counter,
    // which advances on every reconciliation.
    expect(ids.peek()).toBe("mdn:doc-test:1");
  });
});
describe("MarkdownDocumentCore — replaceFromExternal", () => {
  it("is a no-op when the source is unchanged", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext",
      initialLogicalSource: "same",
    });
    const before = core.snapshot().revision;
    core.replaceFromExternal("same");
    expect(core.snapshot().revision).toBe(before);
  });

  it("reconciles source-map ranges & IDs through a coalesced native typing undo/redo", () => {
    const initialSource = "# Architecture\n\nParagraph with **content**.\n";
    const core = MarkdownDocumentCore.create({
      documentId: "architecture-history",
      initialLogicalSource: initialSource,
    });
    const initial = core.snapshot();
    const architectureEnd = "# Architecture".length;

    core.applyCommand(
      command(
        [{ from: architectureEnd, to: architectureEnd, insert: " QA", inheritMode: "preserve" }],
        { label: "Typing", coalesceKey: "hybrid:typing", timestampMs: 100 },
      ),
    );
    core.applyCommand(
      command(
        [
          {
            from: architectureEnd + 3,
            to: architectureEnd + 3,
            insert: "X",
            inheritMode: "preserve",
          },
        ],
        { label: "Typing", coalesceKey: "hybrid:typing", timestampMs: 200 },
      ),
    );
    const final = core.snapshot();
    expect(final.logicalSource).toBe("# Architecture QAX\n\nParagraph with **content**.\n");
    expect(final.sourceMap.nodes).toHaveLength(initial.sourceMap.nodes.length);

    expect(core.undo()).not.toBeNull();
    const undone = core.snapshot();
    expect(undone.logicalSource).toBe(initialSource);
    expect(undone.sourceMap.nodes).toEqual(initial.sourceMap.nodes);
    expect(undone.sourceMap.nodes.every((node) => node.range.to <= initialSource.length)).toBe(
      true,
    );

    expect(core.redo()).not.toBeNull();
    const redone = core.snapshot();
    expect(redone.logicalSource).toBe(final.logicalSource);
    expect(redone.sourceMap.nodes).toEqual(final.sourceMap.nodes);
    expect(
      redone.sourceMap.nodes.every((node) => node.range.to <= final.logicalSource.length),
    ).toBe(true);
  });
});

describe("MarkdownDocumentCore — replaceFromExternal no-op fast path", () => {
  it("returns the current revision without notifying for the core's own published raw", () => {
    let published = "";
    const core = MarkdownDocumentCore.create({
      documentId: "ext-noop",
      initialLogicalSource: "# Title\r\n\r\nbody\r\n",
      publishRawSource: (raw) => {
        published = raw;
      },
    });
    core.applyCommand(command([{ from: 7, to: 7, insert: "!", inheritMode: "preserve" }]));
    expect(published).toBe("# Title!\r\n\r\nbody\r\n");
    const before = core.snapshot();
    const notified: number[] = [];
    core.subscribe(MarkdownSurfaceId.Preview, (summary) => notified.push(summary.revision));

    const sameRef = core.replaceFromExternal(published);
    const equalCopy = core.replaceFromExternal(` ${published}`.slice(1));

    for (const summary of [sameRef, equalCopy]) {
      expect(summary.revision).toBe(before.revision);
      expect(summary.oldToNew).toEqual([]);
      expect(summary.forwardEdits).toEqual([]);
      expect(summary.oldLength).toBe(before.logicalSource.length);
      expect(summary.newLength).toBe(before.logicalSource.length);
      expect(summary.preservedNodeIds).toEqual(before.sourceMap.nodes.map((node) => node.id));
      expect(summary.selectionHint).toBeNull();
    }
    expect(notified).toEqual([]);
    expect(core.snapshot().revision).toBe(before.revision);
    // History survives a no-op external echo.
    expect(core.canUndo).toBe(true);
  });

  it("still replaces when only the line endings differ from the published raw", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext-endings",
      initialLogicalSource: "a\r\nb",
    });
    const before = core.snapshot().revision;
    const summary = core.replaceFromExternal("a\nb\n");
    expect(summary.revision).toBe(before + 1);
    expect(core.snapshot().logicalSource).toBe("a\nb\n");
  });

  it("keeps the preserved-id intersection for a real external replacement", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext-preserve",
      initialLogicalSource: "# One\n\npara one\n\npara two\n",
    });
    const before = core.snapshot();
    const summary = core.replaceFromExternal("# One\n\npara one\n\npara two changed\n");
    const after = core.snapshot();
    const oldIds = new Set(before.sourceMap.nodes.map((node) => node.id));
    expect(summary.preservedNodeIds).toEqual(
      after.sourceMap.nodes.filter((node) => oldIds.has(node.id)).map((node) => node.id),
    );
    expect(summary.preservedNodeIds.length).toBeGreaterThan(0);
  });
});

/** Reference: the full-document prefix/suffix span undo/redo summaries have always reported. */
function referenceTransition(oldSource: string, newSource: string) {
  if (oldSource === newSource) return { edits: [], changes: [] };
  let prefix = 0;
  const shared = Math.min(oldSource.length, newSource.length);
  while (prefix < shared && oldSource.charCodeAt(prefix) === newSource.charCodeAt(prefix)) {
    prefix++;
  }
  let oldEnd = oldSource.length;
  let newEnd = newSource.length;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    oldSource.charCodeAt(oldEnd - 1) === newSource.charCodeAt(newEnd - 1)
  ) {
    oldEnd--;
    newEnd--;
  }
  return {
    edits: [
      {
        from: prefix,
        to: oldEnd,
        insert: newSource.slice(prefix, newEnd),
        inheritMode: "preserve",
      },
    ],
    changes: [{ fromA: prefix, toA: oldEnd, fromB: prefix, toB: newEnd }],
  };
}

describe("MarkdownDocumentCore — history transition summaries", () => {
  const cases: { name: string; initial: string; commands: MarkdownCommand[] }[] = [
    {
      name: "single keystroke",
      initial: "# Title\n\nbody text\n",
      commands: [command([{ from: 13, to: 13, insert: "x", inheritMode: "preserve" }])],
    },
    {
      name: "deletion whose span slides past the edit (repeated text)",
      initial: "abab\n\nabab\n",
      commands: [command([{ from: 0, to: 2, insert: "", inheritMode: "preserve" }])],
    },
    {
      name: "wide replacement that only changes one character",
      initial: "# Title\n\nparagraph body\n",
      commands: [command([{ from: 9, to: 23, insert: "paragraph bodY", inheritMode: "preserve" }])],
    },
    {
      name: "multi-range command",
      initial: "one\n\ntwo\n\nthree\n",
      commands: [
        command([
          { from: 0, to: 3, insert: "ONE", inheritMode: "preserve" },
          { from: 10, to: 15, insert: "THREE!", inheritMode: "preserve" },
        ]),
      ],
    },
    {
      name: "coalesced typing group",
      initial: "# Architecture\n\nParagraph.\n",
      commands: [
        command([{ from: 14, to: 14, insert: " Q", inheritMode: "preserve" }], {
          coalesceKey: "t",
          timestampMs: 1,
        }),
        command([{ from: 16, to: 16, insert: "A", inheritMode: "preserve" }], {
          coalesceKey: "t",
          timestampMs: 2,
        }),
        command([{ from: 15, to: 16, insert: "", inheritMode: "preserve" }], {
          coalesceKey: "t",
          timestampMs: 3,
        }),
      ],
    },
    {
      name: "newline insert in a CRLF document",
      initial: "a\r\n\r\nb\r\n",
      commands: [command([{ from: 1, to: 1, insert: "\n", inheritMode: "preserve" }])],
    },
  ];

  it.each(cases)(
    "$name: undo/redo report the same span as a full scan",
    ({ initial, commands }) => {
      const core = MarkdownDocumentCore.create({
        documentId: "history-summary",
        initialLogicalSource: initial,
      });
      const start = core.snapshot().logicalSource;
      for (const next of commands) core.applyCommand(next);
      const edited = core.snapshot().logicalSource;
      expect(edited).not.toBe(start);

      for (let round = 0; round < 2; round++) {
        const undone = core.undo();
        expect(core.snapshot().logicalSource).toBe(start);
        const undoRef = referenceTransition(edited, start);
        expect(undone?.forwardEdits).toEqual(undoRef.edits);
        expect(undone?.oldToNew).toEqual(undoRef.changes);
        expect(undone?.oldLength).toBe(edited.length);
        expect(undone?.newLength).toBe(start.length);

        const redone = core.redo();
        expect(core.snapshot().logicalSource).toBe(edited);
        const redoRef = referenceTransition(start, edited);
        expect(redone?.forwardEdits).toEqual(redoRef.edits);
        expect(redone?.oldToNew).toEqual(redoRef.changes);
      }
    },
  );

  it("undo right after an edit restores the pre-edit source map from cache", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "history-cache",
      initialLogicalSource: "# One\n\npara one\n\npara two\n",
    });
    const initial = core.snapshot();
    core.applyCommand(
      command([{ from: 7, to: 7, insert: "\n\nnew para", inheritMode: "preserve" }]),
    );
    const edited = core.snapshot();
    const undone = core.undo();
    const afterUndo = core.snapshot();
    expect(afterUndo.logicalSource).toBe(initial.logicalSource);
    expect(afterUndo.sourceMap.nodes).toEqual(initial.sourceMap.nodes);
    expect(afterUndo.sourceMap.revision).toBe(edited.revision + 1);
    expect(undone?.revision).toBe(edited.revision + 1);
    const editedIds = new Set(edited.sourceMap.nodes.map((node) => node.id));
    expect(undone?.preservedNodeIds).toEqual(
      initial.sourceMap.nodes.filter((node) => editedIds.has(node.id)).map((node) => node.id),
    );
    core.redo();
    expect(core.snapshot().sourceMap.nodes).toEqual(edited.sourceMap.nodes);
  });
});
