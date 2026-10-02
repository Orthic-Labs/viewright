// @vitest-environment jsdom
import { cleanup, renderHook, act } from "@testing-library/react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as pdfjs from "pdfjs-dist";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { usePdfEditSession } from "./usePdfEditSession";
import { usePdfPreviewRecompose } from "./usePdfPreviewRecompose";

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  recomposePdfPreview: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({ getDocument: mocks.getDocument }));
vi.mock("./pdfSave", () => ({ recomposePdfPreview: mocks.recomposePdfPreview }));
vi.mock("../../state/tauriBridge", () => ({ composePdfPreview: vi.fn() }));
vi.mock("../../state/diagnostics", () => ({ logError: mocks.logError }));

type PreviewTask = ReturnType<typeof pdfjs.getDocument>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function taskFor(promise: Promise<PDFDocumentProxy>): PreviewTask {
  const task = {
    promise,
    destroyed: false,
    destroy: vi.fn(async () => {
      task.destroyed = true;
    }),
  };
  return task as unknown as PreviewTask;
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function setup(path = "/tmp/document.pdf") {
  const listeners = new Set<() => void>();
  const onPublish = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const refs = {
    sourceShaRef: { current: "sha" },
    previewSeqRef: { current: 0 },
    previewLoadingTaskRef: { current: null as PreviewTask | null },
    previewDocRef: { current: null as PDFDocumentProxy | null },
    previewPagesRef: { current: new Set<number>() },
    renderedRef: { current: new Map<number, () => void>() },
    renderPageRef: { current: vi.fn(async () => undefined) },
  };
  const hook = renderHook(
    ({ documentPath }: { documentPath: string; revision: number }) =>
      usePdfPreviewRecompose({
        documentPath,
        editSession: {
          session: { sourceCommands: [] },
          onPublish,
        } as unknown as ReturnType<typeof usePdfEditSession>,
        ...refs,
      }),
    { initialProps: { documentPath: path, revision: 0 } },
  );
  return { ...hook, refs, publish: () => [...listeners].forEach((listener) => listener()) };
}

describe("usePdfPreviewRecompose lifecycle", () => {
  beforeEach(() => {
    mocks.getDocument.mockReset();
    mocks.recomposePdfPreview.mockReset();
    mocks.logError.mockReset();
    mocks.recomposePdfPreview.mockResolvedValue({
      candidateBytes: new Uint8Array([1]),
      affectedPages: [2],
    });
  });

  afterEach(cleanup);

  it("drops queued publishes after unmount", async () => {
    const harness = setup();
    harness.publish();
    harness.unmount();

    await act(flushMicrotasks);

    expect(mocks.recomposePdfPreview).not.toHaveBeenCalled();
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });

  it("destroys pending loads on unmount and ignores late resolution", async () => {
    const loading = deferred<PDFDocumentProxy>();
    const task = taskFor(loading.promise);
    mocks.getDocument.mockReturnValue(task);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);

    harness.unmount();
    expect(task.destroy).toHaveBeenCalledTimes(1);
    expect(harness.refs.previewLoadingTaskRef.current).toBeNull();
    expect(harness.refs.previewDocRef.current).toBeNull();

    loading.resolve({} as PDFDocumentProxy);
    await act(flushMicrotasks);
    expect(harness.refs.previewDocRef.current).toBeNull();
    expect(harness.refs.renderPageRef.current).not.toHaveBeenCalled();
  });

  it("waits for superseded task teardown before starting latest preview load", async () => {
    const firstLoading = deferred<PDFDocumentProxy>();
    let finishDestroy!: () => void;
    const destroyDone = new Promise<void>((resolve) => {
      finishDestroy = resolve;
    });
    const first = {
      promise: firstLoading.promise,
      destroyed: false,
      destroy: vi.fn(async () => {
        await destroyDone;
        first.destroyed = true;
      }),
    } as unknown as PreviewTask;
    const second = taskFor(Promise.resolve({} as PDFDocumentProxy));
    mocks.getDocument.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });

    await act(async () => {
      finishDestroy();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(2);
  });

  it("defers replacement when pending teardown exceeds its bound", async () => {
    const loading = deferred<PDFDocumentProxy>();
    const destroyNever = new Promise<void>(() => undefined);
    const first = {
      promise: loading.promise,
      destroyed: false,
      destroy: vi.fn(async () => destroyNever),
    } as unknown as PreviewTask;
    mocks.getDocument.mockReturnValue(first);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    await act(async () => {
      harness.publish();
      await new Promise((resolve) => setTimeout(resolve, 550));
    });

    expect(mocks.getDocument).toHaveBeenCalledTimes(1);
  });

  it("admits only one newer candidate while published teardown is pending", async () => {
    const destroyDone = deferred<void>();
    const first = taskFor(Promise.resolve({} as PDFDocumentProxy));
    first.destroy = vi.fn(async () => {
      await destroyDone.promise;
      first.destroyed = true;
    });
    const second = taskFor(Promise.resolve({} as PDFDocumentProxy));
    const third = taskFor(Promise.resolve({} as PDFDocumentProxy));
    mocks.getDocument
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(second)
      .mockReturnValueOnce(third);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(2);
    expect(first.destroy).toHaveBeenCalledTimes(1);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(2);

    await act(async () => {
      destroyDone.resolve();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(3);
  });

  it("invalidates pending loads on path change", async () => {
    const loading = deferred<PDFDocumentProxy>();
    const task = taskFor(loading.promise);
    mocks.getDocument.mockReturnValue(task);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);

    harness.rerender({ documentPath: "/tmp/next.pdf", revision: 1 });
    expect(task.destroy).toHaveBeenCalledTimes(1);
    loading.resolve({} as PDFDocumentProxy);
    await act(flushMicrotasks);
    expect(harness.refs.previewDocRef.current).toBeNull();
    expect(harness.refs.previewPagesRef.current).toEqual(new Set());
  });

  it("publishes successful documents, renders affected pages, and retires prior task", async () => {
    const first = taskFor(Promise.resolve({} as PDFDocumentProxy));
    const second = taskFor(Promise.resolve({} as PDFDocumentProxy));
    mocks.getDocument.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const harness = setup();
    const cancelRender = vi.fn();
    harness.refs.renderedRef.current.set(2, cancelRender);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(harness.refs.previewLoadingTaskRef.current).toBe(first);
    expect(harness.refs.previewPagesRef.current).toEqual(new Set([2]));
    expect(cancelRender).toHaveBeenCalledTimes(1);
    expect(harness.refs.renderPageRef.current).toHaveBeenCalledWith(2);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(harness.refs.previewLoadingTaskRef.current).toBe(second);
  });

  it("re-renders prior preview pages when undo removes final command", async () => {
    const first = taskFor(Promise.resolve({} as PDFDocumentProxy));
    const second = taskFor(Promise.resolve({} as PDFDocumentProxy));
    mocks.getDocument.mockReturnValueOnce(first).mockReturnValueOnce(second);
    mocks.recomposePdfPreview
      .mockResolvedValueOnce({ candidateBytes: new Uint8Array([1]), affectedPages: [2] })
      .mockResolvedValueOnce({ candidateBytes: new Uint8Array([2]), affectedPages: [] });
    const harness = setup();
    const cancelRender = vi.fn();
    harness.refs.renderedRef.current.set(2, cancelRender);

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    cancelRender.mockClear();
    harness.refs.renderPageRef.current.mockClear();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });

    expect(harness.refs.previewPagesRef.current).toEqual(new Set());
    expect(cancelRender).toHaveBeenCalledTimes(1);
    expect(harness.refs.renderPageRef.current).toHaveBeenCalledWith(2);
  });

  it("keeps published preview across new session object rerenders", async () => {
    const task = taskFor(Promise.resolve({} as PDFDocumentProxy));
    mocks.getDocument.mockReturnValue(task);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    harness.rerender({ documentPath: "/tmp/document.pdf", revision: 1 });

    expect(harness.refs.previewLoadingTaskRef.current).toBe(task);
    expect(harness.refs.previewDocRef.current).not.toBeNull();
    expect(task.destroy).not.toHaveBeenCalled();
  });

  it("keeps pending preview load across new session object rerenders", async () => {
    const loading = deferred<PDFDocumentProxy>();
    const task = taskFor(loading.promise);
    mocks.getDocument.mockReturnValue(task);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });
    harness.rerender({ documentPath: "/tmp/document.pdf", revision: 1 });
    expect(task.destroy).not.toHaveBeenCalled();

    loading.resolve({} as PDFDocumentProxy);
    await act(flushMicrotasks);
    expect(harness.refs.previewLoadingTaskRef.current).toBe(task);
  });

  it("destroys failed loading task and records active failure", async () => {
    const task = taskFor(Promise.reject(new Error("candidate failed")));
    mocks.getDocument.mockReturnValue(task);
    const harness = setup();

    await act(async () => {
      harness.publish();
      await flushMicrotasks();
    });

    expect(task.destroy).toHaveBeenCalledTimes(1);
    expect(mocks.logError).toHaveBeenCalledWith("pdf-editor:preview", "candidate failed");
    expect(harness.refs.previewLoadingTaskRef.current).toBeNull();
  });
});

