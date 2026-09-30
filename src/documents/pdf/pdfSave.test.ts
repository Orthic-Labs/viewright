// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type {
  CommitPdfSave,
  ComposePdfPreview,
  PdfCommitResult,
  PdfDocumentRevision,
  PdfEditCommand,
  PreparePdfSave,
  PreparedPdfSave,
} from "./pdfEditModel";

// Isolated pdf.js render-verify (§10.2) must load a FRESH document from candidate bytes, never the
// active on-screen PDFDocumentProxy — mock pdf.js entirely so the render-verify tests exercise
// pdfSave.ts's own orchestration (open -> getPage -> render -> stream text -> destroy) without
// depending on a real worker/canvas backend.
const { mockPage, mockDoc, getDocument } = vi.hoisted(() => {
  const textStream = (text: string) => {
    let emitted = false;
    return {
      getReader: () => ({
        read: vi.fn(async () => {
          if (emitted) return { done: true as const, value: undefined };
          emitted = true;
          return { done: false as const, value: { items: [{ str: text }] } };
        }),
        releaseLock: vi.fn(),
      }),
    };
  };
  const mockPage = {
    getViewport: vi.fn(() => ({ width: 10, height: 10 })),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    streamTextContent: vi.fn(() => textStream("Hello world")),
  };
  const mockDoc = {
    getPage: vi.fn(async () => mockPage),
    // Kept on the doc too (rather than only on the loading task) so every existing
    // `mockDoc.destroy` assertion keeps working — production code disposes via the loading
    // task's own `destroy()` (`PDFDocumentProxy` has none in this pdfjs-dist version), and this
    // mock's task-level `destroy` below delegates to this same spy.
    destroy: vi.fn(async () => undefined),
  };
  const getDocument = vi.fn(() => ({
    promise: Promise.resolve(mockDoc),
    destroy: mockDoc.destroy,
  }));
  return { mockPage, mockDoc, getDocument };
});
vi.mock("pdfjs-dist", () => ({ getDocument, GlobalWorkerOptions: {} }));

// jsdom has no real canvas 2D backend (the optional native `canvas` package is not installed in
// this repo); stub just enough of CanvasRenderingContext2D for pdf.js's page.render({ canvasContext })
// call to receive a non-null context, matching how other pdf.js-rendering tests in this codebase
// work around the same jsdom gap.
HTMLCanvasElement.prototype.getContext = vi.fn(() => ({}) as unknown as RenderingContext) as never;

import {
  PdfCandidateVerificationError,
  prepareAndVerifyPdfSave,
  recomposePdfPreview,
  verifyPdfCandidate,
  type PdfSaveDeps,
  type PdfSaveInput,
} from "./pdfSave";

function makeCommand(id: string): PdfEditCommand {
  return {
    kind: "addText",
    id,
    page: 1,
    anchor: { x: 0, y: 0 },
    text: "hi",
    appearance: { fontId: "f", family: "F", sizePt: 12, color: { r: 0, g: 0, b: 0, alpha: 1 } },
  };
}

function makeRevision(): PdfDocumentRevision {
  return { documentSha256: "committed-sha", pageCount: 1, pages: [] };
}

function makePrepared(overrides: Partial<PreparedPdfSave> = {}): PreparedPdfSave {
  return {
    token: "token-1",
    candidateSha256: "candidate-sha",
    candidateBytes: new Uint8Array([1, 2, 3]),
    affectedPages: [1],
    expectedText: [],
    ...overrides,
  };
}

