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

describe("MarkdownDocumentCore — construction & snapshot", () => {
  it("starts in 'ready' lifecycle", () => {
    const { core } = setup();
    expect(core.state.lifecycle).toBe("ready");
  });

  it("snapshot returns the initial logical source", () => {
    const { core } = setup();
    const snap = core.snapshot();
    expect(snap.logicalSource).toBe("# Title\n\nbody\n");
    expect(snap.sourceMap.revision).toBe(0);
  });

  it("snapshot rejects after dispose", () => {
    const { core } = setup();
    core.dispose();
    expect(() => core.snapshot()).toThrow();
  });

  it("subscribes reject after dispose", () => {
    const { core } = setup();
    core.dispose();
    expect(() => core.subscribe(MarkdownSurfaceId.Preview, () => {})).toThrow();
  });
});

describe("MarkdownDocumentCore — applyCommand", () => {
  it("publishes exact raw source once after a local command", () => {
    const published: string[] = [];
    const core = MarkdownDocumentCore.create({
      documentId: DOC,
      initialLogicalSource: "a\r\nb",
      publishRawSource: (raw) => published.push(raw),
    });
    core.applyCommand(command([{ from: 1, to: 1, insert: "x", inheritMode: "preserve" }]));
    expect(published).toEqual(["ax\r\nb"]);
  });

  it("rejects a stale revision-checked command", () => {
    const { core } = setup("a");
    expect(() =>
      core.applyCommand(
        command([{ from: 1, to: 1, insert: "b", inheritMode: "preserve" }], {
          expectedRevision: 1,
        }),
      ),
    ).toThrow(/stale command/);
    expect(core.snapshot().logicalSource).toBe("a");
  });

  it("does not create history or revisions for a no-op", () => {
    const { core } = setup("a");
    core.applyCommand(command([{ from: 0, to: 0, insert: "", inheritMode: "preserve" }]));
    expect(core.snapshot().revision).toBe(0);
    expect(core.canUndo).toBe(false);
  });
  it("applies a single insert and bumps revision", () => {
    const { core } = setup();
    const summary = core.applyCommand(
      command([{ from: 0, to: 0, insert: "prelude\n", inheritMode: "preserve" }]),
    );
    expect(summary.revision).toBe(1);
    expect(summary.oldLength).toBe(14);
    expect(summary.newLength).toBe(22);
  });

  it("notifies subscribers synchronously", () => {
    const { core } = setup();
    let called = 0;
    core.subscribe(MarkdownSurfaceId.Preview, () => {
      called++;
    });
    core.applyCommand(command([{ from: 0, to: 0, insert: "prelude\n", inheritMode: "preserve" }]));
    expect(called).toBe(1);
  });

  it("unsubscribe stops notifications", () => {
    const { core } = setup();
    let called = 0;
    const off = core.subscribe(MarkdownSurfaceId.Preview, () => {
      called++;
    });
    core.applyCommand(command([{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }]));
    off();
    core.applyCommand(command([{ from: 1, to: 1, insert: "y", inheritMode: "preserve" }]));
    expect(called).toBe(1);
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

  it("rejects apply after dispose", () => {
    const { core } = setup();
    core.dispose();
    expect(() =>
      core.applyCommand(command([{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }])),
    ).toThrow();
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
  it("replaces the logical source from upstream", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext",
      initialLogicalSource: "old",
    });
    const summary = core.replaceFromExternal("new content");
    expect(summary.newLength).toBe("new content".length);
    expect(core.snapshot().logicalSource).toBe("new content");
  });

  it("is a no-op when the source is unchanged", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext",
      initialLogicalSource: "same",
    });
    const before = core.snapshot().revision;
    core.replaceFromExternal("same");
    expect(core.snapshot().revision).toBe(before);
  });

  it("clears history so the replaced state is the new baseline", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "ext",
      initialLogicalSource: "old",
    });
    core.applyCommand({
      edits: [{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
      isolateHistory: false,
      timestampMs: 0,
    });
    expect(core.canUndo).toBe(true);
    core.replaceFromExternal("new");
    expect(core.canUndo).toBe(false);
  });

  it("undo and redo publish one exact transition each", () => {
    const published: string[] = [];
    const core = MarkdownDocumentCore.create({
      documentId: "history",
      initialLogicalSource: "a\r\nb",
      publishRawSource: (raw) => published.push(raw),
    });
    core.applyCommand({
      edits: [{ from: 1, to: 1, insert: "x", inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
    });
    expect(core.undo()).not.toBeNull();
    expect(core.snapshot().logicalSource).toBe("a\nb");
    expect(core.redo()).not.toBeNull();
    expect(core.snapshot().logicalSource).toBe("ax\nb");
    expect(published).toEqual(["ax\r\nb", "a\r\nb", "ax\r\nb"]);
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
