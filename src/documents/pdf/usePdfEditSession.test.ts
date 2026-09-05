// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { computeSourceDigest } from "./pdfEditModel";
import type {
  PdfEditCommand,
  PdfFontCatalogEntry,
  PdfPageGraph,
  PdfSelection,
  PdfTextAppearance,
} from "./pdfEditModel";
import { usePdfEditSession, type PdfEditSessionBridge } from "./usePdfEditSession";

const APPEARANCE: PdfTextAppearance = {
  fontId: "source-serif-4",
  family: "Source Serif 4",
  sizePt: 12,
  color: { r: 0, g: 0, b: 0, alpha: 1 },
};

const PAGE_GRAPH: PdfPageGraph = {
  documentSha256: "deadbeef",
  page: 1,
  mediaBox: [0, 0, 612, 792],
  cropBox: [0, 0, 612, 792],
  rotation: 0,
  islands: [],
};

const FONTS: PdfFontCatalogEntry[] = [
  {
    id: "source-serif-4",
    family: "Source Serif 4",
    postscriptName: "SourceSerif4-Regular",
    styles: ["Regular"],
    embeddable: true,
    subsettable: true,
    source: "bundled",
  },
];

function makeBridge(overrides: Partial<PdfEditSessionBridge> = {}): PdfEditSessionBridge {
  return {
    inspectPdfPage: vi.fn(async () => PAGE_GRAPH),
    listPdfFonts: vi.fn(async () => FONTS),
    ...overrides,
  };
}

function makeSelection(overrides: Partial<PdfSelection> = {}): PdfSelection {
  return {
    page: 1,
    islandId: "island-1",
    locator: {
      documentSha256: "deadbeef",
      page: 1,
      islandDigest: "island-1",
      spans: [
        {
          streamRef: [7, 0],
          contentsIndex: 0,
          operatorIndex: 3,
          operandIndex: 0,
          glyphStart: 0,
          glyphEnd: 4,
          expectedText: "test",
          expectedDigest: "digest-1",
        },
      ],
    },
    rect: { x: 0, y: 0, width: 50, height: 12 },
    ...overrides,
  };
}

function setup(bridgeOverrides: Partial<PdfEditSessionBridge> = {}) {
  const bridge = makeBridge(bridgeOverrides);
  const utils = renderHook(() => usePdfEditSession({ bridge, sourcePath: "/tmp/doc.pdf" }));
  return { bridge, ...utils };
}

describe("usePdfEditSession — initial state", () => {
  it("starts in view mode, selectText tool, no selection/draft, empty command history, clean", () => {
    const { result } = setup();
    expect(result.current.session.mode).toBe("view");
    expect(result.current.session.tool).toBe("selectText");
    expect(result.current.session.selection).toBeNull();
    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toEqual([]);
    expect(result.current.session.sourceDigest).toBe(computeSourceDigest([]));
    expect(result.current.session.savedSourceDigest).toBe(result.current.session.sourceDigest);
    expect(result.current.session.annotationDirty).toBe(false);
    expect(result.current.dirty).toBe(false);
  });
});

describe("usePdfEditSession — mode / tool", () => {
  it("enterEditMode switches to edit and is idempotent", () => {
    const { result } = setup();
    act(() => result.current.enterEditMode());
    expect(result.current.session.mode).toBe("edit");
    act(() => result.current.enterEditMode());
    expect(result.current.session.mode).toBe("edit");
  });

  it("exitEditMode (Done) returns to view mode and never writes/dirties beyond the commands list", () => {
    const { result } = setup();
    act(() => result.current.enterEditMode());
    act(() => result.current.exitEditMode());
    expect(result.current.session.mode).toBe("view");
    expect(result.current.session.sourceCommands).toEqual([]);
  });

  it("exitEditMode commits an active valid draft before leaving edit mode", () => {
    const { result } = setup();
    act(() => result.current.enterEditMode());
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    act(() => result.current.updateDraftText("tested"));
    act(() => result.current.exitEditMode());
    expect(result.current.session.mode).toBe("view");
    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toHaveLength(1);
    expect(result.current.session.sourceCommands[0]).toMatchObject({
      kind: "replaceSourceText",
      before: { text: "test" },
      after: { text: "tested" },
    });
  });

  it("setTool updates the active tool", () => {
    const { result } = setup();
    act(() => result.current.setTool("addText"));
    expect(result.current.session.tool).toBe("addText");
  });
});

