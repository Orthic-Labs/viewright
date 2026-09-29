// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useCallback, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument, ViewMode } from "../documents/types";
import { handleOpenFileEvent, useDocumentRuntimeEffects } from "./useDocumentRuntimeEffects";
import type { OpenDocumentOptions } from "./useDocumentLoader";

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

const wait = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Minimal tab state around the hook: open() reads (async, optional per-path delay), inserts via the
 * caller's `arrange` like the real loader, and activates unless background. Every distinct committed
 * tab order is recorded in `orders`.
 */
function renderLaunch({
  failingPaths = new Set<string>(),
  restoreSession = true,
  readDelayMs = {},
}: {
  failingPaths?: Set<string>;
  restoreSession?: boolean;
  readDelayMs?: Record<string, number>;
} = {}) {
  const calls: string[] = [];
  const orders: string[][] = [];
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
      async (path: string, opts: OpenDocumentOptions = {}) => {
        calls.push(`open:${path}${opts.background ? ":bg" : ""}`);
        await wait(readDelayMs[path] ?? 0);
        if (failingPaths.has(path)) return;
        setOpenDocs((prev) => {
          const docs = prev.some((d) => d.path === path) ? prev : [...prev, doc(path)];
          return opts.arrange ? opts.arrange(docs) : docs;
        });
        if (!opts.background) await activate(path);
      },
      [activate],
    );
    const order = openDocs.map((d) => d.path);
    if (order.join("|") !== orders.at(-1)?.join("|")) orders.push(order);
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
  return { ...hook, calls, orders, settled, refreshLibrary };
}

/** Each committed order only ever ADDS tabs: tabs already shown keep their relative order. */
function expectNoReorder(orders: string[][]) {
  for (let i = 1; i < orders.length; i++) {
    const shown = new Set(orders[i - 1]);
    expect(
      orders[i].filter((path) => shown.has(path)),
      `order ${i}: ${orders[i].join(", ")}`,
    ).toEqual(orders[i - 1]);
  }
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
    // Launch stays ahead of the background session so its row never shifts.
    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "/launch/new.md",
      "/s/a.md",
      "/s/b.md",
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

  it("activates the first successful launch when the first path fails", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/broken.md", "/launch/good.md"]);
    const { result, settled } = renderLaunch({
      failingPaths: new Set(["/launch/broken.md"]),
    });
    await settled();

    expect(result.current.openDocs.map((d) => d.path)).toEqual(["/launch/good.md"]);
    expect(result.current.activePath).toBe("/launch/good.md");
  });

  it("opens the launch file while the saved session is still loading", async () => {
    let resolveSession!: (session: Array<[string, boolean]>) => void;
    bridge.loadSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = resolve;
      }),
    );
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/new.md"]);
    const { result, settled } = renderLaunch();
    try {
      await waitFor(() => expect(result.current.activePath).toBe("/launch/new.md"));
      expect(bridge.grantKnownFileToken).not.toHaveBeenCalled();
    } finally {
      await act(async () => resolveSession([["/s/a.md", true]]));
      await settled();
    }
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
    // It stays ahead of the restored session even if it previously occupied a later slot.
    expect(result.current.openDocs.map((d) => d.path)).toEqual(["/s/b.md", "/s/a.md"]);
  });

  it("inserts every tab at its final position so the launched tab never moves", async () => {
    localStorage.setItem("vr.session.open", JSON.stringify(["untitled:1"]));
    bridge.getInitialOpenPaths.mockResolvedValue(["/launch/new.md"]);
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", false],
      ["/s/b.md", true],
      ["/s/c.md", false],
      ["/s/d.md", false],
      ["/s/e.md", false],
    ]);
    // Reads finish out of session order so the restore's concurrent opens land shuffled.
    const { result, orders, settled } = renderLaunch({
      readDelayMs: { "/s/a.md": 30, "/s/c.md": 5, "/s/d.md": 20, "/s/e.md": 0 },
    });
    await settled();

    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "untitled:1",
      "/launch/new.md",
      "/s/a.md",
      "/s/b.md",
      "/s/c.md",
      "/s/d.md",
      "/s/e.md",
    ]);
    // Check absolute position, not merely relative ordering of already-open tabs.
    for (const order of orders.filter((order) => order.includes("/launch/new.md"))) {
      expect(order.indexOf("/launch/new.md")).toBe(1);
    }
    expectNoReorder(orders);
  });

  it("keeps an already-saved launch file ahead of the remaining session", async () => {
    bridge.getInitialOpenPaths.mockResolvedValue(["/s/c.md"]);
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", true],
      ["/s/b.md", false],
      ["/s/c.md", false],
      ["/s/d.md", false],
    ]);
    const { result, orders, settled } = renderLaunch({
      readDelayMs: { "/s/a.md": 20, "/s/d.md": 0, "/s/b.md": 10 },
    });
    await settled();

    expect(result.current.activePath).toBe("/s/c.md");
    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "/s/c.md",
      "/s/a.md",
      "/s/b.md",
      "/s/d.md",
    ]);
    for (const order of orders.filter((order) => order.includes("/s/c.md"))) {
      expect(order.indexOf("/s/c.md")).toBe(0);
    }
    expectNoReorder(orders);
  });

  it("keeps restored tabs in session order as they arrive when nothing was launched", async () => {
    bridge.loadSession.mockResolvedValue([
      ["/s/a.md", true],
      ["/s/b.md", false],
      ["/s/c.md", false],
      ["/s/d.md", false],
    ]);
    const { result, orders, settled } = renderLaunch({
      readDelayMs: { "/s/b.md": 25, "/s/c.md": 10, "/s/d.md": 0 },
    });
    await settled();

    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "/s/a.md",
      "/s/b.md",
      "/s/c.md",
      "/s/d.md",
    ]);
    expectNoReorder(orders);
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
        ["/launch/new.md", true],
        ["/s/a.md", false],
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
