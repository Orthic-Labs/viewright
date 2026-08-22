import { describe, expect, it } from "vitest";
import {
  createBlockDraft,
  activateDraft,
  startCommittingDraft,
  markDraftCommitted,
  markDraftRolledBack,
  updateDraftText,
  isDraftStale,
  draftToEdit,
  shouldCommitDraft,
  blockEditorKind,
  DRAFT_INACTIVITY_TIMEOUT_MS,
} from "./blockDraft";

const DRAFT_INIT = createBlockDraft("node-1", "code-raw-fallback", { from: 0, to: 5 }, "const");

describe("BlockDraft — lifecycle", () => {
  it("starts in 'inert' state", () => {
    expect(DRAFT_INIT.state).toBe("inert");
  });

  it("activateDraft moves to 'active'", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    expect(draft.state).toBe("active");
  });

  it("startCommittingDraft moves to 'committing'", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    startCommittingDraft(draft);
    expect(draft.state).toBe("committing");
  });

  it("markDraftCommitted moves to 'committed' and stores text", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    startCommittingDraft(draft);
    markDraftCommitted(draft, { committed: true, text: "let", cursor: 3 });
    expect(draft.state).toBe("committed");
    expect(draft.text).toBe("let");
  });

  it("markDraftRolledBack moves to 'rolled-back'", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    markDraftRolledBack(draft);
    expect(draft.state).toBe("rolled-back");
  });
});

describe("BlockDraft — text mutation", () => {
  it("updateDraftText accepts changes in 'active' state", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    expect(updateDraftText(draft, "hi", 2)).toBe(true);
    expect(draft.text).toBe("hi");
  });

  it("updateDraftText auto-promotes from 'inert' to 'active'", () => {
    const draft = { ...DRAFT_INIT };
    updateDraftText(draft, "x", 1);
    expect(draft.state).toBe("active");
  });

  it("updateDraftText refuses changes in 'committed' state", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    startCommittingDraft(draft);
    markDraftCommitted(draft, { committed: true, text: "x", cursor: 1 });
    expect(updateDraftText(draft, "y", 1)).toBe(false);
    expect(draft.text).toBe("x");
  });
});

describe("BlockDraft — staleness", () => {
  it("isDraftStale returns true past the timeout", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    const now = draft.updatedAtMs + DRAFT_INACTIVITY_TIMEOUT_MS + 1;
    expect(isDraftStale(draft, now)).toBe(true);
  });

  it("isDraftStale returns false within the timeout", () => {
    const draft = { ...DRAFT_INIT };
    activateDraft(draft);
    expect(isDraftStale(draft)).toBe(false);
  });
});

describe("BlockDraft — serialization and policy", () => {
  it("draftToEdit produces a preserve-mode edit", () => {
    const edit = draftToEdit(DRAFT_INIT);
    expect(edit).toEqual({
      from: 0,
      to: 5,
      insert: "const",
      inheritMode: "preserve",
    });
  });

  it("shouldCommitDraft returns true only for non-terminal states", () => {
    const d1 = { ...DRAFT_INIT };
    activateDraft(d1);
    expect(shouldCommitDraft(d1)).toBe(true);

    const d2 = { ...DRAFT_INIT };
    activateDraft(d2);
    startCommittingDraft(d2);
    markDraftCommitted(d2, { committed: true, text: "x", cursor: 1 });
    expect(shouldCommitDraft(d2)).toBe(false);
  });

  it("blockEditorKind maps inline-math to direct", () => {
    expect(blockEditorKind("inline-math")).toBe("direct");
    expect(blockEditorKind("code-raw-fallback")).toBe("direct");
    expect(blockEditorKind("table")).toBe("indirect");
  });
});