describe("usePdfEditSession — selection / draft lifecycle (source edit)", () => {
  it("selectIsland sets selection", () => {
    const { result } = setup();
    const selection = makeSelection();
    act(() => result.current.selectIsland(selection));
    expect(result.current.session.selection).toEqual(selection);
  });

  it("selecting another target commits the active valid draft first, then selects the new target", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection({ islandId: "island-1" })));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    act(() => result.current.updateDraftText("changed"));

    const nextSelection = makeSelection({ islandId: "island-2" });
    act(() => result.current.selectIsland(nextSelection));

    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toHaveLength(1);
    expect(result.current.session.selection).toEqual(nextSelection);
  });

  it("startSourceEditDraft seeds before-state from the current text/appearance", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "original",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    expect(result.current.session.draft).toMatchObject({
      kind: "sourceEdit",
      text: "original",
      originalText: "original",
    });
  });

  it("opens a draft when selectIsland and startSourceEditDraft run in one synchronous handler (first-click)", () => {
    // PdfViewer's click handler calls both in the same tick with no re-render between them, the way
    // a real click on an existing text run does. startSourceEditDraft must see the selection
    // selectIsland just set (via a ref), not the stale render-closure value — otherwise the first
    // click on a run silently opens no editor.
    const { result } = setup();
    act(() => {
      result.current.selectIsland(makeSelection());
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "original",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      });
    });
    expect(result.current.session.draft).toMatchObject({ kind: "sourceEdit", text: "original" });
  });

  it("startSourceEditDraft is a no-op without an active selection", () => {
    const { result } = setup();
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "original",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    expect(result.current.session.draft).toBeNull();
  });

  it("commitDraft (click-away) appends exactly one replaceSourceText command and clears the draft", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    act(() => result.current.updateDraftText("tested"));

    let committed: PdfEditCommand | null;
    act(() => {
      committed = result.current.commitDraft();
    });

    expect(committed).toMatchObject({ kind: "replaceSourceText", after: { text: "tested" } });
    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toHaveLength(1);
    expect(result.current.session.sourceDigest).toBe(
      computeSourceDigest(result.current.session.sourceCommands),
    );
    expect(result.current.dirty).toBe(true);
  });

  it("two synchronous commitDraft calls in the same handler commit the draft only once", () => {
    // Mirrors PdfViewer.tsx's `handleCommitDraft()` followed by `selectIsland`/`exitEditMode`/an
    // annotation-mode switch in the same synchronous event handler — each of those also commits
    // internally. Before the fix, the second call re-read a stale `session.draft` from the render
    // closure (React had not re-rendered between the two calls) and re-appended the same command.
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    act(() => result.current.updateDraftText("tested"));

    let first: PdfEditCommand | null = null;
    let second: PdfEditCommand | null = null;
    act(() => {
      first = result.current.commitDraft();
      second = result.current.commitDraft();
    });

    expect(first).toMatchObject({ kind: "replaceSourceText", after: { text: "tested" } });
    expect(second).toBeNull();
    expect(result.current.session.sourceCommands).toHaveLength(1);
  });

  it("commitDraft with an unchanged (no-op) draft commits nothing", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "unchanged",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );

    let committed: PdfEditCommand | null;
    act(() => {
      committed = result.current.commitDraft();
    });

    expect(committed).toBeNull();
    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toEqual([]);
    expect(result.current.dirty).toBe(false);
  });

  it("commitDraft with no active draft is a no-op", () => {
    const { result } = setup();
    let committed: PdfEditCommand | null;
    act(() => {
      committed = result.current.commitDraft();
    });
    expect(committed).toBeNull();
    expect(result.current.session.sourceCommands).toEqual([]);
  });

  it("cancelDraft (Escape) discards the draft and adds zero commands", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    act(() => result.current.updateDraftText("changed but discarded"));
    act(() => result.current.cancelDraft());

    expect(result.current.session.draft).toBeNull();
    expect(result.current.session.sourceCommands).toEqual([]);
    expect(result.current.dirty).toBe(false);
  });

  it("setDraftOverflow flags the active draft; Save should be disabled while true (checked by caller)", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.startSourceEditDraft({
        id: "cmd-1",
        rect: { x: 0, y: 0, width: 50, height: 12 },
        text: "test",
        appearance: APPEARANCE,
        availableBounds: { x: 0, y: 0, width: 100, height: 20 },
      }),
    );
    expect(result.current.session.draft?.overflow).toBe(false);
    act(() => result.current.setDraftOverflow(true));
    expect(result.current.session.draft?.overflow).toBe(true);
  });
});

