// @vitest-environment jsdom
import { cleanup, renderHook, act } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BlockDraftProvider } from "../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../app/blockDrafts";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { useMarkdownBlockDraft } from "./useMarkdownBlockDraft";

afterEach(() => cleanup());

describe("useMarkdownBlockDraft", () => {
  it("creates distinct drafts for two protected source ranges", async () => {
    const first = "```text\nfirst\n```\n";
    const second = "```text\nsecond\n```\n";
    const source = `${first}\n${second}`;
    const core = MarkdownDocumentCore.create({
      documentId: "two-ranges",
      initialLogicalSource: source,
    });
    const registry = createBlockDraftRegistry();
    const wrapper = ({ children }: PropsWithChildren) => (
      <BlockDraftProvider registry={registry}>{children}</BlockDraftProvider>
    );
    const firstDraft = renderHook(
      () => useMarkdownBlockDraft(core, "code-raw-fallback", { from: 0, to: first.length }),
      {
        wrapper,
      },
    );
    const secondDraft = renderHook(
      () =>
        useMarkdownBlockDraft(core, "code-raw-fallback", {
          from: first.length + 1,
          to: source.length,
        }),
      { wrapper },
    );

    expect(registry.snapshotAll("two-ranges")).toHaveLength(2);
    act(() => secondDraft.result.current.update("```text\nsecond changed\n```\n"));
    await act(async () => {
      await secondDraft.result.current.done();
    });

    expect(core.snapshot().logicalSource).toContain("second changed");
    expect(core.snapshot().logicalSource).toContain("```text\nfirst\n```");
    expect(firstDraft.result.current.snapshot?.currentText).toBe(first);
  });
});