function makeInput(overrides: Partial<PdfSaveInput> = {}): PdfSaveInput {
  return {
    sourcePath: "/doc.pdf",
    expectedSourceSha256: "source-sha",
    annotationPdfBytes: new Uint8Array([9, 9]),
    sourceCommands: [makeCommand("c1")],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------------------------
// §9.4 recomposePdfPreview
// ---------------------------------------------------------------------------------------------

describe("recomposePdfPreview", () => {
  it("forwards sourcePath/expectedSourceSha256/sourceCommands to the injected bridge and returns its result", async () => {
    const composePdfPreview: ComposePdfPreview = vi.fn().mockResolvedValue({
      candidateBytes: new Uint8Array([1]),
      affectedPages: [1, 2],
    });
    const commands = [makeCommand("c1"), makeCommand("c2")];

    const result = await recomposePdfPreview(
      { composePdfPreview },
      "/doc.pdf",
      "sha-abc",
      commands,
    );

    expect(composePdfPreview).toHaveBeenCalledWith({
      sourcePath: "/doc.pdf",
      expectedSourceSha256: "sha-abc",
      sourceCommands: commands,
    });
    expect(result).toEqual({ candidateBytes: new Uint8Array([1]), affectedPages: [1, 2] });
  });

  it("propagates a rejection from the injected bridge (e.g. StaleSource) without swallowing it", async () => {
    const composePdfPreview: ComposePdfPreview = vi
      .fn()
      .mockRejectedValue({ code: "stale_source", message: "PDF changed since edit started" });

    await expect(
      recomposePdfPreview({ composePdfPreview }, "/doc.pdf", "sha-abc", []),
    ).rejects.toEqual({ code: "stale_source", message: "PDF changed since edit started" });
  });
});

it("sends only latest replacement for unchanged source to preview & save, retaining undo history", async () => {
  const original: Extract<PdfEditCommand, { kind: "replaceSourceText" }> = {
    kind: "replaceSourceText",
    id: "overflow",
    locator: { documentSha256: "sha", page: 1, islandDigest: "island", spans: [] },
    before: {
      text: "ORIGINAL",
      appearance: { fontId: "f", family: "F", sizePt: 12, color: { r: 0, g: 0, b: 0, alpha: 1 } },
    },
    after: {
      text: "OVERFLOWING REPLACEMENT",
      appearance: { fontId: "f", family: "F", sizePt: 12, color: { r: 0, g: 0, b: 0, alpha: 1 } },
    },
    availableBounds: { x: 0, y: 0, width: 50, height: 12 },
  };
  const corrected = { ...original, id: "corrected", after: { ...original.after, text: "SHORT" } };
  const sibling = {
    ...original,
    id: "sibling",
    locator: { ...original.locator, islandDigest: "sibling" },
  };
  const history = [original, sibling, corrected];
  const composePdfPreview = vi
    .fn()
    .mockResolvedValue({ candidateBytes: new Uint8Array([1]), affectedPages: [1] });
  const preparePdfSave = vi.fn().mockResolvedValue(makePrepared());
  await recomposePdfPreview({ composePdfPreview }, "/doc.pdf", "sha", history);
  await prepareAndVerifyPdfSave(
    { preparePdfSave, commitPdfSave: vi.fn(), verifyCandidate: vi.fn() },
    makeInput({ sourceCommands: history }),
  );
  expect(composePdfPreview.mock.calls[0]?.[0].sourceCommands).toEqual([sibling, corrected]);
  expect(preparePdfSave.mock.calls[0]?.[0].sourceCommands).toEqual([sibling, corrected]);
  expect(history).toEqual([original, sibling, corrected]);
  // Undo removes correction, exposing prior command again; distinct revisions stay distinct.
  await recomposePdfPreview({ composePdfPreview }, "/doc.pdf", "sha", history.slice(0, -1));
  expect(composePdfPreview.mock.calls[1]?.[0].sourceCommands).toEqual([original, sibling]);
  const revised = { ...corrected, locator: { ...corrected.locator, documentSha256: "next-sha" } };
  await recomposePdfPreview({ composePdfPreview }, "/doc.pdf", "sha", [original, revised]);
  expect(composePdfPreview.mock.calls[2]?.[0].sourceCommands).toEqual([original, revised]);
});

// ---------------------------------------------------------------------------------------------
// §10 prepareAndVerifyPdfSave — success, verification-failure, stale-token paths
// ---------------------------------------------------------------------------------------------

describe("prepareAndVerifyPdfSave", () => {
  it("success: prepares, verifies the candidate, and commit() calls commitPdfSave with the token", async () => {
    const prepared = makePrepared();
    const preparePdfSave: PreparePdfSave = vi.fn().mockResolvedValue(prepared);
    const commitResult: PdfCommitResult = {
      committedPath: "/doc.pdf",
      committedSha256: "candidate-sha",
      affectedPages: [1],
      revision: makeRevision(),
    };
    const commitPdfSave: CommitPdfSave = vi.fn().mockResolvedValue(commitResult);
    const verifyCandidate = vi.fn().mockResolvedValue(undefined);

    const deps: PdfSaveDeps = { preparePdfSave, commitPdfSave, verifyCandidate };
    const input = makeInput();

    const plan = await prepareAndVerifyPdfSave(deps, input);

    expect(preparePdfSave).toHaveBeenCalledWith({
      sourcePath: input.sourcePath,
      expectedSourceSha256: input.expectedSourceSha256,
      annotationPdfBytes: input.annotationPdfBytes,
      sourceCommands: input.sourceCommands,
    });
    expect(verifyCandidate).toHaveBeenCalledWith({
      bytes: prepared.candidateBytes,
      pages: prepared.affectedPages,
      expectedText: prepared.expectedText,
    });
    // Not committed yet — the two-phase contract keeps commit lazy and separate from prepare/verify.
    expect(commitPdfSave).not.toHaveBeenCalled();

    const result = await plan.commit("/save-as-target.pdf");
    expect(commitPdfSave).toHaveBeenCalledWith(prepared.token, "/save-as-target.pdf");
    expect(result).toBe(commitResult);

    // didCommit is a documented no-op seam for the generic saver to call; it must not throw.
    await expect(plan.didCommit(commitResult)).resolves.toBeUndefined();
  });

  it("verification-failure: rejects before commit is ever attempted, and never calls commitPdfSave", async () => {
    const prepared = makePrepared();
    const preparePdfSave: PreparePdfSave = vi.fn().mockResolvedValue(prepared);
    const commitPdfSave: CommitPdfSave = vi.fn().mockResolvedValue({} as PdfCommitResult);
    const verifyCandidate = vi
      .fn()
      .mockRejectedValue(new PdfCandidateVerificationError("candidate page failed to render", 1));

    const deps: PdfSaveDeps = { preparePdfSave, commitPdfSave, verifyCandidate };

    await expect(prepareAndVerifyPdfSave(deps, makeInput())).rejects.toThrow(
      "candidate page failed to render",
    );
    expect(commitPdfSave).not.toHaveBeenCalled();
  });

  it("stale-token path: a write_conflict/stale_source rejection from commitPdfSave surfaces unwrapped, and a second commit() call is refused without re-invoking commitPdfSave", async () => {
    const prepared = makePrepared();
    const preparePdfSave: PreparePdfSave = vi.fn().mockResolvedValue(prepared);
    const staleError = { code: "write_conflict", message: "target changed before save" };
    const commitPdfSave: CommitPdfSave = vi.fn().mockRejectedValue(staleError);
    const verifyCandidate = vi.fn().mockResolvedValue(undefined);

    const deps: PdfSaveDeps = { preparePdfSave, commitPdfSave, verifyCandidate };
    const plan = await prepareAndVerifyPdfSave(deps, makeInput());

    await expect(plan.commit()).rejects.toEqual(staleError);
    expect(commitPdfSave).toHaveBeenCalledTimes(1);

    // The token is single-use (§10.3): calling commit() again must not re-invoke commitPdfSave —
    // this module does not retry/re-prepare on its own.
    await expect(plan.commit()).rejects.toThrow(/already used/i);
    expect(commitPdfSave).toHaveBeenCalledTimes(1);
  });

  it("uses the default verifyPdfCandidate (isolated pdf.js) when verifyCandidate is not injected, and never touches the active document", async () => {
    getDocument.mockClear();
    mockDoc.getPage.mockClear();
    mockDoc.destroy.mockClear();

    const prepared = makePrepared();
    const preparePdfSave: PreparePdfSave = vi.fn().mockResolvedValue(prepared);
    const commitResult: PdfCommitResult = {
      committedPath: "/doc.pdf",
      committedSha256: "candidate-sha",
      affectedPages: [1],
      revision: makeRevision(),
    };
    const commitPdfSave: CommitPdfSave = vi.fn().mockResolvedValue(commitResult);

    const deps: PdfSaveDeps = { preparePdfSave, commitPdfSave };
    const plan = await prepareAndVerifyPdfSave(deps, makeInput());

    // A fresh document was opened from the candidate bytes (isolated pdf.js, §10.2) and disposed —
    // never the active on-screen PDFDocumentProxy, which this module never imports or references.
    expect(getDocument).toHaveBeenCalledWith({
      data: expect.any(Uint8Array),
      wasmUrl: "/pdfjs/",
    });
    expect(mockDoc.getPage).toHaveBeenCalledWith(1);
    expect(mockDoc.destroy).toHaveBeenCalledTimes(1);

    await plan.commit();
    expect(commitPdfSave).toHaveBeenCalledWith(prepared.token, undefined);
  });
});

// ---------------------------------------------------------------------------------------------
// §10.2 verifyPdfCandidate — direct coverage of the isolated pdf.js render-verify step
// ---------------------------------------------------------------------------------------------

describe("verifyPdfCandidate", () => {
  it("resolves when every expected-text check is found in the extracted page text, and disposes the isolated document", async () => {
    mockDoc.destroy.mockClear();
    mockPage.streamTextContent.mockReturnValueOnce({
      getReader: () => {
        let emitted = false;
        return {
          read: vi.fn(async () => {
            if (emitted) return { done: true as const, value: undefined };
            emitted = true;
            return { done: false as const, value: { items: [{ str: "Hello world" }] } };
          }),
          releaseLock: vi.fn(),
        };
      },
    });

    await expect(
      verifyPdfCandidate({
        bytes: new Uint8Array([1]),
        pages: [1],
        expectedText: [{ page: 1, islandId: "island-1", expectedText: "Hello" }],
      }),
    ).resolves.toBeUndefined();
    expect(mockDoc.destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects with PdfCandidateVerificationError (page-scoped) when expected text is missing after render, and still disposes the document", async () => {
    mockDoc.destroy.mockClear();
    mockPage.streamTextContent.mockReturnValueOnce({
      getReader: () => {
        let emitted = false;
        return {
          read: vi.fn(async () => {
            if (emitted) return { done: true as const, value: undefined };
            emitted = true;
            return {
              done: false as const,
              value: { items: [{ str: "Something else entirely" }] },
            };
          }),
          releaseLock: vi.fn(),
        };
      },
    });

    const failure = verifyPdfCandidate({
      bytes: new Uint8Array([1]),
      pages: [1],
      expectedText: [{ page: 1, islandId: "island-1", expectedText: "Hello" }],
    });

    await expect(failure).rejects.toBeInstanceOf(PdfCandidateVerificationError);
    await expect(failure).rejects.toMatchObject({ page: 1 });
    expect(mockDoc.destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects with PdfCandidateVerificationError when the page fails to render, and still disposes the document", async () => {
    mockDoc.destroy.mockClear();
    mockPage.render.mockReturnValueOnce({ promise: Promise.reject(new Error("boom")) });

    await expect(
      verifyPdfCandidate({ bytes: new Uint8Array([1]), pages: [1], expectedText: [] }),
    ).rejects.toThrow("boom");
    expect(mockDoc.destroy).toHaveBeenCalledTimes(1);
  });
});