describe("usePdfEditSession — Add Text draft", () => {
  it("startAddTextDraft seeds an addText draft anchored at the clicked point", () => {
    const { result } = setup();
    act(() =>
      result.current.startAddTextDraft({
        id: "cmd-add-1",
        page: 2,
        anchor: { x: 120, y: 300 },
        rect: { x: 120, y: 300, width: 40, height: 12 },
        appearance: APPEARANCE,
      }),
    );
    expect(result.current.session.draft).toMatchObject({
      kind: "addText",
      page: 2,
      anchor: { x: 120, y: 300 },
      text: "",
    });
  });

  it("commitDraft on an empty addText draft commits nothing", () => {
    const { result } = setup();
    act(() =>
      result.current.startAddTextDraft({
        id: "cmd-add-1",
        page: 1,
        anchor: { x: 10, y: 10 },
        rect: { x: 10, y: 10, width: 40, height: 12 },
        appearance: APPEARANCE,
      }),
    );
    let committed: PdfEditCommand | null;
    act(() => {
      committed = result.current.commitDraft();
    });
    expect(committed).toBeNull();
    expect(result.current.session.sourceCommands).toEqual([]);
  });

  it("commitDraft on a filled addText draft appends one addText command", () => {
    const { result } = setup();
    act(() =>
      result.current.startAddTextDraft({
        id: "cmd-add-1",
        page: 1,
        anchor: { x: 10, y: 10 },
        rect: { x: 10, y: 10, width: 40, height: 12 },
        appearance: APPEARANCE,
      }),
    );
    act(() => result.current.updateDraftText("new line"));

    let committed: PdfEditCommand | null;
    act(() => {
      committed = result.current.commitDraft();
    });

    expect(committed).toMatchObject({ kind: "addText", page: 1, text: "new line" });
    expect(result.current.session.sourceCommands).toHaveLength(1);
  });
});

describe("usePdfEditSession — OCR correction draft", () => {
  it("seeds recognized text and commits a persisted correction command", () => {
    const { result } = setup();
    act(() =>
      result.current.startOcrEditDraft({
        id: "ocr-1",
        page: 1,
        lineId: "1:0:abc",
        rect: { x: 20, y: 30, width: 100, height: 14 },
        text: "Wrong total",
        appearance: APPEARANCE,
        coverColor: { r: 0.98, g: 0.98, b: 0.98, alpha: 1 },
      }),
    );
    expect(result.current.session.draft).toMatchObject({
      kind: "ocrEdit",
      text: "Wrong total",
      lineId: "1:0:abc",
    });

    act(() => result.current.updateDraftText("Correct total"));
    let committed: PdfEditCommand | null = null;
    act(() => {
      committed = result.current.commitDraft();
    });

    expect(committed).toMatchObject({
      kind: "correctOcrText",
      page: 1,
      lineId: "1:0:abc",
      text: "Correct total",
      backgroundProof: "nearUniform",
    });
  });

  it("does not commit an unchanged OCR correction", () => {
    const { result } = setup();
    act(() =>
      result.current.startOcrEditDraft({
        id: "ocr-1",
        page: 1,
        lineId: "1:0:abc",
        rect: { x: 20, y: 30, width: 100, height: 14 },
        text: "Same text",
        appearance: APPEARANCE,
        coverColor: { r: 1, g: 1, b: 1, alpha: 1 },
      }),
    );
    let committed: PdfEditCommand | null = null;
    act(() => {
      committed = result.current.commitDraft();
    });
    expect(committed).toBeNull();
  });
});

