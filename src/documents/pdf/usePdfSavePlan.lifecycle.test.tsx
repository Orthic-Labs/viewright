// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePdfSavePlan } from "./usePdfSavePlan";
import { usePdfEditSession } from "./usePdfEditSession";

const mocks = vi.hoisted(() => ({
  prepareAndVerify: vi.fn(),
  qaReloadPdfBytes: vi.fn(),
  getDocument: vi.fn(),
  logError: vi.fn(),
  logEvent: vi.fn(),
}));

vi.mock("pdfjs-dist", async (importOriginal) => ({
  ...(await importOriginal<typeof import("pdfjs-dist")>()),
  getDocument: mocks.getDocument,
}));
vi.mock("./pdfSave", () => ({ prepareAndVerifyPdfSave: mocks.prepareAndVerify }));
vi.mock("../../state/tauriBridge", () => ({
  preparePdfSave: vi.fn(),
  commitPdfSave: vi.fn(),
  qaReloadPdfBytes: mocks.qaReloadPdfBytes,
}));
vi.mock("../../state/diagnostics", () => ({ logError: mocks.logError, logEvent: mocks.logEvent }));
vi.mock("../../state/errors", () => ({ errorMessage: (error: unknown) => String(error) }));

function taskFor(result: Promise<unknown>) {
  const task = { promise: result, destroyed: false, destroy: vi.fn(async () => undefined) };
  return task;
}

