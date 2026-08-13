import { describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { MarkdownAssetClient } from "./markdownAsset";
import {
  insertImageUrl,
  insertLocalMarkdownImage,
  type MarkdownLogicalBookmark,
} from "./markdownImage";

function client(save: MarkdownAssetClient["save"]): MarkdownAssetClient {
  return {
    save,
    commit: vi.fn(async () => true),
    rollback: vi.fn(async () => true),
  };
}

describe("Markdown image transactions", () => {
  it("inserts at captured selection & commits its rollback token", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "image",
      initialLogicalSource: "hello",
    });
    const commit = vi.fn(async () => true);
    const rollback = vi.fn(async () => true);
    const assetClient: MarkdownAssetClient = {
      save: vi.fn(async () => ({
        relativePath: "doc.assets/picture.png",
        absolutePath: "C:/Docs/doc.assets/picture.png",
        reusedExisting: false,
        byteLength: 3,
        rollbackToken: "token",
      })),
      commit,
      rollback,
    };

    const result = await insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      selection: { from: 5, to: 5 },
      file: { bytes: new Uint8Array([1, 2, 3]), name: "picture.png", mime: "png" },
      hintName: "picture.png",
      mimeKind: "png",
      alt: "Picture",
      assetClient,
    });

    expect(result).toEqual({ ok: true });
    expect(core.snapshot().logicalSource).toBe("hello![Picture](doc.assets/picture.png)");
    expect(commit).toHaveBeenCalledWith("token");
    expect(rollback).not.toHaveBeenCalled();
  });

  it("maps a captured bookmark through edits made while asset save is pending", async () => {
    const core = MarkdownDocumentCore.create({ documentId: "image", initialLogicalSource: "abc" });
    let releaseSave!: () => void;
    const saveFinished = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const assetClient = client(async () => {
      await saveFinished;
      return {
        relativePath: "doc.assets/p.png",
        absolutePath: "C:/Docs/doc.assets/p.png",
        reusedExisting: false,
        byteLength: 1,
        rollbackToken: "token",
      };
    });

    const pending = insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      selection: { from: 1, to: 1 },
      file: { bytes: new Uint8Array([1]), name: "p.png", mime: "png" },
      hintName: "p.png",
      mimeKind: "png",
      alt: "P",
      assetClient,
    });
    await Promise.resolve();
    core.applyCommand({
      edits: [{ from: 0, to: 0, insert: "x", inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
      isolateHistory: true,
    });
    releaseSave();

    expect(await pending).toEqual({ ok: true });
    expect(core.snapshot().logicalSource).toBe("xa![P](doc.assets/p.png)bc");
  });

  it("maps an event-time logical bookmark through nested-source edits", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "image",
      initialLogicalSource: "- parent\n  - child",
    });
    const summaries: MarkdownLogicalBookmark["summaries"] = [];
    const releaseSubscription = core.subscribe(0, (summary) => summaries.push(summary));
    const bookmark: MarkdownLogicalBookmark = {
      from: 13,
      to: 13,
      revision: core.snapshot().revision,
      summaries,
    };
    const assetClient = client(async () => ({
      relativePath: "doc.assets/p.png",
      absolutePath: "C:/Docs/doc.assets/p.png",
      reusedExisting: false,
      byteLength: 1,
      rollbackToken: "token",
    }));

    const pending = insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      bookmark,
      file: { bytes: new Uint8Array([1]), name: "p.png", mime: "png" },
      hintName: "p.png",
      mimeKind: "png",
      alt: "P",
      assetClient,
    });
    core.applyCommand({
      edits: [{ from: 0, to: 0, insert: "# title\n", inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
      isolateHistory: true,
    });

    expect(await pending).toEqual({ ok: true });
    releaseSubscription();
    expect(core.snapshot().logicalSource).toBe(
      "# title\n- parent\n  - ![P](doc.assets/p.png)child",
    );
  });

  it("rolls back asset and source when cancellation arrives during save", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "image",
      initialLogicalSource: "hello",
    });
    let releaseSave!: () => void;
    const saveFinished = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let cancelled = false;
    const rollback = vi.fn(async () => true);
    const assetClient: MarkdownAssetClient = {
      save: vi.fn(async () => {
        await saveFinished;
        return {
          relativePath: "doc.assets/p.png",
          absolutePath: "C:/Docs/doc.assets/p.png",
          reusedExisting: false,
          byteLength: 1,
          rollbackToken: "token",
        };
      }),
      commit: vi.fn(async () => true),
      rollback,
    };

    const pending = insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      selection: { from: 5, to: 5 },
      file: { bytes: new Uint8Array([1]), name: "p.png", mime: "png" },
      hintName: "p.png",
      mimeKind: "png",
      alt: "P",
      assetClient,
      isCancelled: () => cancelled,
    });
    await Promise.resolve();
    cancelled = true;
    releaseSave();

    expect(await pending).toEqual({ ok: false, error: "Image insertion cancelled" });
    expect(core.snapshot().logicalSource).toBe("hello");
    expect(rollback).toHaveBeenCalledWith("token");
  });

  it("rolls back source when cancellation arrives during asset commit", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "image",
      initialLogicalSource: "hello",
    });
    let releaseCommit!: () => void;
    const commitFinished = new Promise<void>((resolve) => {
      releaseCommit = resolve;
    });
    let cancelled = false;
    const rollback = vi.fn(async () => true);
    const assetClient: MarkdownAssetClient = {
      save: vi.fn(async () => ({
        relativePath: "doc.assets/p.png",
        absolutePath: "C:/Docs/doc.assets/p.png",
        reusedExisting: false,
        byteLength: 1,
        rollbackToken: "token",
      })),
      commit: vi.fn(async () => {
        await commitFinished;
        return true;
      }),
      rollback,
    };

    const pending = insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      selection: { from: 5, to: 5 },
      file: { bytes: new Uint8Array([1]), name: "p.png", mime: "png" },
      hintName: "p.png",
      mimeKind: "png",
      alt: "P",
      assetClient,
      isCancelled: () => cancelled,
    });
    await Promise.resolve();
    await Promise.resolve();
    cancelled = true;
    releaseCommit();

    expect(await pending).toEqual({ ok: false, error: "Image insertion cancelled" });
    expect(core.snapshot().logicalSource).toBe("hello");
    expect(rollback).toHaveBeenCalledWith("token");
  });

  it("rejects malformed Base64 before invoking native asset save", async () => {
    const core = MarkdownDocumentCore.create({ documentId: "image", initialLogicalSource: "" });
    const save = vi.fn();
    const assetClient = client(save);
    const result = await insertLocalMarkdownImage({
      core,
      documentPath: "C:/Docs/doc.md",
      base64Payload: "bad!",
      hintName: "p.png",
      mimeKind: "png",
      alt: "P",
      assetClient,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Base64");
    expect(save).not.toHaveBeenCalled();
    expect(core.snapshot().logicalSource).toBe("");
  });

  it("inserts valid URLs at requested source range & rejects active schemes", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "image",
      initialLogicalSource: "hello",
    });
    expect(
      await insertImageUrl({
        core,
        selection: { from: 0, to: 5 },
        url: "https://example.com/a b.png",
        alt: "A [diagram]",
        title: 'T\\"itle',
      }),
    ).toEqual({ ok: true });
    expect(core.snapshot().logicalSource).toBe(
      '![A \\[diagram\\]](https://example.com/a%20b.png "T\\\\\\"itle")',
    );
    expect(await insertImageUrl({ core, url: "javascript:alert(1)", alt: "x" })).toEqual({
      ok: false,
      error: "URL must be http:// or https://",
    });
  });
});
