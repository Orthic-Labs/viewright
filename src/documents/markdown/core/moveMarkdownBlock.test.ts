import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "./MarkdownDocumentCore";
import {
  canMoveMarkdownBlock,
  computeMoveMarkdownBlock,
  topLevelMarkdownBlockCount,
  topLevelMarkdownBlockIndexAt,
} from "./moveMarkdownBlock";

function coreFor(source: string) {
  return MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: source });
}

describe("moveMarkdownBlock", () => {
  it("locates the top-level block containing an offset", () => {
    const core = coreFor("# Top\n\nFirst paragraph\n\nSecond paragraph\n\nBottom line\n");
    const snapshot = core.snapshot();
    expect(topLevelMarkdownBlockCount(snapshot)).toBe(4);
    expect(topLevelMarkdownBlockIndexAt(snapshot, 0)).toBe(0);
    const secondOffset = snapshot.logicalSource.indexOf("Second paragraph") + 3;
    expect(topLevelMarkdownBlockIndexAt(snapshot, secondOffset)).toBe(2);
  });

  it("reports move availability at the document edges", () => {
    const core = coreFor("Alpha\n\nBeta\n\nGamma\n");
    const snapshot = core.snapshot();
    expect(canMoveMarkdownBlock(snapshot, 0, "up")).toBe(false);
    expect(canMoveMarkdownBlock(snapshot, 0, "down")).toBe(true);
    expect(canMoveMarkdownBlock(snapshot, 2, "down")).toBe(false);
    expect(canMoveMarkdownBlock(snapshot, 2, "up")).toBe(true);
  });

  it("swaps two adjacent paragraphs, preserving every byte outside the swapped span", () => {
    const core = coreFor("Alpha\n\nBeta\n\nGamma\n");
    const snapshot = core.snapshot();
    const result = computeMoveMarkdownBlock(snapshot, 1, "up");
    expect(result).not.toBeNull();
    const { edit } = result!;
    const next =
      snapshot.logicalSource.slice(0, edit.from) + edit.insert + snapshot.logicalSource.slice(edit.to);
    expect(next).toBe("Beta\n\nAlpha\n\nGamma\n");
  });

  it("moves a block down, matching the up-swap of its neighbor", () => {
    const core = coreFor("Alpha\n\nBeta\n\nGamma\n");
    const snapshot = core.snapshot();
    const result = computeMoveMarkdownBlock(snapshot, 0, "down");
    expect(result).not.toBeNull();
    const { edit, newBlockIndex } = result!;
    const next =
      snapshot.logicalSource.slice(0, edit.from) + edit.insert + snapshot.logicalSource.slice(edit.to);
    expect(next).toBe("Beta\n\nAlpha\n\nGamma\n");
    expect(newBlockIndex).toBe(1);
  });

  it("round-trips through the real core (applyCommand), including undo", () => {
    const core = coreFor("# Title\n\nFirst\n\nSecond\n\nThird\n");
    const before = core.snapshot();
    const blockIndex = topLevelMarkdownBlockIndexAt(before, before.logicalSource.indexOf("Second"));
    expect(blockIndex).not.toBeNull();
    const move = computeMoveMarkdownBlock(before, blockIndex!, "up");
    expect(move).not.toBeNull();
    core.applyCommand({
      edits: [move!.edit],
      expectedRevision: before.revision,
      origin: "block-editor",
      label: "BlockEdit",
      isolateHistory: true,
      timestampMs: 0,
    });
    expect(core.snapshot().logicalSource).toBe("# Title\n\nSecond\n\nFirst\n\nThird\n");
    core.undo();
    expect(core.snapshot().logicalSource).toBe("# Title\n\nFirst\n\nSecond\n\nThird\n");
  });

  it("maps a caret offset inside the moved block to its new position", () => {
    const core = coreFor("Alpha\n\nBeta\n\nGamma\n");
    const snapshot = core.snapshot();
    const betaBodyOffset = snapshot.logicalSource.indexOf("Beta") + 2; // inside "Beta"
    const result = computeMoveMarkdownBlock(snapshot, 1, "up"); // move "Beta" up past "Alpha"
    expect(result).not.toBeNull();
    const mapped = result!.mapOffset(betaBodyOffset);
    const next =
      "Beta\n\nAlpha\n\nGamma\n";
    expect(next.slice(mapped - 2, mapped + 2)).toContain("Be");
    expect(mapped).toBe(2); // "Be|ta" -> now at offset 2 in "Beta\n\nAlpha..."
  });

  it("returns null for a document with a single top-level block", () => {
    const core = coreFor("Only one paragraph here.\n");
    const snapshot = core.snapshot();
    expect(computeMoveMarkdownBlock(snapshot, 0, "up")).toBeNull();
    expect(computeMoveMarkdownBlock(snapshot, 0, "down")).toBeNull();
  });
});