function setup({ dirty = false, checkpointed = true, setSaveLocked = vi.fn() } = {}) {
  const sourceCommand = {
    kind: "addText" as const,
    id: "saved-command",
    page: 1,
    anchor: { x: 10, y: 10 },
    text: "saved",
    appearance: {
      fontId: "Helvetica",
      family: "Helvetica",
      sizePt: 10,
      color: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  };
  const editSession = {
    session: { sourceCommands: [sourceCommand] },
    resetForDocument: vi.fn(),
    checkpoint: vi.fn(),
    inspectPage: vi.fn(),
  };
  const pdfEditor = {
    dirty,
    saveBytes: vi.fn(async () => new Uint8Array([1, 2])),
    checkpointAnnotationSave: vi.fn(() => checkpointed),
    annotationStateToken: vi.fn(() => "annotation-token"),
    serializedAnnotationStateToken: vi.fn(() => "annotation-token"),
  };
  const refs = {
    pageGraphsRef: { current: new Map() },
    sourceShaRef: { current: "old-sha" },
    visibleRef: { current: new Set<number>() },
    renderedRef: { current: new Map() },
    renderPageRef: { current: vi.fn(async () => undefined) },
    previewSeqRef: { current: 0 },
    previewLoadingTaskRef: { current: null as ReturnType<typeof taskFor> | null },
    previewDocRef: { current: null as unknown },
    previewPagesRef: { current: new Set<number>() },
    pendingReloadRerenderPagesRef: { current: null },
  };
  let buildSavePlan: (() => Promise<any>) | null = null;
  const replaceDocument = vi.fn();
  const hook = renderHook(() =>
    usePdfSavePlan({
      documentPath: "/tmp/doc.pdf",
      url: "viewright-stream://pdf-token",
      editSession: editSession as any,
      pdfEditor: pdfEditor as any,
      handleCommitDraft: vi.fn(() => null),
      ...refs,
      replaceDocument,
      registerPdfSavePlan: (fn) => {
        buildSavePlan = fn;
      },
      setSaveLocked,
    }),
  );
  return {
    hook,
    editSession,
    pdfEditor,
    refs,
    replaceDocument,
    setSaveLocked,
    getPlan: () => buildSavePlan!(),
  };
}

describe("usePdfSavePlan commit lifecycle", () => {
  it("commits one command from a live source draft", async () => {
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit: vi.fn(async () => ({ revision: { documentSha256: "new-sha" } })),
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    mocks.getDocument.mockReturnValueOnce(taskFor(Promise.resolve({ fresh: true })));
    const edit = renderHook(() =>
      usePdfEditSession({
        bridge: {
          inspectPdfPage: vi.fn(async () => ({
            documentSha256: "old-sha",
            page: 1,
            mediaBox: [0, 0, 612, 792],
            cropBox: [0, 0, 612, 792],
            rotation: 0,
            islands: [],
          })),
          listPdfFonts: vi.fn(async () => []),
        },
        sourcePath: "/tmp/doc.pdf",
      }),
    );
    act(() => {
      edit.result.current.startAddTextDraft({
        id: "draft-command",
        page: 1,
        anchor: { x: 20, y: 20 },
        rect: [20, 10, 120, 30],
        appearance: {
          fontId: "Helvetica",
          family: "Helvetica",
          sizePt: 10,
          color: { r: 0, g: 0, b: 0, alpha: 1 },
        },
      });
      edit.result.current.updateDraftText("draft text");
    });
    const editSession = edit.result.current;
    let buildSavePlan: (() => Promise<any>) | null = null;
    const replaceDocument = vi.fn();
    const pdfEditor = {
      dirty: false,
      saveBytes: vi.fn(async () => new Uint8Array([0])),
      checkpointAnnotationSave: vi.fn(() => true),
      annotationStateToken: vi.fn(() => "annotation-token"),
      serializedAnnotationStateToken: vi.fn(() => "annotation-token"),
    };
    const refs = {
      pageGraphsRef: { current: new Map() },
      sourceShaRef: { current: "old-sha" },
      visibleRef: { current: new Set<number>() },
      renderedRef: { current: new Map() },
      renderPageRef: { current: vi.fn(async () => undefined) },
      previewLoadingTaskRef: { current: null as ReturnType<typeof taskFor> | null },
      previewDocRef: { current: null as unknown },
      previewPagesRef: { current: new Set<number>() },
      pendingReloadRerenderPagesRef: { current: null },
    };
    renderHook(() =>
      usePdfSavePlan({
        documentPath: "/tmp/doc.pdf",
        url: "viewright-stream://pdf-token",
        editSession,
        pdfEditor: pdfEditor as any,
        handleCommitDraft: editSession.commitDraft,
        ...refs,
        replaceDocument,
        registerPdfSavePlan: (fn) => {
          buildSavePlan = fn;
        },
      }),
    );

    const plan = await buildSavePlan!();
    expect(edit.result.current.sessionRef.current.sourceCommands).toHaveLength(1);
    expect(edit.result.current.sessionRef.current.draft).toBeNull();
    await act(async () => {
      await plan.commit();
    });
    expect(replaceDocument).toHaveBeenCalledOnce();
    expect(edit.result.current.sessionRef.current.sourceCommands).toHaveLength(0);
  });

  it("reloads committed bytes and checkpoints annotations", async () => {
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit: vi.fn(async () => ({ revision: { documentSha256: "new-sha" } })),
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    const fresh = taskFor(Promise.resolve({ fresh: true }));
    mocks.getDocument.mockReturnValueOnce(fresh);
    const state = setup({ dirty: true });

    const plan = await state.getPlan();
    await act(async () => {
      await plan.commit();
    });

    expect(state.pdfEditor.checkpointAnnotationSave).toHaveBeenCalledTimes(2);
    expect(state.editSession.resetForDocument).toHaveBeenCalledOnce();
    expect(state.replaceDocument).toHaveBeenCalledWith({ fresh: true }, fresh);
    expect(state.refs.sourceShaRef.current).toBe("new-sha");
  });

  it("uses pdf.js serialization token after expected editor normalization", async () => {
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit: vi.fn(async () => ({ revision: { documentSha256: "new-sha" } })),
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    mocks.getDocument.mockReturnValueOnce(taskFor(Promise.resolve({ fresh: true })));
    const state = setup({ dirty: true });
    let token = "before-serialization";
    state.pdfEditor.annotationStateToken.mockImplementation(() => token);
    state.pdfEditor.saveBytes.mockImplementation(async () => {
      token = "after-serialization";
      return new Uint8Array([1, 2]);
    });
    state.pdfEditor.serializedAnnotationStateToken.mockReturnValue("after-serialization");

    const plan = await state.getPlan();
    await act(async () => {
      await plan.commit();
    });

    expect(state.replaceDocument).toHaveBeenCalledOnce();
    expect(state.pdfEditor.checkpointAnnotationSave).toHaveBeenCalled();
  });

  it("rejects an annotation mutation that lands while serialization is pending", async () => {
    const commit = vi.fn(async () => ({ revision: { documentSha256: "new-sha" } }));
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit,
      didCommit: vi.fn(async () => undefined),
    });
    const state = setup({ dirty: true });
    let token = "before-serialization";
    let finishSerialization!: () => void;
    state.pdfEditor.annotationStateToken.mockImplementation(() => token);
    state.pdfEditor.saveBytes.mockImplementation(
      () =>
        new Promise<Uint8Array>((resolve) => {
          token = "newer-edit";
          finishSerialization = () => resolve(new Uint8Array([1, 2]));
        }),
    );
    state.pdfEditor.serializedAnnotationStateToken.mockReturnValue("serialized-snapshot");

    const planPromise = state.getPlan();
    await Promise.resolve();
    finishSerialization();
    const plan = await planPromise;

    await expect(plan.commit()).rejects.toThrow(/changed while save was preparing/);
    expect(commit).not.toHaveBeenCalled();
  });

  it("fails closed after committed disk bytes cannot reload", async () => {
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit: vi.fn(async () => ({ revision: { documentSha256: "new-sha" } })),
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    let rejectReload!: (error: unknown) => void;
    const reloadPromise = new Promise((_, reject) => {
      rejectReload = reject;
    });
    mocks.getDocument.mockReturnValueOnce(taskFor(reloadPromise));
    const state = setup();

    const plan = await state.getPlan();
    const commitPromise = plan.commit();
    rejectReload(new Error("reload failed"));
    await act(async () => {
      await commitPromise;
    });
    await expect(state.getPlan()).rejects.toThrow(/reload is required/);
    expect(state.editSession.resetForDocument).toHaveBeenCalledOnce();
    expect(mocks.logError).toHaveBeenCalledWith(
      "pdf-editor:reload-required",
      expect.stringContaining("reopen"),
    );
  });

  it("keeps save lock across prepare, commit, & reload", async () => {
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit: vi.fn(async () => ({ revision: { documentSha256: "new-sha" } })),
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    const fresh = taskFor(Promise.resolve({ fresh: true }));
    mocks.getDocument.mockReturnValueOnce(fresh);
    const setSaveLocked = vi.fn();
    const state = setup({ setSaveLocked });

    const plan = await state.getPlan();
    expect(setSaveLocked).toHaveBeenCalledWith(true);
    await act(async () => {
      await plan.commit();
    });

    const calls = setSaveLocked.mock.calls.map(([locked]) => locked);
    expect(calls[0]).toBe(true);
    expect(calls.at(-1)).toBe(false);
    expect(calls.slice(0, -1).every(Boolean)).toBe(true);
  });

  it("rejects a plan when source edits change before commit", async () => {
    const commit = vi.fn(async () => ({ revision: { documentSha256: "new-sha" } }));
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit,
      didCommit: vi.fn(async () => undefined),
    });
    const state = setup();
    const plan = await state.getPlan();
    state.editSession.session.sourceCommands = [
      { ...state.editSession.session.sourceCommands[0], id: "changed-before-commit" },
    ];

    await expect(plan.commit()).rejects.toThrow(/changed while save was preparing/);
    expect(commit).not.toHaveBeenCalled();
    expect(state.editSession.resetForDocument).not.toHaveBeenCalled();
  });

  it("keeps newer source edits instead of replacing their document", async () => {
    let resolveCommit!: (result: { revision: { documentSha256: string } }) => void;
    const commit = vi.fn(
      () =>
        new Promise<{ revision: { documentSha256: string } }>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit,
      didCommit: vi.fn(async () => undefined),
    });
    const state = setup();
    const plan = await state.getPlan();
    const commitPromise = plan.commit();
    await Promise.resolve();
    state.editSession.session.sourceCommands = [
      { ...state.editSession.session.sourceCommands[0], id: "newer-command" },
    ];
    resolveCommit({ revision: { documentSha256: "new-sha" } });

    let committedResult: Awaited<typeof commitPromise>;
    await act(async () => {
      committedResult = await commitPromise;
    });

    expect(commit).toHaveBeenCalledOnce();
    expect(committedResult!.preservedUnsavedEdits).toBe(true);
    expect(state.editSession.resetForDocument).not.toHaveBeenCalled();
    expect(state.replaceDocument).not.toHaveBeenCalled();
    await expect(state.getPlan()).rejects.toThrow(/reopen document/);
  });

  it("keeps newer annotation edits instead of replacing their document", async () => {
    let resolveCommit!: (result: { revision: { documentSha256: string } }) => void;
    const commit = vi.fn(
      () =>
        new Promise<{ revision: { documentSha256: string } }>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    mocks.prepareAndVerify.mockResolvedValueOnce({
      commit,
      didCommit: vi.fn(async () => undefined),
    });
    mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
    const state = setup({ dirty: true, checkpointed: false });
    const plan = await state.getPlan();
    const commitPromise = plan.commit();
    await Promise.resolve();
    state.pdfEditor.annotationStateToken.mockReturnValue("newer-annotation-token");
    resolveCommit({ revision: { documentSha256: "new-sha" } });

    await act(async () => {
      await commitPromise;
    });

    expect(commit).toHaveBeenCalledOnce();
    expect(state.editSession.resetForDocument).not.toHaveBeenCalled();
    expect(state.replaceDocument).not.toHaveBeenCalled();
    await expect(state.getPlan()).rejects.toThrow(/reopen document/);
  });
});

it("keeps annotation added after a clean save snapshot", async () => {
  let resolveCommit!: (result: { revision: { documentSha256: string } }) => void;
  const commit = vi.fn(
    () =>
      new Promise<{ revision: { documentSha256: string } }>((resolve) => {
        resolveCommit = resolve;
      }),
  );
  mocks.prepareAndVerify.mockResolvedValueOnce({
    commit,
    didCommit: vi.fn(async () => undefined),
  });
  mocks.qaReloadPdfBytes.mockResolvedValueOnce(null);
  const state = setup({ dirty: false });
  let annotationChanged = false;
  state.pdfEditor.annotationStateToken.mockImplementation(() =>
    annotationChanged ? "newer-annotation-token" : "clean-token",
  );

  const plan = await state.getPlan();
  const commitPromise = plan.commit();
  await Promise.resolve();
  annotationChanged = true;
  resolveCommit({ revision: { documentSha256: "new-sha" } });
  await act(async () => {
    await commitPromise;
  });

  expect(state.editSession.resetForDocument).not.toHaveBeenCalled();
  expect(state.replaceDocument).not.toHaveBeenCalled();
  await expect(state.getPlan()).rejects.toThrow(/reopen document/);
});