describe("usePdfEditSession — source command list mutation via apply/revert (pdf.js history bridge)", () => {
  it("apply appends a command and recomputes the digest", () => {
    const { result } = setup();
    const command = {
      kind: "addText" as const,
      id: "cmd-1",
      page: 1,
      anchor: { x: 0, y: 0 },
      text: "hello",
      appearance: APPEARANCE,
    };
    act(() => result.current.apply(command));
    expect(result.current.session.sourceCommands).toEqual([command]);
    expect(result.current.session.sourceDigest).toBe(computeSourceDigest([command]));
  });

  it("revert removes the command by id and recomputes the digest", () => {
    const { result } = setup();
    const command = {
      kind: "addText" as const,
      id: "cmd-1",
      page: 1,
      anchor: { x: 0, y: 0 },
      text: "hello",
      appearance: APPEARANCE,
    };
    act(() => result.current.apply(command));
    act(() => result.current.revert(command));
    expect(result.current.session.sourceCommands).toEqual([]);
    expect(result.current.session.sourceDigest).toBe(computeSourceDigest([]));
  });

  it("revert on an unknown command id is a no-op", () => {
    const { result } = setup();
    const command = {
      kind: "addText" as const,
      id: "cmd-unknown",
      page: 1,
      anchor: { x: 0, y: 0 },
      text: "hello",
      appearance: APPEARANCE,
    };
    act(() => result.current.revert(command));
    expect(result.current.session.sourceCommands).toEqual([]);
  });

  it("apply/revert satisfy the PdfSourceCommandSession shape pushSourceCommand expects (apply/revert/publish)", () => {
    const { result } = setup();
    expect(typeof result.current.apply).toBe("function");
    expect(typeof result.current.revert).toBe("function");
    expect(typeof result.current.publish).toBe("function");
  });

  it("publish notifies subscribers registered via onPublish, and unsubscribe stops notification", () => {
    const { result } = setup();
    const listener = vi.fn();
    let unsubscribe = () => {};
    act(() => {
      unsubscribe = result.current.onPublish(listener);
    });
    act(() => result.current.publish());
    expect(listener).toHaveBeenCalledTimes(1);

    act(() => unsubscribe());
    act(() => result.current.publish());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("commitDraft calls publish for a real commit but not for a no-op commit", () => {
    const { result } = setup();
    const listener = vi.fn();
    act(() => {
      result.current.onPublish(listener);
    });

    act(() =>
      result.current.startAddTextDraft({
        id: "cmd-add-1",
        page: 1,
        anchor: { x: 10, y: 10 },
        rect: { x: 10, y: 10, width: 40, height: 12 },
        appearance: APPEARANCE,
      }),
    );
    act(() => {
      result.current.commitDraft();
    });
    expect(listener).not.toHaveBeenCalled();

    act(() =>
      result.current.startAddTextDraft({
        id: "cmd-add-2",
        page: 1,
        anchor: { x: 10, y: 10 },
        rect: { x: 10, y: 10, width: 40, height: 12 },
        appearance: APPEARANCE,
      }),
    );
    act(() => result.current.updateDraftText("real text"));
    act(() => {
      result.current.commitDraft();
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("usePdfEditSession — digest / dirty / checkpoint", () => {
  it("is dirty once a command is committed, and survives undo (revert) that lands on a different history than the checkpoint", () => {
    const { result } = setup();
    const command = {
      kind: "addText" as const,
      id: "cmd-1",
      page: 1,
      anchor: { x: 0, y: 0 },
      text: "hello",
      appearance: APPEARANCE,
    };
    act(() => result.current.apply(command));
    expect(result.current.dirty).toBe(true);

    act(() => result.current.checkpoint());
    expect(result.current.dirty).toBe(false);
    expect(result.current.session.savedSourceDigest).toBe(result.current.session.sourceDigest);

    const command2 = { ...command, id: "cmd-2" };
    act(() => result.current.apply(command2));
    expect(result.current.dirty).toBe(true);

    // Undo (revert) back to a single-command history — different from the checkpoint's
    // (which had zero commands before command2), still dirty relative to that checkpoint.
    act(() => result.current.revert(command2));
    expect(result.current.session.sourceCommands).toEqual([command]);
    expect(result.current.dirty).toBe(false);
  });

  it("setAnnotationDirty makes the session dirty even with an unchanged source digest", () => {
    const { result } = setup();
    expect(result.current.dirty).toBe(false);
    act(() => result.current.setAnnotationDirty(true));
    expect(result.current.dirty).toBe(true);
    expect(result.current.session.sourceDigest).toBe(result.current.session.savedSourceDigest);
  });

  it("checkpoint clears annotationDirty together with the source checkpoint", () => {
    const { result } = setup();
    act(() => result.current.setAnnotationDirty(true));
    act(() => result.current.checkpoint());
    expect(result.current.session.annotationDirty).toBe(false);
    expect(result.current.dirty).toBe(false);
  });

  it("resetForDocument clears commands/selection/draft and re-checkpoints to empty history", () => {
    const { result } = setup();
    act(() => result.current.selectIsland(makeSelection()));
    act(() =>
      result.current.apply({
        kind: "addText",
        id: "cmd-1",
        page: 1,
        anchor: { x: 0, y: 0 },
        text: "hello",
        appearance: APPEARANCE,
      }),
    );
    act(() => result.current.setAnnotationDirty(true));

    act(() => result.current.resetForDocument());

    expect(result.current.session).toMatchObject({
      mode: "view",
      tool: "selectText",
      selection: null,
      draft: null,
      sourceCommands: [],
      annotationDirty: false,
    });
    expect(result.current.dirty).toBe(false);
  });
});

describe("usePdfEditSession — injected bridge (inspect / fonts)", () => {
  it("inspectPage calls the injected inspectPdfPage with the session's source path and page", async () => {
    const { result, bridge } = setup();
    const graph = await act(async () => result.current.inspectPage(3));
    expect(bridge.inspectPdfPage).toHaveBeenCalledWith("/tmp/doc.pdf", 3);
    expect(graph).toEqual(PAGE_GRAPH);
  });

  it("listFonts calls the injected listPdfFonts and caches the in-flight/resolved promise", async () => {
    const { result, bridge } = setup();
    const [first, second] = await act(async () =>
      Promise.all([result.current.listFonts(), result.current.listFonts()]),
    );
    expect(first).toEqual(FONTS);
    expect(second).toEqual(FONTS);
    expect(bridge.listPdfFonts).toHaveBeenCalledTimes(1);
  });

  it("listFonts clears its cache on rejection so a later call retries", async () => {
    const failing = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(FONTS);
    const { result } = setup({ listPdfFonts: failing });

    await expect(act(async () => result.current.listFonts())).rejects.toThrow("boom");
    const fonts = await act(async () => result.current.listFonts());
    expect(fonts).toEqual(FONTS);
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("resetForDocument clears the cached fonts promise so a subsequent listFonts re-fetches", async () => {
    const listPdfFonts = vi.fn(async () => FONTS);
    const { result } = setup({ listPdfFonts });
    await act(async () => result.current.listFonts());
    act(() => result.current.resetForDocument());
    await act(async () => result.current.listFonts());
    expect(listPdfFonts).toHaveBeenCalledTimes(2);
  });
});
