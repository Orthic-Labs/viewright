import { beforeEach, describe, expect, it } from "vitest";
import { MarkdownHistory } from "./MarkdownHistory";
import type { MarkdownAppliedCommand } from "./types";

function makeCommand(overrides: Partial<MarkdownAppliedCommand> = {}): MarkdownAppliedCommand {
  return {
    resolved: [
      {
        from: 0,
        to: 0,
        insert: "x",
        insertLineEndings: [],
        retainsLeadingBom: false,
      },
    ],
    inverse: [
      {
        from: 0,
        to: 1,
        insert: "",
        insertLineEndings: [],
        retainsLeadingBom: false,
      },
    ],
    changeMap: { oldLength: 0, newLength: 1, changes: [] },
    origin: "source",
    label: "Typing",
    coalesceKey: "k",
    isolateHistory: false,
    timestampMs: 0,
    ...overrides,
  };
}

describe("MarkdownHistory — coalescing", () => {
  let history: MarkdownHistory;
  beforeEach(() => {
    history = new MarkdownHistory();
  });

  it("merges two Typing commands within the coalesce window", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 500 }));
    expect(history._undoStack).toHaveLength(1);
    expect(history._undoStack[0].commands).toHaveLength(2);
  });

  it("starts a new group when the coalesce window is exceeded", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 1000 }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("does not coalesce across different labels", () => {
    history.push(makeCommand({ timestampMs: 100, label: "Typing" }));
    history.push(makeCommand({ timestampMs: 500, label: "Delete" }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("does not coalesce across different origins", () => {
    history.push(makeCommand({ timestampMs: 100, origin: "source" }));
    history.push(makeCommand({ timestampMs: 500, origin: "hybrid" }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("does not coalesce when isolateHistory is true", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 500, isolateHistory: true }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("does not coalesce across different coalesceKeys", () => {
    history.push(makeCommand({ timestampMs: 100, coalesceKey: "a" }));
    history.push(makeCommand({ timestampMs: 500, coalesceKey: "b" }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("does not coalesce commands containing large edits", () => {
    const largeEdit = {
      from: 0,
      to: 8 * 1024,
      insert: "x".repeat(100),
      insertLineEndings: [],
      retainsLeadingBom: false,
    };
    history.push(
      makeCommand({
        timestampMs: 100,
        resolved: [largeEdit],
        inverse: [largeEdit],
      }),
    );
    history.push(makeCommand({ timestampMs: 500 }));
    expect(history._undoStack).toHaveLength(2);
  });

  it("stores commands separately; does not compose patches", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 500 }));
    const group = history._undoStack[0];
    expect(group.commands).toHaveLength(2);
  });
});

describe("MarkdownHistory — redo and isolation", () => {
  let history: MarkdownHistory;
  beforeEach(() => {
    history = new MarkdownHistory();
  });

  it("clears redo on a new ordinary command", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 200, coalesceKey: "b" }));
    const group = history.takeUndoGroup();
    expect(group).not.toBeNull();
    history.pushUndoneGroup(group!);
    expect(history.canRedo).toBe(true);
    history.push(makeCommand({ timestampMs: 300, coalesceKey: "c" }));
    expect(history.canRedo).toBe(false);
  });

  it("tracks canUndo / canRedo correctly", () => {
    expect(history.canUndo).toBe(false);
    history.push(makeCommand({ timestampMs: 100 }));
    expect(history.canUndo).toBe(true);
  });

  it("takeUndoGroup / takeRedoGroup return null when empty", () => {
    expect(history.takeUndoGroup()).toBeNull();
    expect(history.takeRedoGroup()).toBeNull();
  });

  it("pushUndoneGroup then takeRedoGroup round-trips", () => {
    history.push(makeCommand({ timestampMs: 100 }));
    const undone = history.takeUndoGroup();
    history.pushUndoneGroup(undone!);
    const redone = history.takeRedoGroup();
    expect(redone).toBe(undone);
  });
});

describe("MarkdownHistory — eviction and limits", () => {
  it("evicts oldest groups when exceeding maxGroups", () => {
    const history = new MarkdownHistory({
      maxGroups: 3,
      maxChangedCodeUnits: 1024 * 1024,
      coalesceWindowMs: 750,
    });
    for (let i = 0; i < 5; i++) {
      history.push(makeCommand({ timestampMs: 100 + i * 1000, coalesceKey: `k${i}` }));
    }
    expect(history._undoStack.length).toBeLessThanOrEqual(3);
  });

  it("never splits a group during eviction", () => {
    const history = new MarkdownHistory({
      maxGroups: 1,
      maxChangedCodeUnits: 1024 * 1024,
      coalesceWindowMs: 750,
    });
    history.push(makeCommand({ timestampMs: 100 }));
    history.push(makeCommand({ timestampMs: 500 }));
    // After eviction we should have at most 1 group; it must be whole.
    expect(history._undoStack.length).toBeLessThanOrEqual(1);
    if (history._undoStack[0]) {
      expect(history._undoStack[0].commands.length).toBe(2);
    }
  });

  it("clear wipes both stacks", () => {
    const history = new MarkdownHistory();
    history.push(makeCommand({ timestampMs: 100 }));
    history.clear();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });

  it("global group order is preserved across undo/redo", () => {
    const history = new MarkdownHistory();
    history.push(makeCommand({ timestampMs: 100, coalesceKey: "a" }));
    history.push(makeCommand({ timestampMs: 200, coalesceKey: "b" }));
    const undoneB = history.takeUndoGroup();
    history.pushUndoneGroup(undoneB!);
    const undoneA = history.takeUndoGroup();
    history.pushUndoneGroup(undoneA!);
    // Redo is LIFO: the most recently pushed group comes out first.
    const redoneA = history.takeRedoGroup();
    expect(redoneA?.commands[0].coalesceKey).toBe("a");
    const redoneB = history.takeRedoGroup();
    expect(redoneB?.commands[0].coalesceKey).toBe("b");
  });
});
