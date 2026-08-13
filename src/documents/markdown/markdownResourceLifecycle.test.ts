import { describe, expect, it, beforeEach } from "vitest";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  acquireMarkdownResource,
  canEvictMarkdownTab,
  clearMarkdownColdTabState,
  createMarkdownWork,
  getMarkdownColdTabState,
  getMarkdownResourceCounters,
  rememberMarkdownColdTabState,
  resetMarkdownResourceLifecycleForTests,
} from "./markdownResourceLifecycle";

describe("Markdown cold-tab resource lifecycle", () => {
  beforeEach(resetMarkdownResourceLifecycleForTests);

  it("tracks live resources, remounts, cancellation, & lightweight restoration state", () => {
    const first = acquireMarkdownResource("prosemirror", "/notes/a.md");
    const observer = acquireMarkdownResource("observer");
    expect(getMarkdownResourceCounters()).toMatchObject({
      mountedProseMirror: 1,
      activeObservers: 1,
      remounts: 0,
    });
    first();
    observer();
    acquireMarkdownResource("prosemirror", "/notes/a.md");
    const work = createMarkdownWork();
    work.cancel();
    const settled = createMarkdownWork();
    settled.complete();
    settled.cancel();
    rememberMarkdownColdTabState("/notes/a.md", {
      scrollTop: 120,
      scrollLeft: 8,
      selection: { anchor: 3, head: 5 },
      renderedRevision: 7,
    });
    expect(getMarkdownResourceCounters()).toMatchObject({
      mountedProseMirror: 1,
      remounts: 1,
      cancelledWork: 1,
    });
    expect(getMarkdownColdTabState("/notes/a.md")).toEqual({
      scrollTop: 120,
      scrollLeft: 8,
      selection: { anchor: 3, head: 5 },
      renderedRevision: 7,
    });
  });

  it("keeps tabs with every open draft resident", () => {
    const drafts = createBlockDraftRegistry();
    const identity = { documentPath: "/notes/draft.md", pagePath: "/notes/draft.md" };
    drafts.begin({
      identity,
      blockKind: "code",
      originalRevision: 0,
      originalText: "before",
      commit: () => ({ ok: true }),
      discard: () => {},
    });
    expect(canEvictMarkdownTab(drafts, identity.documentPath)).toBe(false);
    drafts.update(identity, "draft");
    expect(canEvictMarkdownTab(drafts, identity.documentPath)).toBe(false);
  });

  it("retains scroll & selection state across a 50-tab stress set", () => {
    for (let i = 0; i < 50; i++) {
      rememberMarkdownColdTabState(`/notes/${i}.md`, {
        scrollTop: i * 10,
        scrollLeft: i,
        selection: { anchor: i, head: i + 1 },
      });
    }
    expect(getMarkdownColdTabState("/notes/0.md")).toEqual({
      scrollTop: 0,
      scrollLeft: 0,
      selection: { anchor: 0, head: 1 },
    });
    expect(getMarkdownColdTabState("/notes/49.md")).toEqual({
      scrollTop: 490,
      scrollLeft: 49,
      selection: { anchor: 49, head: 50 },
    });
    clearMarkdownColdTabState("/notes/49.md");
    expect(getMarkdownColdTabState("/notes/49.md")).toBeUndefined();
  });
});
