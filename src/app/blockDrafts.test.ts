// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createBlockDraftRegistry, type BlockDraftIdentity } from "./blockDrafts";

const identity = (documentPath: string, pagePath = documentPath): BlockDraftIdentity => ({
  documentPath,
  pagePath,
});

function begin(
  registry: ReturnType<typeof createBlockDraftRegistry>,
  id: BlockDraftIdentity,
  originalText = "original",
  overrides: Partial<Parameters<typeof registry.begin>[0]> = {},
) {
  return registry.begin({
    identity: id,
    blockKind: "paragraph",
    originalRevision: "r1",
    originalText,
    commit: vi.fn(async () => ({ ok: true as const })),
    discard: vi.fn(),
    ...overrides,
  });
}

describe("block draft registry", () => {
  it("deduplicates concurrent Done calls", async () => {
    const registry = createBlockDraftRegistry();
    let finish!: (value: { ok: true }) => void;
    const commit = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          finish = resolve;
        }),
    );
    begin(registry, identity("doc.md"), "one", { commit });
    const first = registry.resolve(identity("doc.md"), "manual-save", "done");
    const second = registry.resolve(identity("doc.md"), "manual-save", "done");
    expect(second).toBe(first);
    await Promise.resolve();
    finish({ ok: true });
    await expect(first).resolves.toEqual({ outcome: "done" });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("keeps a modified committing draft visible and refuses discard until commit settles", async () => {
    const registry = createBlockDraftRegistry();
    const id = identity("doc.md");
    let finish!: (value: { ok: true }) => void;
    const commit = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          finish = resolve;
        }),
    );
    const discard = vi.fn();
    begin(registry, id, "one", { commit, discard });
    registry.update(id, "two");

    const pending = registry.resolve(id, "manual-save", "done");
    await Promise.resolve();
    expect(registry.snapshotModified()).toHaveLength(1);
    expect(registry.snapshotModified()[0]).toMatchObject({
      status: "committing",
      currentText: "two",
    });
    expect(registry.discard(id)).toBe(false);
    await expect(registry.resolve(id, "close", "discard")).resolves.toMatchObject({
      outcome: "failed",
      reason: "Block draft is already committing.",
    });
    expect(discard).not.toHaveBeenCalled();

    finish({ ok: true });
    await expect(pending).resolves.toEqual({ outcome: "done" });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(registry.get(id)).toBeNull();
  });
  // Stale-draft guard: external content must never be overwritten by a Done from older bytes. The
  // registry re-invokes the controller (which revalidates against the live buffer) and a stale
  // verdict keeps the draft text and stays stale; it never reports "done".
  it("keeps a stale draft and its text when the controller still reports stale on Done", async () => {
    const registry = createBlockDraftRegistry();
    const id = identity("doc.md");
    const commit = vi.fn(async () => ({
      ok: false as const,
      kind: "stale" as const,
      reason: "Block changed outside this editor.",
    }));
    begin(registry, id, "one", { commit });
    registry.update(id, "mine");
    registry.markStale(id, "Source changed on disk while this block was open.");
    const result = await registry.resolve(id, "manual-save", "done");
    expect(result.outcome).toBe("failed");
    expect(commit).toHaveBeenCalledTimes(1);
    expect(registry.get(id)).toMatchObject({ status: "stale", currentText: "mine" });
  });

  it("keeps a stale draft stale when a non-stale error happens during Done", async () => {
    const registry = createBlockDraftRegistry();
    const id = identity("doc.md");
    begin(registry, id, "one", {
      commit: vi.fn(async () => ({ ok: false as const, kind: "error" as const, reason: "boom" })),
    });
    registry.markStale(id, "changed");
    await registry.resolve(id, "manual-save", "done");
    expect(registry.get(id)?.status).toBe("stale");
  });
});

describe("block draft autosave intent", () => {
  it("never commits or discards a block draft and leaves it open", async () => {
    const registry = createBlockDraftRegistry();
    const id = identity("doc.md");
    const commit = vi.fn(async () => ({ ok: true as const }));
    const discard = vi.fn();
    begin(registry, id, "original", { commit, discard });
    registry.update(id, "edited");

    await expect(registry.resolve(id, "autosave", "done")).resolves.toMatchObject({
      outcome: "cancelled",
      snapshot: { currentText: "edited", status: "modified" },
    });
    await expect(registry.resolve(id, "autosave", "discard")).resolves.toMatchObject({
      outcome: "cancelled",
    });

    expect(commit).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
    expect(registry.hasModifiedDraft(id)).toBe(true);
  });

  it("reports missing for autosave when no draft exists", async () => {
    const registry = createBlockDraftRegistry();
    await expect(
      registry.resolve(identity("none.md"), "autosave", "done"),
    ).resolves.toEqual({ outcome: "missing" });
  });
});
