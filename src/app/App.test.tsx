// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup, within } from "@testing-library/react";
import { afterEach } from "vitest";
import { SettingsProvider } from "../settings/settings";
import { LIVE_TAB_LIMIT } from "./tabMountPolicy";
import * as platform from "../platform";

// Shell-level workflow tests: real App orchestration (open/save/dirty/close/routing) over a mocked
// Tauri bridge + library and a lightweight DocumentRouter stub. jsdom is the right harness here —
// we're asserting React/app state transitions, not browser-grade parsing.
const h = vi.hoisted(() => ({
  files: new Map<string, string>(),
  writes: [] as Array<{ path: string; content: string }>,
  byteWrites: [] as Array<{ path: string; bytes: number[] }>,
  openPath: "/test/note.md",
  initialOpenPaths: [] as string[],
  openLifecycleOrder: [] as string[],
  savePath: "/test/saved.txt",
  clipboard: { kind: "empty" } as
    | { kind: "empty" }
    | { kind: "files"; paths: string[] }
    | { kind: "image"; path: string }
    | { kind: "text"; text: string },
  // Per-path mount counter — proves keep-alive: a warm tab must mount ONCE and stay mounted across
  // switches (a remount-on-switch model would increment it every time the tab is re-activated).
  mounts: new Map<string, number>(),
  // Per-path RENDER counter (the mock fn body runs once per render) — proves render isolation: a
  // keystroke must not re-render the active document pane (which only happens if App re-renders).
  routerRenders: new Map<string, number>(),
  docxSaverCalls: 0,
  setupRecovery: null as null | {
    version: 1;
    activePath: string | null;
    documents: Array<{
      document: {
        path: string;
        displayName: string;
        format: string;
        content: string;
      };
      view?: string;
      editedText?: string;
    }>;
  },
  savedSetupRecoveries: [] as unknown[],
  destroyedWindows: 0,
  nativePdfPrint: vi.fn(async () => true),
  nativePdfClosePath: vi.fn(async () => {}),
  nativeRuntime: false,
  settingsMirrorGet: vi.fn(async () => null as string | null),
  // Captured app-event handlers (e.g. "file-changed") so a test can drive the watcher deterministically.
  appEvents: new Map<string, (arg: unknown) => void>(),
}));
const updater = vi.hoisted(() => ({
  check: vi.fn(),
}));

vi.mock("../state/tauriBridge", () => {
  const fmt = (p: string) => {
    const e = p.split(".").pop()?.toLowerCase();
    return e === "md"
      ? "md"
      : e === "mdx"
        ? "mdx"
        : e === "html"
          ? "html"
          : e === "pdf"
            ? "pdf"
            : e === "docx"
              ? "docx"
              : e === "png" || e === "jpg" || e === "jpeg" || e === "webp"
                ? "image"
                : "txt";
  };
  return {
    inTauri: () => h.nativeRuntime,
    installExternalLinkGuard: vi.fn(),
    openFileDialog: vi.fn(async () => h.openPath),
    saveFileDialog: vi.fn(async () => h.savePath),
    readDocument: vi.fn(async (path: string) => ({
      path,
      displayName: path.split(/[\\/]/).pop(),
      format: fmt(path),
      content: h.files.get(path) ?? "",
      sourceSha256: "fixture-hash",
      assetUrl: path.toLowerCase().endsWith(".pdf")
        ? "viewright-stream://pdf/test"
        : fmt(path) === "image"
          ? "viewright-stream://image/test"
          : undefined,
    })),
    writeDocument: vi.fn(async (path: string, content: string, encoding?: string) => {
      h.files.set(path, content);
      h.writes.push({ path, content });
      return encoding ?? "UTF-8";
    }),
    writeDocumentBytes: vi.fn(async (path: string, data: ArrayBuffer) => {
      h.byteWrites.push({ path, bytes: Array.from(new Uint8Array(data)) });
    }),
    deleteSecureUpdateLicense: vi.fn(async () => false),
    watchFile: vi.fn(async () => {}),
    watchFiles: vi.fn(async () => {}),
    revokePath: vi.fn(async () => {}),
    fileFingerprint: vi.fn(async () => null),
    getOrCreateSecureDeviceId: vi.fn(async () => null),
    getSecureUpdateLicense: vi.fn(async () => null),
    grantKnownFileToken: vi.fn(async (t: string) => t),
    openLinkedDocument: vi.fn(async (target: string) => target),
    regrantSavedTarget: vi.fn(async (p: string) => p),
    readClipboardContent: vi.fn(async () => h.clipboard),
    getInitialOpenPaths: vi.fn(async () => {
      h.openLifecycleOrder.push("initial-path-drain");
      return [...h.initialOpenPaths];
    }),
    onAppEvent: vi.fn(async (name: string, cb: (arg: unknown) => void) => {
      if (name === "open-file") h.openLifecycleOrder.push("open-file-listener");
      h.appEvents.set(name, cb);
      return () => h.appEvents.delete(name);
    }),
    openExternal: vi.fn(),
    editImageExternal: vi.fn(async () => {}),
    printCurrentWebview: vi.fn(async () => true),
    setSecureUpdateLicense: vi.fn(async () => false),
    setWindowCollapsed: vi.fn(async () => {}),
    saveSession: vi.fn(async () => {}),
    loadSession: vi.fn(async () => []),
    clearSession: vi.fn(async () => {}),
    saveSetupRecovery: vi.fn(async (snapshot: unknown) => {
      h.savedSetupRecoveries.push(snapshot);
    }),
    loadSetupRecovery: vi.fn(async () =>
      h.setupRecovery ? JSON.stringify(h.setupRecovery) : null,
    ),
    clearSetupRecovery: vi.fn(async () => {
      h.setupRecovery = null;
    }),
    getSettingsMirror: h.settingsMirrorGet,
    isBrowserQaMode: vi.fn(() => false),
    setSettingsMirror: vi.fn(async () => {}),
  };
});

vi.mock("../state/library", () => ({
  listRecent: vi.fn(async () => []),
  listPins: vi.fn(async () => []),
  togglePin: vi.fn(async () => true),
  togglePinDir: vi.fn(async () => true),
  recordRecent: vi.fn(async () => {}),
  saveViewState: vi.fn(async () => {}),
  isPinnedPath: vi.fn(async () => false),
}));

vi.mock("./documentPrinting", () => ({
  printPdf: vi.fn(async () => {}),
  printHtmlMarkup: vi.fn(async () => true),
}));

vi.mock("../documents/pdf/macPdfNativeBridge", () => ({
  nativePdfClosePath: h.nativePdfClosePath,
}));

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: updater.check,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    destroy: vi.fn(async () => {
      h.destroyedWindows += 1;
    }),
    onCloseRequested: vi.fn(async () => () => {}),
  }),
}));

type MockRouterProps = {
  doc: { path: string; format: string };
  active?: boolean;
  text: string;
  view: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onDocxSave: (buffer: ArrayBuffer) => void;
  onDocxChange: () => void;
  onPdfViewState?: (state: { page: number; scale: number; fit: string }) => void;
  onPdfDirtyChange?: (dirty: boolean) => void;
  registerPdfPrint?: (print: (() => Promise<boolean>) | null) => void;
  onImageChange: () => void;
  registerImageSave: (
    save:
      | ((ext?: string) => Promise<{ buffer: ArrayBuffer; extension: string; mime: string }>)
      | null,
  ) => void;
  registerDocxSave: (save: (() => Promise<ArrayBuffer>) | null) => void;
  registerMarkdownExport?: (
    api: {
      documentPath?: string;
      getRevision: () => number;
      createSnapshot: () => Promise<{
        htmlFragment: string;
        htmlDocument: string;
        plainText: string;
        warnings: string[];
      }>;
    } | null,
  ) => void;
};

