// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  createBlockDraftRegistry,
  type BlockDraftIdentity,
  type BlockDraftSnapshot,
} from "./blockDrafts";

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
  it("begins, gets, and returns immutable snapshots", () => {
    const registry = createBlockDraftRegistry();
    const result = begin(registry, identity("doc.md"), "hello", {
      sourceRange: { start: 2, end: 7 },
      sourceChecksum: "sha",
      selectionBookmark: { anchor: 3, head: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot).toMatchObject({
      identity: identity("doc.md"),
      blockKind: "paragraph",
      originalRevision: "r1",
      sourceRange: { start: 2, end: 7 },
      sourceChecksum: "sha",
      originalText: "hello",
      currentText: "hello",
      status: "clean",
    });
    expect(Object.isFrozen(result.snapshot)).toBe(true);
    expect(Object.isFrozen(result.snapshot.identity)).toBe(true);
    expect(Object.isFrozen(result.snapshot.selectionBookmark)).toBe(true);
    expect(() => {
      (result.snapshot as { currentText: string }).currentText = "mutated";
      (result.snapshot.selectionBookmark as { anchor: number }).anchor = 99;
    }).toThrow();
    expect(registry.get(identity("doc.md"))?.currentText).toBe("hello");
    expect(registry.get(identity("doc.md"))).not.toBe(result.snapshot);
  });

  it("reports clean draft presence separately from unsaved-work status", () => {
    const registry = createBlockDraftRegistry();
    const presence = vi.fn();
    registry.subscribePresence(presence);
    begin(registry, identity("doc.md"));
    expect(registry.hasDraft("doc.md")).toBe(true);
    expect(registry.snapshotModified("doc.md")).toHaveLength(0);
    expect(presence).toHaveBeenCalledTimes(1);
    registry.update(identity("doc.md"), "edited");
    expect(presence).toHaveBeenCalledTimes(1);
    registry.discard(identity("doc.md"));
    expect(registry.hasDraft("doc.md")).toBe(false);
    expect(presence).toHaveBeenCalledTimes(2);
  });

  it("reports duplicate identity as an explicit conflict without resolving the first draft", () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.md"));
    const conflict = begin(registry, identity("doc.md"), "replacement");
    expect(conflict).toMatchObject({ ok: false, status: "conflict" });
    if (!conflict.ok) expect(conflict.snapshot.originalText).toBe("original");
  });

  it("transitions clean to modified and back when text matches the original", () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.md"), "one");
    expect(registry.update(identity("doc.md"), "two")?.status).toBe("modified");
    expect(registry.update(identity("doc.md"), "one")?.status).toBe("clean");
  });

  it("marks stale while retaining current draft text", () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.html", "page.html"));
    registry.update(identity("doc.html", "page.html"), "local edit");
    const snapshot = registry.markStale(
      identity("doc.html", "page.html"),
      "source changed externally",
    );
    expect(snapshot).toMatchObject({
      status: "stale",
      currentText: "local edit",
      reason: "source changed externally",
    });
  });

  it("keeps stale status and reason when the user continues editing", () => {
    const registry = createBlockDraftRegistry();
    const id = identity("doc.html", "page.html");
    begin(registry, id, "one");
    registry.update(id, "two");
    registry.markStale(id, "source changed externally");
    expect(registry.update(id, "three")).toMatchObject({
      status: "stale",
      currentText: "three",
      reason: "source changed externally",
    });
  });

  it("commits once on Done and removes the draft only after success", async () => {
    const registry = createBlockDraftRegistry();
    const commit = vi.fn(async (_snapshot: BlockDraftSnapshot) => ({ ok: true as const }));
    begin(registry, identity("doc.md"), "one", { commit });
    registry.update(identity("doc.md"), "two");
    const result = await registry.resolve(identity("doc.md"), "manual-save", "done");
    expect(result).toEqual({ outcome: "done" });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(registry.get(identity("doc.md"))).toBeNull();
  });

  it("retains an errored draft after Done failure", async () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.md"), "one", {
      commit: vi.fn(async () => ({
        ok: false as const,
        kind: "error" as const,
        reason: "validation failed",
      })),
    });
    registry.update(identity("doc.md"), "two");
    const result = await registry.resolve(identity("doc.md"), "close", "done");
    expect(result).toMatchObject({ outcome: "failed", reason: "validation failed" });
    expect(registry.get(identity("doc.md"))).toMatchObject({
      status: "modified",
      error: "validation failed",
    });
  });

  it("keeps a stale draft stale when its commit reports a stale failure", async () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.html", "page.html"), "one", {
      commit: vi.fn(async () => ({
        ok: false as const,
        kind: "stale" as const,
        reason: "revision mismatch",
      })),
    });
    registry.update(identity("doc.html", "page.html"), "two");
    registry.markStale(identity("doc.html", "page.html"), "external revision");
    await registry.resolve(identity("doc.html", "page.html"), "external-change", "done");
    expect(registry.get(identity("doc.html", "page.html"))).toMatchObject({
      status: "stale",
      reason: "revision mismatch",
    });
  });

  it("keeps a stale draft stale when its commit throws a generic error", async () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.html", "page.html"), "one", {
      commit: vi.fn(async () => {
        throw new Error("commit unavailable");
      }),
    });
    registry.update(identity("doc.html", "page.html"), "two");
    registry.markStale(identity("doc.html", "page.html"), "external revision");
    await registry.resolve(identity("doc.html", "page.html"), "external-change", "done");
    expect(registry.get(identity("doc.html", "page.html"))).toMatchObject({
      status: "stale",
      error: "commit unavailable",
    });
  });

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

  it("invokes discard once and removes the draft", async () => {
    const registry = createBlockDraftRegistry();
    const discard = vi.fn();
    begin(registry, identity("doc.md"), "one", { discard });
    expect(registry.discard(identity("doc.md"))).toBe(true);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(registry.discard(identity("doc.md"))).toBe(false);
    await expect(registry.resolve(identity("doc.md"), "close", "discard")).resolves.toEqual({
      outcome: "missing",
    });
  });

  it("leaves state unchanged and invokes no callbacks for Stay", async () => {
    const registry = createBlockDraftRegistry();
    const commit = vi.fn();
    const discard = vi.fn();
    begin(registry, identity("doc.md"), "one", { commit, discard });
    registry.update(identity("doc.md"), "two");
    const before = registry.get(identity("doc.md"));
    const notifications = vi.fn();
    registry.subscribe(notifications);
    await expect(
      registry.resolve(identity("doc.md"), "view-change", "stay"),
    ).resolves.toMatchObject({ outcome: "cancelled" });
    expect(registry.get(identity("doc.md"))).toEqual(before);
    expect(notifications).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
  });

  it("returns filtered modified snapshots in deterministic identity order", () => {
    const registry = createBlockDraftRegistry();
    begin(registry, identity("z.md"));
    begin(registry, identity("a.html", "z.html"));
    begin(registry, identity("a.html", "a.html"));
    begin(registry, identity("other.md"));
    registry.update(identity("z.md"), "changed");
    registry.update(identity("a.html", "z.html"), "changed");
    registry.update(identity("a.html", "a.html"), "changed");
    expect(registry.snapshotModified().map((draft) => draft.identity)).toEqual([
      identity("a.html", "a.html"),
      identity("a.html", "z.html"),
      identity("z.md"),
    ]);
    expect(registry.snapshotModified("a.html").map((draft) => draft.identity.pagePath)).toEqual([
      "a.html",
      "z.html",
    ]);
  });

  it("notifies subscribers only for real state changes", () => {
    const registry = createBlockDraftRegistry();
    const listener = vi.fn();
    registry.subscribe(listener);
    begin(registry, identity("doc.md"));
    expect(listener).toHaveBeenCalledTimes(1);
    listener.mockClear();
    registry.update(identity("doc.md"), "original");
    expect(listener).not.toHaveBeenCalled();
    registry.update(identity("doc.md"), "changed", { anchor: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    listener.mockClear();
    registry.markStale(identity("doc.md"), "external");
    expect(listener).toHaveBeenCalledTimes(1);
    listener.mockClear();
    registry.markStale(identity("doc.md"), "external");
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not touch localStorage or document state", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const before = document.body.innerHTML;
    const registry = createBlockDraftRegistry();
    begin(registry, identity("doc.md"));
    registry.update(identity("doc.md"), "changed");
    registry.markStale(identity("doc.md"), "external");
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(document.body.innerHTML).toBe(before);
    setItem.mockRestore();
    removeItem.mockRestore();
  });
});
