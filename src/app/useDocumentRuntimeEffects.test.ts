// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useCallback, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument, ViewMode } from "../documents/types";
import { handleOpenFileEvent, useDocumentRuntimeEffects } from "./useDocumentRuntimeEffects";

const bridge = vi.hoisted(() => ({
  getInitialOpenPaths: vi.fn<() => Promise<string[]>>(),
  loadSession: vi.fn<() => Promise<Array<[string, boolean]>>>(),
  saveSession: vi.fn(async (_tabs: Array<[string, boolean]>) => {}),
  clearSession: vi.fn(async () => {}),
  grantKnownFileToken: vi.fn(async (token: string): Promise<string | null> => token),
}));

vi.mock("../state/tauriBridge", () => ({
  getInitialOpenPaths: () => bridge.getInitialOpenPaths(),
  loadSession: () => bridge.loadSession(),
  saveSession: (tabs: Array<[string, boolean]>) => bridge.saveSession(tabs),
  clearSession: () => bridge.clearSession(),
  grantKnownFileToken: (token: string) => bridge.grantKnownFileToken(token),
  inTauri: () => false,
  onAppEvent: async () => () => {},
}));
vi.mock("./dropCoordination", () => ({ listenForNativeDrops: async () => () => {} }));
vi.mock("./deferredMount", () => ({
  scheduleAfterPaintOrDelay: (run: () => void) => window.setTimeout(run, 0),
}));
vi.mock("../state/toastBus", () => ({ toast: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));

describe("native open-file image-drop coordination", () => {
  it("opens each open-file event once", () => {
    const open = vi.fn();

    handleOpenFileEvent("c:/docs/first.png", open);

    expect(open).toHaveBeenCalledWith("c:/docs/first.png");
  });
});

const doc = (path: string): LoadedDocument => ({
  path,
  displayName: path.split("/").pop() ?? path,
  format: "md",
  content: path,
});

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Minimal tab state around the hook: open() reads (async), appends, and activates unless background. */
function renderLaunch({
  failingPaths = new Set<string>(),
  restoreSession = true,
}: {
  failingPaths?: Set<string>;
  restoreSession?: boolean;
} = {}) {
  const calls: string[] = [];
  const setRestoringSession = vi.fn();
  const refreshLibrary = vi.fn(async () => {});
  const restoreSetupRecovery = vi.fn(async () => null);
  const prepareSetupRecovery = vi.fn(async () => {});
  const writeEdits = vi.fn();
  const setViews = vi.fn();
  const reload = vi.fn();
  const isDirty = () => false;
  const setConfirmQuit = vi.fn();

  const hook = renderHook(() => {
    const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([]);
    const [activePath, setActivePath] = useState<string | null>(null);
    const hydrated = useRef(false);
    const untitledSeq = useRef(1);
    const activate = useCallback(async (path: string) => {
      calls.push(`activate:${path}`);
      setActivePath(path);
    }, []);
    const open = useCallback(
      async (path: string, opts: { background?: boolean; deferLibraryRefresh?: boolean } = {}) => {
        calls.push(`open:${path}${opts.background ? ":bg" : ""}`);
        await tick();
        if (failingPaths.has(path)) return;
        setOpenDocs((prev) => (prev.some((d) => d.path === path) ? prev : [...prev, doc(path)]));
        if (!opts.background) await activate(path);
      },
      [activate],
    );
    useDocumentRuntimeEffects({
      openDocs,
      activePath,
      hydrated,
      untitledSeq,
      refreshLibrary,
      setOpenDocs,
      writeEdits,
      setViews: setViews as unknown as React.Dispatch<
        React.SetStateAction<Record<string, ViewMode>>
      >,
      activate,
      open,
      reload,
      isDirty,
      setConfirmQuit,
      prepareSetupRecovery,
      restoreSetupRecovery,
      restoreSession,
      setRestoringSession,
    });
    return { openDocs, activePath, hydrated };
  });
  const settled = () =>
    waitFor(() => expect(setRestoringSession).toHaveBeenLastCalledWith(false), { timeout: 2000 });
  return { ...hook, calls, settled, refreshLibrary };
}

describe("launch restore ordering", () => {
  beforeEach(() => {
    localStorage.clear();
    bridge.getInitialOpenPaths.mockResolvedValue([]);
    bridge.loadSession.mockResolvedValue([]);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("restores the saved session active-tab-first when nothing was launched", async () => {
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", false],
      ["/s/b.md", true],
      ["/s/c.md", false],
    ]);
    const { result, calls, settled } = renderLaunch();
    await settled();

    expect(calls[0]).toBe("open:/s/b.md:bg");
    expect(calls[1]).toBe("activate:/s/b.md");
    expect(result.current.activePath).toBe("/s/b.md");
    expect(result.current.openDocs.map((d) => d.path)).toEqual(["/s/a.md", "/s/b.md", "/s/c.md"]);
  });

  it("opens and activates a launched file before restoring the session behind it", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/new.md"]);
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", false],
      ["/s/b.md", true],
    ]);
    const { result, calls, settled } = renderLaunch();
    await settled();

    // Launched file is opened (foreground) before any session tab and is the only activation.
    expect(calls[0]).toBe("open:/launch/new.md");
    expect(calls[1]).toBe("activate:/launch/new.md");
    expect(calls.filter((c) => c.startsWith("activate:"))).toEqual(["activate:/launch/new.md"]);
    expect(calls).toContain("open:/s/a.md:bg");
    expect(calls).toContain("open:/s/b.md:bg");
    expect(result.current.activePath).toBe("/launch/new.md");
    // Final tab order matches the old "session, then launched file" order.
    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "/s/a.md",
      "/s/b.md",
      "/launch/new.md",
    ]);
  });

  it("activates the first of several launched files and opens the rest in the background", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/one.md", "/launch/two.md"]);
    const { result, calls, settled } = renderLaunch();
    await settled();

    expect(calls.slice(0, 3)).toEqual([
      "open:/launch/one.md",
      "activate:/launch/one.md",
      "open:/launch/two.md:bg",
    ]);
    expect(result.current.activePath).toBe("/launch/one.md");
  });

  it("does not re-open a launched file that was also in the saved session", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/s/b.md"]);
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", true],
      ["/s/b.md", false],
    ]);
    const { result, calls, settled } = renderLaunch();
    await settled();

    expect(calls.filter((c) => c.startsWith("open:/s/b.md"))).toEqual(["open:/s/b.md"]);
    expect(result.current.activePath).toBe("/s/b.md");
    // It keeps its session slot.
    expect(result.current.openDocs.map((d) => d.path)).toEqual(["/s/a.md", "/s/b.md"]);
  });

  it("falls back to the session's active tab when the launched file fails to open", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/broken.md"]);
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", false],
      ["/s/b.md", true],
    ]);
    const { result, settled } = renderLaunch({ failingPaths: new Set(["/launch/broken.md"]) });
    await settled();

    expect(result.current.activePath).toBe("/s/b.md");
  });

  it("starts loading the session without waiting for the initial-path handshake", async () => {
    let resolveInitial: (paths: string[]) => void = () => {};
    bridge.getInitialOpenPaths.mockReturnValue(
      new Promise<string[]>((resolve) => {
        resolveInitial = resolve;
      }),
    );
    const { settled } = renderLaunch();
    await waitFor(() => expect(bridge.getInitialOpenPaths).toHaveBeenCalled());

    expect(bridge.loadSession).toHaveBeenCalledTimes(1);
    await act(async () => resolveInitial([]));
    await settled();
    expect(bridge.loadSession).toHaveBeenCalledTimes(1);
  });

  it("persists the session including the launched file once restore completes", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/new.md"]);
    bridge.loadSession.mockResolvedValue([["/s/a.md", true]]);
    const { result, settled } = renderLaunch();
    await settled();

    expect(result.current.hydrated.current).toBe(true);
    await waitFor(() =>
      expect(bridge.saveSession).toHaveBeenLastCalledWith([
        ["/s/a.md", false],
        ["/launch/new.md", true],
      ]),
    );
  });

  it("does not load the session when restore is off, but still honours the launched file", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/new.md"]);
    const { result, settled, refreshLibrary } = renderLaunch({ restoreSession: false });
    await settled();

    expect(bridge.loadSession).not.toHaveBeenCalled();
    expect(result.current.activePath).toBe("/launch/new.md");
    // Initial refresh + one deferred refresh after the launched open recorded its recent.
    expect(refreshLibrary).toHaveBeenCalledTimes(2);
  });
});