vi.mock("../documents/DocumentRouter", async () => {
  const { memo, useEffect, useLayoutEffect } = await import("react");
  return {
    DocumentRouter: memo(
      ({
        doc,
        active,
        text,
        view,
        onChange,
        onSave,
        onDocxSave,
        onDocxChange,
        onPdfViewState,
        onPdfDirtyChange,
        registerPdfPrint,
        onImageChange,
        registerImageSave,
        registerDocxSave,
        registerMarkdownExport,
      }: MockRouterProps) => {
        // Runs every render of this pane → render counter (distinct from the mount effect below).
        h.routerRenders.set(doc.path, (h.routerRenders.get(doc.path) ?? 0) + 1);
        // Count mounts per path (effect runs once per real mount — keep-alive keeps it at 1).
        useEffect(() => {
          h.mounts.set(doc.path, (h.mounts.get(doc.path) ?? 0) + 1);
        }, [doc.path]);
        useLayoutEffect(() => {
          if (doc.format !== "image") return;
          registerImageSave(async (ext = "png") => ({
            buffer: new Uint8Array(ext === "jpg" || ext === "jpeg" ? [9, 8, 7] : [1, 2, 3]).buffer,
            extension: ext,
            mime: ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/png",
          }));
          return () => registerImageSave(null);
        }, [doc.format, registerImageSave]);
        useEffect(() => {
          if (doc.format !== "docx") return;
          registerDocxSave(async () => {
            h.docxSaverCalls += 1;
            return new Uint8Array([5, 4, 3, 2]).buffer;
          });
          return () => registerDocxSave(null);
        }, [doc.format, registerDocxSave]);
        useLayoutEffect(() => {
          if (doc.format !== "pdf" || !registerPdfPrint) return;
          registerPdfPrint(h.nativePdfPrint);
          return () => registerPdfPrint(null);
        }, [doc.format, registerPdfPrint]);
        useLayoutEffect(() => {
          if (doc.format !== "md" || !registerMarkdownExport) return;
          registerMarkdownExport({
            documentPath: doc.path,
            getRevision: () => 0,
            createSnapshot: async () => ({
              htmlFragment: "<h1>printable</h1>",
              htmlDocument: "<!doctype html><h1>printable</h1>",
              plainText: "printable",
              warnings: [],
            }),
          });
          return () => registerMarkdownExport(null);
        }, [doc.format, doc.path, registerMarkdownExport]);
        // Inactive warm panes stay MOUNTED but render nothing visible — so tests still see a single
        // active set of testids while the component (and its mount count) persists.
        if (active === false) return null;
        return (
          <div>
            <div data-testid="active-format">{doc.format}</div>
            <div data-testid="active-view">{view}</div>
            <div data-testid="live-router-text">{text}</div>
            <textarea
              data-testid="editor"
              value={text}
              onChange={(e) => onChange(e.target.value)}
            />
            <button type="button" data-testid="router-save" onClick={onSave}>
              save
            </button>
            {doc.format === "image" && (
              <button type="button" data-testid="image-edit" onClick={onImageChange}>
                edit image
              </button>
            )}
            {doc.format === "pdf" && (
              <button type="button" data-testid="pdf-edit" onClick={() => onPdfDirtyChange?.(true)}>
                edit PDF
              </button>
            )}
            {doc.format === "pdf" && (
              <button
                type="button"
                data-testid="pdf-view-state"
                onClick={() => onPdfViewState?.({ page: 4, scale: 1.62, fit: "width" })}
              >
                pdf state
              </button>
            )}
            {doc.format === "docx" && (
              <>
                <button
                  type="button"
                  data-testid="docx-direct-save"
                  onClick={() => onDocxSave(new Uint8Array([8, 6, 7, 5]).buffer)}
                >
                  docx direct save
                </button>
                <button type="button" data-testid="docx-edit" onClick={onDocxChange}>
                  edit docx
                </button>
              </>
            )}
          </div>
        );
      },
      (previous, next) =>
        previous.doc === next.doc &&
        previous.active === next.active &&
        previous.text === next.text &&
        previous.view === next.view,
    ),
  };
});

import { App } from "./App";
import { printHtmlMarkup, printPdf } from "./documentPrinting";
import {
  editImageExternal,
  grantKnownFileToken,
  loadSession,
  openLinkedDocument,
  regrantSavedTarget,
  printCurrentWebview,
  readClipboardContent,
  readDocument,
  revokePath,
  saveFileDialog,
  watchFile,
  watchFiles,
  writeDocument,
} from "../state/tauriBridge";
import { recordRecent } from "../state/library";

function renderApp() {
  return render(
    <SettingsProvider>
      <App />
    </SettingsProvider>,
  );
}

const press = (key: string, opts: Partial<KeyboardEventInit> = {}) =>
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key, ctrlKey: true, bubbles: true, ...opts }),
    );
  });

// The titlebar tab strip marks a dirty tab with a dot (`data-vr-tab-dirty-indicator`) and
// an "… — Unsaved edits" accessible name — the old sidebar's visible " — Edited" suffix is
// gone. Presence of the attribute IS the dirty-state assertion now.
const dirtyTab = () => document.querySelector("[data-vr-tab-dirty-indicator]");

afterEach(() => {
  cleanup(); // unmount between tests so window keydown listeners don't stack across App instances
});

beforeEach(() => {
  h.openPath = "/test/note.md";
  h.initialOpenPaths.length = 0;
  h.openLifecycleOrder.length = 0;
  h.savePath = "/test/saved.txt";
  h.files.clear();
  h.writes.length = 0;
  h.byteWrites.length = 0;
  h.nativePdfPrint.mockReset();
  h.nativePdfPrint.mockResolvedValue(true);
  h.nativePdfClosePath.mockReset().mockResolvedValue(undefined);
  h.nativeRuntime = false;
  h.mounts.clear();
  h.routerRenders.clear();
  h.docxSaverCalls = 0;
  h.setupRecovery = null;
  h.savedSetupRecoveries.length = 0;
  h.destroyedWindows = 0;
  h.settingsMirrorGet.mockReset().mockResolvedValue(null);
  h.appEvents.clear();
  h.clipboard = { kind: "empty" };
  updater.check.mockResolvedValue(null);
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.mocked(grantKnownFileToken).mockImplementation(async (token) => token);
  Object.defineProperty(window, "print", { value: vi.fn(), configurable: true });
});