it("invalidates queued publish before it can recompose", async () => {
  const harness = setup();
  harness.publish();
  act(() => harness.result.current.invalidatePreview());

  await act(flushMicrotasks);

  expect(mocks.recomposePdfPreview).not.toHaveBeenCalled();
  expect(harness.refs.previewSeqRef.current).toBe(1);
});

it("retires pending load on invalidate and ignores late resolution", async () => {
  const loading = deferred<PDFDocumentProxy>();
  const task = taskFor(loading.promise);
  mocks.getDocument.mockReturnValue(task);
  const harness = setup();

  await act(async () => {
    harness.publish();
    await flushMicrotasks();
  });
  expect(mocks.getDocument).toHaveBeenCalledTimes(1);

  act(() => harness.result.current.invalidatePreview());
  expect(task.destroy).toHaveBeenCalledTimes(1);
  expect(harness.refs.previewLoadingTaskRef.current).toBeNull();
  expect(harness.refs.previewDocRef.current).toBeNull();

  loading.resolve({} as PDFDocumentProxy);
  await act(flushMicrotasks);
  expect(harness.refs.renderPageRef.current).not.toHaveBeenCalled();
});

it("keeps published preview across save invalidation", async () => {
  const task = taskFor(Promise.resolve({} as PDFDocumentProxy));
  mocks.getDocument.mockReturnValue(task);
  const harness = setup();

  await act(async () => {
    harness.publish();
    await flushMicrotasks();
  });
  act(() => harness.result.current.invalidatePreview());

  expect(task.destroy).not.toHaveBeenCalled();
  expect(harness.refs.previewLoadingTaskRef.current).toBe(task);
  expect(harness.refs.previewDocRef.current).not.toBeNull();
  expect(harness.refs.previewSeqRef.current).toBe(2);
});
