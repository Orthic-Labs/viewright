import { expect, it } from "vitest";
import { MarkdownDocumentCore, type MarkdownCommand } from "./MarkdownDocumentCore";
import { MarkdownSurfaceId } from "./MarkdownDocumentTypes";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";

function edit(core: MarkdownDocumentCore, edits: MarkdownCommand["edits"]) {
  return core.applyCommand({ edits, origin: "source", label: "Edit", isolateHistory: true });
}

it("preserves whole-document bytes, maps, shared history & disposal through mixed-ending edit sessions", () => {
  const documents = [
    "",
    "﻿# Title\r\n\r\ncafé 😀\r\n",
    "# Title\n\nbody\n",
    "alpha\rbravo\rcharlie",
    "alpha\nbravo\r\ncharlie\rdelta",
    "# Repeated\n\n# Repeated\n\n* one\n* two\n\n| A | B |\n| - | - |\n| C | D |\n",
    "a\n\n\n",
  ];
  for (const [index, raw] of documents.entries()) {
    const published: string[] = [];
    const core = MarkdownDocumentCore.create({
      documentId: `corpus-${index}`,
      initialLogicalSource: raw,
      publishRawSource: (value) => published.push(value),
    });
    const initial = core.snapshot();
    expect(core.state.lifecycle).toBe("ready");
    expect(MarkdownTextBuffer.fromRaw(raw).logicalSource).toBe(initial.logicalSource);
    let notifications = 0;
    const stop = core.subscribe(MarkdownSurfaceId.Preview, () => notifications++);
    const steps = [
      { from: 0, to: 0, insert: "prefix café\n\n", inheritMode: "preserve" as const },
      { from: 1, to: 4, insert: "XYZ", inheritMode: "preserve" as const },
      { from: 0, to: 3, insert: "", inheritMode: "preserve" as const },
    ];
    const states = [raw];
    for (const step of steps) {
      const before = core.snapshot();
      const result = edit(core, [step]);
      const expected = MarkdownTextBuffer.fromRaw(states.at(-1)!).apply([step]).buffer.toRaw();
      expect(published.at(-1)).toBe(expected);
      expect(result.revision).toBe(before.revision + 1);
      const after = core.snapshot();
      expect(new Set(after.sourceMap.nodes.map((n) => n.id)).size).toBe(
        after.sourceMap.nodes.length,
      );
      for (const node of after.sourceMap.nodes) {
        expect(node.range.from).toBeGreaterThanOrEqual(0);
        expect(node.range.to).toBeLessThanOrEqual(after.logicalSource.length);
        expect(node.range.to).toBeGreaterThanOrEqual(node.range.from);
      }
      states.push(expected);
    }
    expect(notifications).toBe(steps.length);
    for (let at = states.length - 2; at >= 0; at--) {
      expect(core.undo()).not.toBeNull();
      expect(published.at(-1)).toBe(states[at]);
    }
    expect(core.undo()).toBeNull();
    for (const expected of states.slice(1)) {
      expect(core.redo()).not.toBeNull();
      expect(published.at(-1)).toBe(expected);
    }
    expect(core.redo()).toBeNull();
    stop();
    edit(core, [{ from: 0, to: 0, insert: "final ", inheritMode: "preserve" }]);
    expect(notifications).toBe(steps.length * 3);
    core.replaceFromExternal(raw);
    expect(core.snapshot().logicalSource).toBe(initial.logicalSource);
    expect(core.canUndo).toBe(false);
    expect(core.canRedo).toBe(false);
    core.dispose();
    expect(() => core.snapshot()).toThrow(/lifecycle/);
    expect(() => core.subscribe(MarkdownSurfaceId.Preview, () => {})).toThrow(/lifecycle/);
    expect(() => edit(core, [])).toThrow(/lifecycle/);
  }
});

it("rejects invalid commands without source, history or subscriber side effects", () => {
  const original = "a😀b\n\n# Heading\n";
  const published: string[] = [];
  const core = MarkdownDocumentCore.create({
    documentId: "invalid-corpus",
    initialLogicalSource: original,
    publishRawSource: (value) => published.push(value),
  });
  let notifications = 0;
  core.subscribe(MarkdownSurfaceId.Preview, () => notifications++);
  const invalid = [
    [{ from: -1, to: 0, insert: "bad", inheritMode: "preserve" as const }],
    [{ from: 0, to: 999, insert: "bad", inheritMode: "preserve" as const }],
    [{ from: 3, to: 1, insert: "bad", inheritMode: "preserve" as const }],
    [{ from: 2, to: 2, insert: "bad", inheritMode: "preserve" as const }],
    [
      { from: 0, to: 4, insert: "bad", inheritMode: "preserve" as const },
      { from: 3, to: 5, insert: "bad", inheritMode: "preserve" as const },
    ],
  ];
  const before = core.snapshot();
  for (const edits of invalid) {
    expect(() => edit(core, edits)).toThrow();
    expect(core.snapshot()).toEqual(before);
    expect(core.canUndo).toBe(false);
    expect(published).toEqual([]);
    expect(notifications).toBe(0);
  }
  expect(() =>
    core.applyCommand({ edits: [], origin: "source", label: "Edit", expectedRevision: 999 }),
  ).toThrow(/stale/);
  const result = edit(core, [
    { from: 1, to: 1, insert: "A", inheritMode: "preserve" },
    { from: 1, to: 1, insert: "B", inheritMode: "preserve" },
  ]);
  expect(result.revision).toBe(1);
  expect(published.at(-1)).toBe("aAB😀b\n\n# Heading\n");
  core.undo();
  expect(published.at(-1)).toBe(original);
  core.dispose();
});