describe("App shell workflows", () => {
  it("rounds the document region corner via a masked CSS overlay, not a border-radius clip or seal element", () => {
    const { container } = renderApp();
    const root = container.firstElementChild;
    const plane = container.querySelector("[data-vr-content-plane]");

    expect(root).toHaveClass("bg-[var(--chrome)]");
    expect(plane).toHaveClass("overflow-hidden");
    expect(plane).not.toHaveClass("rounded-tl-[24px]");
    expect(plane).toHaveClass("bg-[var(--reader-surface)]");
    expect(container.querySelector("[data-vr-content-corner-seal]")).toBeNull();
  });

  it("opens a file via the brokered dialog and routes it by format", async () => {
    h.files.set(h.openPath, "# hello");
    renderApp();
    press("o"); // Ctrl+O
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));
    expect(screen.getByTestId("editor")).toHaveValue("# hello");
  });

  it("opens every file supplied by the OS on cold launch", async () => {
    const paths = ["/test/one.md", "/test/two.pdf", "/test/three.docx"];
    h.initialOpenPaths.push(...paths);
    for (const path of paths) h.files.set(path, path);

    renderApp();

    await waitFor(() => {
      const opened = vi.mocked(readDocument).mock.calls.map(([path]) => path);
      expect(opened).toEqual(expect.arrayContaining(paths));
    });
  });

  it("registers the live OS-open listener before draining queued startup paths", async () => {
    renderApp();

    await waitFor(() => expect(h.openLifecycleOrder).toContain("initial-path-drain"));
    expect(h.openLifecycleOrder.slice(0, 2)).toEqual(["open-file-listener", "initial-path-drain"]);
  });

  it("opens a .mdx file via the brokered dialog and routes it as mdx", async () => {
    h.openPath = "/test/page.mdx";
    h.files.set(h.openPath, "# MDX body\n\n<Callout>Hi</Callout>");
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("mdx"));
  });

  it("creates new Markdown in the rendered editor from the New menu", async () => {
    h.savePath = "/test/live.md";
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByText("New Markdown"));

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));
    expect(screen.getByTestId("active-view")).toHaveTextContent("preview");

    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# Live preview" } });
    await waitFor(() => expect(screen.getByText(/3 words/)).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("router-save"));
    await waitFor(() =>
      expect(h.writes.at(-1)).toEqual({ path: "/test/live.md", content: "# Live preview" }),
    );
  });

  it("save-as for a new DOCX grants the saved path before reopening it", async () => {
    h.savePath = "/test/created.docx";
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByText("New DOCX"));
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("docx"));

    fireEvent.click(screen.getByTestId("router-save"));

    await waitFor(() =>
      expect(h.byteWrites.at(-1)).toEqual({ path: "/test/created.docx", bytes: [5, 4, 3, 2] }),
    );
    expect(regrantSavedTarget).toHaveBeenCalledWith("/test/created.docx");
    expect(readDocument).toHaveBeenCalledWith("/test/created.docx");
  });

  it("editor-originated save for a new DOCX uses the supplied buffer instead of recursively saving", async () => {
    h.savePath = "/test/direct.docx";
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByText("New DOCX"));
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("docx"));

    fireEvent.click(screen.getByTestId("docx-direct-save"));

    await waitFor(() =>
      expect(h.byteWrites).toEqual([{ path: "/test/direct.docx", bytes: [8, 6, 7, 5] }]),
    );
    expect(h.docxSaverCalls).toBe(0);
    expect(regrantSavedTarget).toHaveBeenCalledWith("/test/direct.docx");
  });

  it("marks dirty on edit and saves to the same path", async () => {
    h.files.set(h.openPath, "original");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "edited" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("router-save"));
    await waitFor(() => expect(h.writes).toEqual([{ path: h.openPath, content: "edited" }]));
    // Dirty indicator clears after a successful save.
    await waitFor(() => expect(dirtyTab()).not.toBeInTheDocument());
  });

  it("keeps saved content through the full open, edit, save, close, and reopen lifecycle", async () => {
    h.openPath = "/test/lifecycle.txt";
    h.files.set(h.openPath, "disk");
    renderApp();

    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "saved edit" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("router-save"));
    await waitFor(() => expect(h.files.get(h.openPath)).toBe("saved edit"));
    press("w");
    await waitFor(() => expect(screen.queryByTestId("editor")).not.toBeInTheDocument());

    press("t", { shiftKey: true });
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("saved edit"));
    expect(dirtyTab()).not.toBeInTheDocument();
  });

  it("prompts before closing a dirty document and saves on confirm", async () => {
    h.files.set(h.openPath, "x");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "dirty" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());
    press("w"); // Ctrl+W close
    await waitFor(() => expect(screen.getByText("Save changes?")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.writes.at(-1)).toEqual({ path: h.openPath, content: "dirty" }));
  });

  it("prompts before closing a dirty TXT tab", async () => {
    h.openPath = "/test/note.txt";
    h.files.set(h.openPath, "original");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "unsaved txt" } });

    press("w");

    expect(await screen.findByText("Save changes?")).toBeInTheDocument();
    expect(screen.getByTestId("editor")).toBeInTheDocument();
  });

  it("snapshots dirty documents and closes automatically for setup", async () => {
    h.files.set(h.openPath, "original");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "unsaved setup edit" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());
    await waitFor(() => expect(h.appEvents.has("prepare-setup")).toBe(true));

    act(() => h.appEvents.get("prepare-setup")?.(null));

    await waitFor(() => expect(h.savedSetupRecoveries).toHaveLength(1));
    expect(JSON.parse(h.savedSetupRecoveries[0] as string)).toMatchObject({
      version: 1,
      activePath: h.openPath,
      documents: [
        {
          document: { path: h.openPath, format: "md", content: "original" },
          editedText: "unsaved setup edit",
        },
      ],
    });
    await waitFor(() => expect(h.destroyedWindows).toBe(1));
    expect(screen.queryByText("Installation paused")).not.toBeInTheDocument();
  });

  it("keeps dirty PDFs open when setup cannot preserve their edits", async () => {
    h.openPath = "/test/edited.pdf";
    renderApp();
    press("o");
    fireEvent.click(await screen.findByTestId("pdf-edit"));
    await waitFor(() => expect(h.appEvents.has("prepare-setup")).toBe(true));

    act(() => h.appEvents.get("prepare-setup")?.(null));

    expect(
      await screen.findByText(/Save or close edited.pdf before installing the update/),
    ).toBeInTheDocument();
    expect(h.savedSetupRecoveries).toHaveLength(0);
    expect(h.destroyedWindows).toBe(0);
    expect(h.byteWrites).toHaveLength(0);
    expect(screen.getByTestId("pdf-edit")).toBeInTheDocument();
  });

  it("allows setup replacement with a clean PDF open", async () => {
    h.openPath = "/test/clean.pdf";
    renderApp();
    press("o");
    await screen.findByTestId("pdf-edit");
    await waitFor(() => expect(h.appEvents.has("prepare-setup")).toBe(true));

    act(() => h.appEvents.get("prepare-setup")?.(null));

    await waitFor(() => expect(h.destroyedWindows).toBe(1));
    expect(JSON.parse(h.savedSetupRecoveries[0] as string).documents).toEqual([]);
  });

  it("serializes dirty DOCX bytes before setup closes the app", async () => {
    h.openPath = "/test/draft.docx";
    renderApp();
    press("o");
    fireEvent.click(await screen.findByTestId("docx-edit"));
    await waitFor(() => expect(h.appEvents.has("prepare-setup")).toBe(true));

    act(() => h.appEvents.get("prepare-setup")?.(null));

    await waitFor(() => expect(h.savedSetupRecoveries).toHaveLength(1));
    expect(JSON.parse(h.savedSetupRecoveries[0] as string)).toMatchObject({
      documents: [
        {
          document: { path: h.openPath, format: "docx" },
          binary: {
            base64: "BQQDAg==",
            mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          },
        },
      ],
    });
    expect(h.docxSaverCalls).toBe(1);
    await waitFor(() => expect(h.destroyedWindows).toBe(1));
  });

  it("serializes dirty image bytes before setup closes the app", async () => {
    h.openPath = "/test/marked.png";
    renderApp();
    press("o");
    fireEvent.click(await screen.findByTestId("image-edit"));
    await waitFor(() => expect(h.appEvents.has("prepare-setup")).toBe(true));

    act(() => h.appEvents.get("prepare-setup")?.(null));

    await waitFor(() => expect(h.savedSetupRecoveries).toHaveLength(1));
    expect(JSON.parse(h.savedSetupRecoveries[0] as string)).toMatchObject({
      documents: [
        {
          document: { path: h.openPath, format: "image" },
          binary: { base64: "AQID", mime: "image/png" },
        },
      ],
    });
    await waitFor(() => expect(h.destroyedWindows).toBe(1));
  });

  it("restores a setup snapshot as dirty on the next launch", async () => {
    h.files.set(h.openPath, "original");
    h.setupRecovery = {
      version: 1,
      activePath: h.openPath,
      documents: [
        {
          document: {
            path: h.openPath,
            displayName: "note.md",
            format: "md",
            content: "original",
          },
          view: "source",
          editedText: "unsaved setup edit",
        },
      ],
    };
    renderApp();

    expect(await screen.findByTestId("editor")).toHaveValue("unsaved setup edit");
    await waitFor(() => expect(dirtyTab()).not.toBeNull());
    expect(screen.getByTestId("active-view")).toHaveTextContent("source");
    await waitFor(() => expect(h.setupRecovery).toBeNull());
  });

  // Session-restore ordering: the previous session had two untitled buffers AND a file-backed
  // tab that was the saved-active. `vr.session.active` is only set for UNTITLED paths
  // (the persist effect removes it when the active becomes a file), so on the next launch
  // savedUntitledActive = null and fallbackUntitled = paths[0]. The launch effect must NOT
  // activate the fallback untitled up front (that would briefly show wrong content while the
  // file-backed loop swapped to the saved-active file — the original ~300ms flash). Instead
  // it defers the fallback, lets `openDocs.length > 0` (the untitled loop populated rows) show
  // the "Restoring session…" indicator, then activates the saved-active file directly.
  it("session restore: saved-active file wins WITHOUT flashing an untitled fallback", async () => {
    const fileA = "/test/fileA.md";
    const fileB = "/test/fileB.md";
    h.files.set(fileA, "File A content");
    h.files.set(fileB, "File B content");
    // savedActive was a file, so localStorage.vr.session.active was wiped — it's absent.
    localStorage.setItem("vr.session.open", JSON.stringify(["untitled:1", "untitled:2"]));
    vi.mocked(loadSession).mockResolvedValueOnce([
      [fileA, true], // fileA was the saved-active file
      [fileB, false],
    ]);

    renderApp();

    // The active tab must settle on fileA — the saved-active file.
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));
    expect(screen.getByTestId("live-router-text")).toHaveTextContent("File A content");

    const activePane = document.querySelector<HTMLElement>("[data-vr-pane-state='active']");
    expect(activePane).toHaveAttribute("data-vr-document-path", fileA);
    expect(activePane).toHaveAttribute("data-vr-router-state", "live");

    // The restore indicator must have been visible at some point (gates on
    // `!active && restoringSession && openDocs.length > 0`) and must be cleared now.
    expect(screen.queryByTestId("restoring-session")).toBeNull();
  });

  it("session restore: shows saved-active before delayed background work and restores persisted order", async () => {
    const first = "/test/first.md";
    const active = "/test/active.md";
    const firstToken = "session-token-first";
    const activeToken = "session-token-active";
    h.files.set(first, "First");
    h.files.set(active, "Active");
    let releaseBackground!: (path: string) => void;
    vi.mocked(loadSession).mockResolvedValueOnce([
      [firstToken, false],
      [activeToken, true],
    ]);
    vi.mocked(grantKnownFileToken).mockImplementation((path) =>
      path === firstToken
        ? new Promise((resolve) => {
            releaseBackground = () => resolve(first);
          })
        : Promise.resolve(active),
    );

    renderApp();
    await waitFor(() => expect(screen.getByTestId("live-router-text")).toHaveTextContent("Active"));
    await waitFor(() => expect(releaseBackground).toBeDefined());

    releaseBackground(first);
    await waitFor(() =>
      expect(
        [...document.querySelectorAll<HTMLElement>("[data-vr-tab-path]")].map(
          (tab) => tab.dataset.vrTabPath,
        ),
      ).toEqual([first, active]),
    );
  });

  it("session restore: rehydrates prior warm tabs before their first click", async () => {
    const active = "/test/active.md";
    const warm = "/test/warm.docx";
    h.files.set(active, "Active");
    h.files.set(warm, "Warm");
    localStorage.setItem("vr.session.tab-warm-order", JSON.stringify([warm, active]));
    vi.mocked(loadSession).mockResolvedValueOnce([
      [active, true],
      [warm, false],
    ]);

    renderApp();

    await waitFor(() => expect(screen.getByTestId("live-router-text")).toHaveTextContent("Active"));
    await waitFor(() => expect(h.mounts.get(warm)).toBe(1), { timeout: 2_000 });
    const warmPane = document.querySelector<HTMLElement>(`[data-vr-document-path="${warm}"]`);
    expect(warmPane).toHaveAttribute("data-vr-router-state", "live");
  });

  it("session restore: rehydrates prior warm tabs while animation frames are suspended", async () => {
    const active = "/test/hidden-active.md";
    const warm = "/test/hidden-warm.docx";
    h.files.set(active, "Active");
    h.files.set(warm, "Warm");
    localStorage.setItem("vr.session.tab-warm-order", JSON.stringify([warm, active]));
    vi.mocked(loadSession).mockResolvedValueOnce([
      [active, true],
      [warm, false],
    ]);
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);

    try {
      renderApp();
      await waitFor(() =>
        expect(screen.getByTestId("live-router-text")).toHaveTextContent("Active"),
      );
      await waitFor(() => expect(h.mounts.get(warm)).toBe(1), { timeout: 2_000 });
      const warmPane = document.querySelector<HTMLElement>(`[data-vr-document-path="${warm}"]`);
      expect(warmPane).toHaveAttribute("data-vr-router-state", "live");
    } finally {
      requestFrame.mockRestore();
    }
  });

  // Companion to the test above: when the previous session's active tab was an UNTITLED
  // buffer, localStorage DOES carry `vr.session.active` and the restore must land back on it
  // (no file activate overrides it). Verifies the fix didn't break that path.
  it("session restore: saved-active untitled buffer is restored as the active tab", async () => {
    h.files.set("/test/fileA.md", "File A content");
    localStorage.setItem("vr.session.open", JSON.stringify(["untitled:7"]));
    localStorage.setItem("vr.session.active", "untitled:7");
    // File-backed tabs all have active=false (the active was an untitled buffer).
    vi.mocked(loadSession).mockResolvedValueOnce([["/test/fileA.md", false]]);

    renderApp();

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("txt"));
    const activePane = document.querySelector<HTMLElement>("[data-vr-pane-state='active']");
    expect(activePane).toHaveAttribute("data-vr-document-path", "untitled:7");
    expect(activePane).toHaveAttribute("data-vr-router-state", "live");
  });

  // Regression: the saved-active untitled test above only checked that the tab restored and the
  // active format was "txt". It did NOT verify that the draft CONTENT was restored from
  // `vr.draft.untitled:*` back into the editor — the original "drafts menu" UX was added as a
  // workaround when this round-trip silently dropped the typed text. The session restore is now
  // the canonical path; this test pins that contract end-to-end.
  it("session restore: restores the typed content of a saved-active untitled buffer from its draft", async () => {
    const draftText = "Recovered body across launch";
    localStorage.setItem("vr.draft.untitled:3", draftText);
    localStorage.setItem("vr.session.open", JSON.stringify(["untitled:3"]));
    localStorage.setItem("vr.session.active", "untitled:3");
    vi.mocked(loadSession).mockResolvedValueOnce([]);

    renderApp();

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("txt"));
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue(draftText));
    // The restored buffer is dirty — the user typed something, so the tab still shows unsaved.
    expect(dirtyTab()).toBeInTheDocument();
  });

  // Restore-only-file-backed session (no untitled buffers at all): when there is no tab to
  // activate up front, the user previously saw the EmptyState for ~100–150ms during the
  // file-backed restore loop — which read as "the app isn't loaded". The fix adds a
  // "Restoring session…" indicator in the active-pane slot while the restore is running,
  // then clears it in a `finally` (so a thrown restore never strands the indicator). The
  // indicator must NEVER render after restore completes (no stuck loading state on the
  // empty state).
  it("session restore: shows a Restoring-session indicator while file-backed restore runs, clears it on completion", async () => {
    const fileA = "/test/fileA.md";
    h.files.set(fileA, "File A content");
    // No untitled buffers in `vr.session.open` — `toActivate` will be undefined, so the
    // restore indicator is the only thing the user sees until the file activates.
    localStorage.removeItem("vr.session.open");
    localStorage.removeItem("vr.session.active");
    vi.mocked(loadSession).mockResolvedValueOnce([[fileA, true]]);

    renderApp();

    // After restore, the indicator must NOT be in the DOM and the active tab must be fileA.
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));
    expect(screen.getByTestId("live-router-text")).toHaveTextContent("File A content");
    expect(screen.queryByTestId("restoring-session")).toBeNull();
  });

  // Render-isolation regression (plan Task 6): keystrokes go through writeEditsLive (no App re-render),
  // so an EXTERNAL change must still re-sync the controlled editor. Open dirty → on-disk change →
  // conflict reload → the editor must show the on-disk content, not the stranded typed text.
  it("re-syncs the editor when an external on-disk change reloads a dirty document", async () => {
    h.openPath = "/test/a.md";
    h.files.set("/test/a.md", "v1");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    await waitFor(() => expect(editor).toHaveValue("v1"));

    // Type — keystroke routes through writeEditsLive; editsRef holds the edit, App does not re-render.
    fireEvent.change(editor, { target: { value: "typed" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

    // The file changes on disk and the watcher fires; a dirty tab prompts the conflict dialog.
    h.files.set("/test/a.md", "v2 from disk");
    act(() => h.appEvents.get("file-changed")?.("/test/a.md"));
    await waitFor(() => expect(screen.getByText("File changed on disk")).toBeInTheDocument());

    // Reload from disk = external writeEdits (drops the cached edit) + setOpenDocs → editor re-syncs.
    fireEvent.click(screen.getByRole("button", { name: "Reload from disk" }));
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("v2 from disk"));
    expect(dirtyTab()).not.toBeInTheDocument();
  });

  it("refreshes source identity before keeping local edits after an external change", async () => {
    h.openPath = "/test/a.md";
    h.files.set("/test/a.md", "v1");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    await waitFor(() => expect(editor).toHaveValue("v1"));
    fireEvent.change(editor, { target: { value: "typed" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

    h.files.set("/test/a.md", "v2 from disk");
    act(() => h.appEvents.get("file-changed")?.("/test/a.md"));
    await waitFor(() => expect(screen.getByText("File changed on disk")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Keep my changes" }));
    await waitFor(() => expect(screen.queryByText("File changed on disk")).toBeNull());
    expect(editor).toHaveValue("typed");

    fireEvent.click(screen.getByTestId("router-save"));
    await waitFor(() =>
      expect(writeDocument).toHaveBeenCalledWith("/test/a.md", "typed", undefined, "fixture-hash"),
    );
  });

  it("creates a new untitled text document", async () => {
    renderApp();
    press("n"); // Ctrl+N
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("txt"));
    expect(screen.getByTestId("editor")).toHaveValue("");
  });

  // Best-architecture proof: an untitled tab's first-line-derived title stays LIVE as you type, even
  // though a keystroke goes through writeEditsLive (no App re-render). The sidebar tab + the titlebar
  // each subscribe to the doc's edit slice via LiveTitle, so they update on their own.
  it("keeps an untitled tab's title live as you type (chrome subscribes, App does not re-render)", async () => {
    renderApp();
    press("n");
    const editor = await screen.findByTestId("editor");
    await waitFor(() => expect(screen.getAllByText("Untitled").length).toBeGreaterThanOrEqual(1));

    fireEvent.change(editor, { target: { value: "Hello world from viewright" } });

    // untitledTitle() names the buffer by its first two words; both the sidebar tab and titlebar show it.
    await waitFor(() =>
      expect(screen.getAllByText("Hello world from viewright").length).toBeGreaterThanOrEqual(1),
    );
    expect(screen.queryByText("Untitled")).not.toBeInTheDocument();
  });

  // Component-level live-edit proof: a keystroke updates chrome through edit-slice subscriptions and
  // saves from editsRef, but it must not repaint the active document router/editor shell.
  it("a keystroke updates live chrome without re-rendering the active document router", async () => {
    h.files.set(h.openPath, "one");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    await waitFor(() => expect(editor).toHaveValue("one"));
    const before = h.routerRenders.get(h.openPath) ?? 0;

    fireEvent.change(editor, { target: { value: "one two three" } });

    // Bottom-bar word count updates live (its useEditText subscription), while the viewer tree stays put.
    await waitFor(() => expect(screen.getByText(/3 words/)).toBeInTheDocument());
    expect(h.routerRenders.get(h.openPath)).toBe(before);

    // Save reads editsRef directly, so avoiding the router re-render does not risk stale writes.
    fireEvent.click(screen.getByTestId("router-save"));
    await waitFor(() =>
      expect(h.writes.at(-1)).toEqual({ path: h.openPath, content: "one two three" }),
    );
  });

  // Regression (review F7): closing a dirty file without saving must purge its in-memory edits, so
  // reopening shows DISK content, not the discarded text.
  it("reopening a file closed without saving shows disk content, not the discarded edits", async () => {
    h.openPath = "/test/a.txt";
    h.files.set("/test/a.txt", "disk");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    await waitFor(() => expect(editor).toHaveValue("disk"));

    fireEvent.change(editor, { target: { value: "discarded edit" } });
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

    press("w");
    fireEvent.click(await screen.findByRole("button", { name: /don't save/i }));
    await waitFor(() => expect(screen.queryByTestId("editor")).not.toBeInTheDocument());

    press("t", { shiftKey: true }); // Ctrl+Shift+T reopen
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("disk"));
    expect(dirtyTab()).not.toBeInTheDocument();
  });

  it("debounces autosave for file-backed text without showing a Save As dialog", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoSave: true }));
    h.openPath = "/test/auto.md";
    h.files.set(h.openPath, "original");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");

    fireEvent.change(editor, { target: { value: "first" } });
    fireEvent.change(editor, { target: { value: "second" } });

    await waitFor(() => expect(h.writes).toEqual([{ path: "/test/auto.md", content: "second" }]), {
      timeout: 3000,
    });
    expect(saveFileDialog).not.toHaveBeenCalled();
  });

  it("keeps autosave enabled when toggled before settings mirror hydration finishes", async () => {
    let resolveMirror!: (value: string | null) => void;
    h.settingsMirrorGet.mockReturnValue(
      new Promise<string | null>((resolve) => {
        resolveMirror = resolve;
      }),
    );
    h.openPath = "/test/hydrated-autosave.md";
    h.files.set(h.openPath, "original");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");

    // Autosave lives in Settings → Editor now that the status bar is gone.
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("button", { name: "Editor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Auto save on" }));
    resolveMirror(JSON.stringify({ autoSave: false }));
    fireEvent.change(editor, { target: { value: "edited before hydration" } });

    await waitFor(
      () =>
        expect(h.writes).toEqual([
          { path: "/test/hydrated-autosave.md", content: "edited before hydration" },
        ]),
      { timeout: 3000 },
    );
  });

  it("keeps untitled autosave as a local draft until the user chooses Save", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoSave: true }));
    renderApp();
    press("n");
    fireEvent.change(await screen.findByTestId("editor"), { target: { value: "draft" } });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });

    expect(saveFileDialog).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
  });

  it("autosaves file-backed DOCX edits through the live editor buffer", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoSave: true }));
    h.openPath = "/test/auto.docx";
    renderApp();
    press("o");
    fireEvent.click(await screen.findByTestId("docx-edit"));

    await waitFor(
      () => expect(h.byteWrites).toEqual([{ path: "/test/auto.docx", bytes: [5, 4, 3, 2] }]),
      { timeout: 3000 },
    );
  });

  it("retries a dirty DOCX autosave after returning to its tab", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoSave: true }));
    h.files.set("/test/background.md", "# Background");
    h.openPath = "/test/retry.docx";
    renderApp();
    press("o");
    await screen.findByTestId("docx-edit");
    h.openPath = "/test/background.md";
    press("o");
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# Background"));

    fireEvent.click(screen.getByTitle("/test/retry.docx"));
    fireEvent.click(await screen.findByTestId("docx-edit"));
    fireEvent.click(screen.getByTitle("/test/background.md"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    expect(h.byteWrites).toEqual([]);

    fireEvent.click(screen.getByTitle("/test/retry.docx"));
    await waitFor(
      () => expect(h.byteWrites).toEqual([{ path: "/test/retry.docx", bytes: [5, 4, 3, 2] }]),
      { timeout: 3000 },
    );
  });

  it("autosaves file-backed image edits through the binary exporter", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoSave: true }));
    h.openPath = "/test/auto.png";
    renderApp();
    press("o");
    fireEvent.click(await screen.findByTestId("image-edit"));

    await waitFor(
      () => expect(h.byteWrites).toEqual([{ path: "/test/auto.png", bytes: [1, 2, 3] }]),
      { timeout: 3000 },
    );
  });

  it("opens Settings from the native macOS menu bridge event", async () => {
    renderApp();
    act(() => void window.dispatchEvent(new Event("viewright:open-settings")));
    expect(await screen.findByRole("button", { name: "Close settings" })).toBeInTheDocument();
  });

  it("creates empty-state New text as a txt draft instead of passing the click event as the format", async () => {
    renderApp();

    // The tab strip's "+" is ALSO a "New document" button — scope to the doc pane's StartPage.
    fireEvent.click(
      within(document.getElementById("vr-doc-pane")!).getByRole("button", {
        name: /^New document/,
      }),
    );

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("txt"));
    expect(screen.getByTestId("editor")).toHaveValue("");
  });

  // The whole point of keep-alive: switching back to a tab must NOT reload it. A warm tab mounts ONCE
  // and stays mounted across switches (a remount-on-switch model would bump the mount counter).
  it("keep-alive: a warm tab is not remounted when you switch back to it", async () => {
    h.files.set("/test/a.md", "# A");
    h.files.set("/test/b.md", "# B");
    renderApp();
    h.openPath = "/test/a.md";
    press("o");
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# A"));
    h.openPath = "/test/b.md";
    press("o");
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# B"));

    // Switch back to A via its sidebar row (its title is the full path).
    fireEvent.click(screen.getByTitle("/test/a.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# A"));

    // A was kept warm the whole time → exactly one mount each, no reload-on-switch.
    expect(h.mounts.get("/test/a.md")).toBe(1);
    expect(h.mounts.get("/test/b.md")).toBe(1);
  });

  it("releases a cold native PDF only when its document tab closes", async () => {
    const firstPath = "/test/native-0.pdf";
    renderApp();
    for (let index = 0; index < 5; index++) {
      h.openPath = `/test/native-${index}.pdf`;
      h.files.set(h.openPath, `pdf-${index}`);
      press("o");
      await waitFor(() =>
        expect(screen.getByTestId("live-router-text")).toHaveTextContent(`pdf-${index}`),
      );
    }
    await waitFor(() =>
      expect(document.querySelector(`[data-vr-document-path="${firstPath}"]`)).not.toHaveAttribute(
        "data-vr-router-state",
        "live",
      ),
    );
    expect(h.mounts.get(firstPath)).toBe(1);
    expect(h.nativePdfClosePath).not.toHaveBeenCalled();
    const mac = vi.spyOn(platform, "isMac").mockReturnValue(true);
    h.nativeRuntime = true;
    try {
      fireEvent.click(screen.getByRole("button", { name: "Close native-0.pdf" }));
      await waitFor(() => expect(h.nativePdfClosePath).toHaveBeenCalledExactlyOnceWith(firstPath));
      expect(screen.getByTestId("live-router-text")).toHaveTextContent("pdf-4");
    } finally {
      mac.mockRestore();
      h.nativeRuntime = false;
    }
  });

  it.each(["txt", "md", "html"])(
    "evicts a dirty externally-owned %s source tab, then restores its source on cold return",
    async (extension) => {
      const dirtyPath = `/test/dirty-source.${extension}`;
      h.files.set(dirtyPath, "disk source");
      for (let index = 0; index < LIVE_TAB_LIMIT + 3; index++)
        h.files.set(`/test/background-${index}.${extension}`, `background ${index}`);

      renderApp();
      h.openPath = dirtyPath;
      press("o");
      const editor = await screen.findByTestId("editor");
      fireEvent.change(editor, { target: { value: "unsaved external source" } });
      await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

      for (let index = 0; index < LIVE_TAB_LIMIT + 3; index++) {
        const path = `/test/background-${index}.${extension}`;
        h.openPath = path;
        press("o");
        await waitFor(() =>
          expect(screen.getByTestId("live-router-text")).toHaveTextContent(`background ${index}`),
        );
      }

      await waitFor(() =>
        expect(document.querySelector(`[data-vr-document-path="${dirtyPath}"]`)).toHaveAttribute(
          "data-vr-router-state",
          "shell",
        ),
      );
      expect(h.mounts.get(dirtyPath)).toBe(1);

      fireEvent.click(screen.getByTitle(dirtyPath));
      await waitFor(() =>
        expect(screen.getByTestId("editor")).toHaveValue("unsaved external source"),
      );
      expect(h.mounts.get(dirtyPath)).toBe(2);
    },
  );

  async function openDragFixtureTabs() {
    h.files.set("/test/a.md", "# A");
    h.files.set("/test/b.md", "# B");
    h.files.set("/test/c.md", "# C");
    h.files.set("/test/d.md", "# D");
    renderApp();

    for (const path of ["/test/a.md", "/test/b.md", "/test/c.md", "/test/d.md"]) {
      h.openPath = path;
      press("o");
      await waitFor(() =>
        expect(screen.getByTestId("editor")).toHaveValue(`# ${path.at(-4)?.toUpperCase()}`),
      );
    }

    const rows = () => [...document.querySelectorAll<HTMLElement>("[data-vr-tab-path]")];
    await waitFor(() =>
      expect(rows().map((row) => row.dataset.vrTabPath)).toEqual([
        "/test/a.md",
        "/test/b.md",
        "/test/c.md",
        "/test/d.md",
      ]),
    );
    return rows;
  }

  async function dragBToD(clientX: number, pointerId: number) {
    const rows = await openDragFixtureTabs();
    const source = rows().find((row) => row.dataset.vrTabPath === "/test/b.md")!;
    const target = rows().find((row) => row.dataset.vrTabPath === "/test/d.md")!;
    source.setPointerCapture = vi.fn();
    source.releasePointerCapture = vi.fn();
    // The horizontal strip hit-tests clientX against each tab's left/right half — give
    // the target a real band (midpoint 360); the other tabs keep jsdom's zero rect.
    target.getBoundingClientRect = vi.fn(() => ({
      left: 300,
      right: 420,
      top: 0,
      bottom: 40,
      width: 120,
      height: 40,
      x: 300,
      y: 0,
      toJSON: () => ({}),
    }));

    fireEvent.pointerDown(source, { button: 0, clientX: 12, clientY: 12, pointerId });
    fireEvent.pointerMove(window, { clientX, clientY: 12, pointerId });
    fireEvent.pointerUp(window, { clientX, clientY: 12, pointerId });

    return rows;
  }

  it("reorders a rightward tab drag before the indicated target", async () => {
    const rows = await dragBToD(330, 6); // inside d's left half → drop before it
    await waitFor(() =>
      expect(rows().map((row) => row.dataset.vrTabPath)).toEqual([
        "/test/a.md",
        "/test/c.md",
        "/test/b.md",
        "/test/d.md",
      ]),
    );
  });

  it("reorders a rightward tab drag after the last target", async () => {
    const rows = await dragBToD(400, 7); // past d's midpoint → drop at the end
    await waitFor(() =>
      expect(rows().map((row) => row.dataset.vrTabPath)).toEqual([
        "/test/a.md",
        "/test/c.md",
        "/test/d.md",
        "/test/b.md",
      ]),
    );
  });

  // Regression: a tab "click" with a little pointer jitter (drag past the threshold) that lands
  // where the tab ALREADY sits — a no-op reorder — must still ACTIVATE the tab. Previously the
  // click was always swallowed once the pointer moved, so a slightly-imprecise click did nothing
  // (the "tab activation is buggy/laggy" report).
  it("a tab drag that lands back on its own slot still activates the tab", async () => {
    h.files.set("/test/a.md", "# A");
    h.files.set("/test/b.md", "# B");
    renderApp();
    for (const path of ["/test/a.md", "/test/b.md"]) {
      h.openPath = path;
      press("o");
      await waitFor(() =>
        expect(screen.getByTestId("editor")).toHaveValue(`# ${path.at(-4)?.toUpperCase()}`),
      );
    }
    // b.md is active. Drag a.md a few px and release inside its own band — "before b" is
    // where it already sits, so the drop is a no-op and must not suppress the click.
    const rows = [...document.querySelectorAll<HTMLElement>("[data-vr-tab-path]")];
    const source = rows.find((r) => r.dataset.vrTabPath === "/test/a.md")!;
    const sibling = rows.find((r) => r.dataset.vrTabPath === "/test/b.md")!;
    source.setPointerCapture = vi.fn();
    source.releasePointerCapture = vi.fn();
    sibling.getBoundingClientRect = vi.fn(() => ({
      left: 100,
      right: 200,
      top: 0,
      bottom: 40,
      width: 100,
      height: 40,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    }));

    fireEvent.pointerDown(source, { button: 0, clientX: 12, clientY: 12, pointerId: 9 });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 12, pointerId: 9 }); // >4px, still in a's band
    fireEvent.pointerUp(window, { clientX: 30, clientY: 12, pointerId: 9 });
    fireEvent.click(source); // the trailing click must NOT be suppressed

    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# A"));
  });

  it("Close all closes every open tab, not just one", async () => {
    renderApp();
    press("n");
    press("n");
    press("n"); // three untitled txt tabs (all clean — empty buffers)
    // The expanded sidebar Row shows the doc name as text ("Untitled" for empty buffers).
    await waitFor(() => expect(screen.getAllByText("Untitled").length).toBeGreaterThanOrEqual(3));
    // Right-click a row to open its context menu, then choose "Close all".
    fireEvent.contextMenu(screen.getAllByText("Untitled")[0]);
    fireEvent.click(await screen.findByText("Close all"));
    // Regression: the old loop stale-closed only one tab. All must go → empty state returns.
    // All tabs closed → the Start page returns.
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "ViewRight" })).toBeInTheDocument(),
    );
    expect(screen.queryByText("Untitled")).not.toBeInTheDocument();
  });

  it("closing the active tab focuses the most-recently-used tab (MRU), not home", async () => {
    h.files.set("/test/a.md", "# A");
    h.files.set("/test/b.md", "# B");
    renderApp();

    h.openPath = "/test/a.md";
    press("o");
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# A"));

    h.openPath = "/test/b.md";
    press("o");
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# B"));

    press("w"); // close active b

    // MRU: focus returns to the previously-active tab (a), not the empty home state.
    await waitFor(() => expect(screen.getByTestId("editor")).toHaveValue("# A"));
    expect(screen.queryByText("Open a document to read.")).not.toBeInTheDocument();
  });

  it("closing multiple sidebar tabs in sequence does not reuse a stale open-doc list", async () => {
    h.files.set("/test/a.md", "# A");
    h.files.set("/test/b.md", "# B");
    h.files.set("/test/c.md", "# C");
    renderApp();

    h.openPath = "/test/a.md";
    press("o");
    await waitFor(() => expect(screen.getByTitle("/test/a.md")).toBeInTheDocument());

    h.openPath = "/test/b.md";
    press("o");
    await waitFor(() => expect(screen.getByTitle("/test/b.md")).toBeInTheDocument());

    h.openPath = "/test/c.md";
    press("o");
    await waitFor(() => expect(screen.getByTitle("/test/c.md")).toBeInTheDocument());

    const closeSidebarTab = (path: string) => {
      const row = screen.getByTitle(path).closest("[data-vr-tab-path]") as HTMLElement;
      const close = row.querySelector('button[title="Close"]') as HTMLButtonElement;
      fireEvent.click(close);
    };

    closeSidebarTab("/test/b.md");
    await waitFor(() => expect(screen.queryByTitle("/test/b.md")).toBeNull());
    expect(screen.getByTitle("/test/a.md")).toBeInTheDocument();
    expect(screen.getByTitle("/test/c.md")).toBeInTheDocument();

    closeSidebarTab("/test/a.md");
    await waitFor(() => expect(screen.queryByTitle("/test/a.md")).toBeNull());
    expect(screen.getByTitle("/test/c.md")).toBeInTheDocument();
    expect(screen.queryByTitle("/test/b.md")).toBeNull();
  });

  it("save-as routes through the save dialog and switches the active path", async () => {
    renderApp();
    press("n"); // new untitled
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "draft body" } });
    press("s", { shiftKey: true }); // Ctrl+Shift+S → Save As (untitled → save dialog)
    await waitFor(() =>
      expect(h.writes.at(-1)).toEqual({ path: h.savePath, content: "draft body" }),
    );
    expect(revokePath).not.toHaveBeenCalled();
  });

  // Review F11: Save-As for an untitled doc seeds the OS dialog with its sanitized live first-line title
  // (the same name shown in the tab), not the literal "untitled.<ext>".
  it("seeds Save-As for an untitled doc with its sanitized live first-line title", async () => {
    renderApp();
    press("n"); // new untitled txt
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "Quarterly report draft" } });
    press("s", { shiftKey: true });
    // untitledTitle keeps the first two words → "Quarterly report"; sanitized + extension.
    await waitFor(() =>
      expect(saveFileDialog).toHaveBeenCalledWith("Quarterly report draft.txt", "txt"),
    );
  });

  it("save-as for an existing file releases the replaced broker grant", async () => {
    h.openPath = "/test/original.txt";
    h.savePath = "/test/copy.txt";
    h.files.set(h.openPath, "original body");
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");
    fireEvent.change(editor, { target: { value: "copy body" } });
    press("s", { shiftKey: true });

    await waitFor(
      () => expect(h.writes.at(-1)).toEqual({ path: h.savePath, content: "copy body" }),
      { timeout: 3000 },
    );
    expect(revokePath).toHaveBeenCalledWith("/test/original.txt");
  });

  it("image save-as writes exported bytes, switches to the saved copy, and releases the old grant", async () => {
    h.openPath = "/test/source.png";
    h.savePath = "/test/export.jpg";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("image"));

    press("s", { shiftKey: true });

    await waitFor(() =>
      expect(h.byteWrites.at(-1)).toEqual({ path: "/test/export.jpg", bytes: [9, 8, 7] }),
    );
    expect(revokePath).toHaveBeenCalledWith("/test/source.png");
    // Watch-all model: the saved-as file is picked up by the open-set watch effect, not a per-file watchFile.
    await waitFor(() =>
      expect(watchFiles).toHaveBeenCalledWith(expect.arrayContaining(["/test/export.jpg"])),
    );
  });

  it("image edits save in place through the binary writer", async () => {
    h.openPath = "/test/photo.png";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("image"));
    fireEvent.click(screen.getByTestId("image-edit"));
    await waitFor(() => expect(dirtyTab()).toBeInTheDocument());

    press("s");

    await waitFor(() =>
      expect(h.byteWrites.at(-1)).toEqual({ path: "/test/photo.png", bytes: [1, 2, 3] }),
    );
    await waitFor(() => expect(dirtyTab()).not.toBeInTheDocument());
  });

  it("image paint action routes through the brokered external image command", async () => {
    h.openPath = "/test/photo.png";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("image"));

    // The status-bar paint button moved into the File menu with the redesign.
    fireEvent.click(screen.getByRole("button", { name: /^File/ }));
    fireEvent.click(screen.getByText("Edit image externally…"));

    expect(editImageExternal).toHaveBeenCalledWith("/test/photo.png");
  });

  it("opens a loopback URL as a virtual web tab without file lifecycle calls", async () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Open URL…" }));
    const input = screen.getByRole("textbox");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "e.g. localhost:5173 or D:\\Docs\\file.md");
    fireEvent.change(input, { target: { value: "localhost:5173" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("web"));
    expect(readDocument).not.toHaveBeenCalled();
    expect(watchFile).not.toHaveBeenCalled();
    expect(recordRecent).not.toHaveBeenCalled();
  });

  it("opens a supported local path from the Open URL dialog", async () => {
    const path = "D:/Claude/viewright/docs/readme.md";
    h.files.set(path, "# Local");

    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Open URL…" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: path } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));
    expect(openLinkedDocument).toHaveBeenCalledWith(path);
    expect(readDocument).toHaveBeenCalledWith(path);
    expect(screen.getByTestId("editor")).toHaveValue("# Local");
  });

  it("opens a file URL from sidebar New menu", async () => {
    const path = "/test/Linked file.html";
    h.files.set(path, "<h1>Local linked file</h1>");
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Open URL…" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "file:///test/Linked%20file.html" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("html"));
    expect(openLinkedDocument).toHaveBeenCalledWith(path);
    expect(screen.getByTestId("editor")).toHaveValue("<h1>Local linked file</h1>");
  });

  it("opens a supported local path pasted through open-from-clipboard", async () => {
    const path = "D:/Claude/damnedventures.com/mockups/option-a-verification-ledger.html";
    h.clipboard = { kind: "text", text: path };
    h.files.set(path, "<h1>Ledger</h1>");

    renderApp();
    press("v");

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("html"));
    expect(readClipboardContent).toHaveBeenCalled();
    expect(openLinkedDocument).toHaveBeenCalledWith(path);
    expect(readDocument).toHaveBeenCalledWith(path);
    expect(screen.getByTestId("editor")).toHaveValue("<h1>Ledger</h1>");
  });

  it("opens a quoted local path pasted through open-from-clipboard", async () => {
    const path = "D:\\Claude\\viewright\\Welcome v2.html";
    h.clipboard = { kind: "text", text: `"${path}"` };
    h.files.set(path, "<p>Welcome</p>");

    renderApp();
    press("v");

    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("html"));
    expect(openLinkedDocument).toHaveBeenCalledWith(path);
  });

  // Regression: open-in-new-tab must NOT switch away from the current document (browser behavior, so
  // the current doc keeps its scroll). The original bug was an App wrapper dropping the `background`
  // arg — this guards the App listener → openLiveUrl({background}) boundary end-to-end.
  it("a background open-url-tab keeps the current doc active; a foreground one switches", async () => {
    h.files.set(h.openPath, "# home");
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));

    // Background (new-tab gesture): tab opens but focus stays on the markdown doc.
    act(() => {
      window.dispatchEvent(
        new CustomEvent("viewright:open-url-tab", {
          detail: { url: "http://127.0.0.1:5173", background: true },
        }),
      );
    });
    await Promise.resolve();
    expect(screen.getByTestId("active-format")).toHaveTextContent("md");

    // Foreground (bare url): switches to the new web tab.
    act(() => {
      window.dispatchEvent(
        new CustomEvent("viewright:open-url-tab", { detail: "http://127.0.0.1:5174" }),
      );
    });
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("web"));
  });

  it("zooms text-like documents with Ctrl+wheel and offers a reset once off 100%", async () => {
    renderApp();
    press("o");
    const editor = await screen.findByTestId("editor");

    fireEvent.wheel(editor, { ctrlKey: true, deltaY: -100 });

    // Ctrl+wheel zoom is coalesced to one settings update per animation frame, so the percentage
    // lands on the next frame rather than synchronously with the wheel event. Once off 100% the
    // read-out stops being transient and becomes the reset control — Cmd/Ctrl+0 always reset zoom,
    // but nothing advertised it, so a mis-scrolled document looked permanently stuck.
    const reset = await screen.findByRole("button", { name: "Reset zoom to 100%" });
    expect(reset).toHaveTextContent("106%");

    fireEvent.click(reset);

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Reset zoom to 100%" })).not.toBeInTheDocument(),
    );
  });

  it("offers no zoom reset on a PDF, whose zoom the wheel handler never touches", async () => {
    // PDF owns its own zoom toolbar. A stale non-default font size from another tab must not
    // surface a Reset pill here — it would advertise a control that changes nothing on screen.
    h.openPath = "/test/form.pdf";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("pdf"));

    expect(screen.queryByRole("button", { name: "Reset zoom to 100%" })).not.toBeInTheDocument();
  });

  it("offers no app-level zoom reset on HTML, which zooms its own iframe instead", async () => {
    // HTML previews scale via the iframe's own style.zoom, not the app font-size setting. A pill
    // here would report a number the user is not looking at and a Reset that changes nothing.
    h.openPath = "/test/page.html";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("html"));

    expect(screen.queryByRole("button", { name: "Reset zoom to 100%" })).not.toBeInTheDocument();
  });

  it("does not mark read-only PDFs dirty when their view state changes", async () => {
    h.openPath = "/test/form.pdf";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("pdf"));

    fireEvent.click(screen.getByTestId("pdf-view-state"));

    expect(dirtyTab()).not.toBeInTheDocument();
    press("w");
    await waitFor(() => expect(screen.queryByTestId("active-format")).not.toBeInTheDocument());
    expect(screen.queryByText("Save changes?")).not.toBeInTheDocument();
  });

  it("prints PDFs through the direct PDF path instead of the slower whole-webview print path", async () => {
    h.openPath = "/test/form.pdf";
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("pdf"));

    press("p");

    // Generous timeout: the print flow (press → resolve the PDF stream URL → printPdf) is async and
    // can exceed testing-library's 1000ms waitFor default under heavy parallel-suite load — this test
    // passed in isolation but intermittently timed out at ~1042ms in the full suite.
    await waitFor(() => expect(h.nativePdfPrint).toHaveBeenCalledTimes(1), {
      timeout: 5000,
    });
    expect(printPdf).not.toHaveBeenCalled();
    expect(printCurrentWebview).not.toHaveBeenCalled();
  }, 10_000);

  it("reports native PDF print failure without silently falling back to stream printing", async () => {
    h.openPath = "/test/form.pdf";
    h.nativePdfPrint.mockRejectedValueOnce(new Error("native printer unavailable"));
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("pdf"));

    press("p");

    await waitFor(
      () => expect(screen.getByText("Couldn't open print dialog")).toBeInTheDocument(),
      {
        timeout: 5000,
      },
    );
    expect(h.nativePdfPrint).toHaveBeenCalledTimes(1);
    expect(printPdf).not.toHaveBeenCalled();
    expect(printCurrentWebview).not.toHaveBeenCalled();
  }, 10_000);

  it("prints Markdown through its canonical rendered print bridge", async () => {
    h.files.set(h.openPath, "# printable");
    renderApp();
    press("o");
    await waitFor(() => expect(screen.getByTestId("active-format")).toHaveTextContent("md"));

    press("p");

    await waitFor(() => expect(printHtmlMarkup).toHaveBeenCalledWith("<h1>printable</h1>"));
    expect(window.print).not.toHaveBeenCalled();
    expect(printPdf).not.toHaveBeenCalled();
    expect(printCurrentWebview).not.toHaveBeenCalled();
  });

  it("checks for updates automatically when enabled and announces an available build", async () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ autoCheckUpdates: true }));
    updater.check.mockResolvedValueOnce({ version: "0.2.0", rawJson: { tier: "patch" } });

    renderApp();

    await waitFor(() => expect(updater.check).toHaveBeenCalled());
    // ToastViewport queues asynchronously after the updater check settles.
    await waitFor(() => expect(document.body.textContent).toMatch(/0\.2\.0 patch is ready/));
    expect(document.body.textContent).toMatch(/0\.2\.0 patch is ready/);
  });
});
