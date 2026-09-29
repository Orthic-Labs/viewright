// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../settings/settings";
import { LEGAL_MATERIAL_SHA256, REQUIRED_LEGAL_ACCEPTANCE_VERSION } from "../state/legal";
import { AppRoot } from "./AppRoot";

const STORE_KEY = "vr.settings.v1";

// AppRoot's own job is JUST the gate/app routing decision — App itself has its own exhaustive suite
// in App.test.tsx, so it's stubbed here to keep this file's mocking surface small and focused.
vi.mock("./App", () => ({
  App: () => <div data-testid="app-shell">app shell</div>,
}));

const settingsMirror = vi.hoisted(() => ({
  get: vi.fn(async () => null as string | null),
  set: vi.fn(async () => {}),
}));
const qaMode = vi.hoisted(() => ({ value: false }));
vi.mock("../state/tauriBridge", () => ({
  getSettingsMirror: settingsMirror.get,
  setSettingsMirror: settingsMirror.set,
  // Most gate tests exercise the real (non-QA) legal-gate path; the QA-bypass test flips this on.
  isBrowserQaMode: () => qaMode.value,
}));

const win = vi.hoisted(() => ({
  setSize: vi.fn(async () => {}),
  center: vi.fn(async () => {}),
  setFullscreen: vi.fn(async () => {}),
  unmaximize: vi.fn(async () => {}),
  setResizable: vi.fn(async () => {}),
  setMaximizable: vi.fn(async () => {}),
  maximize: vi.fn(async () => {}),
  setBackgroundColor: vi.fn(async () => {}),
  onResized: vi.fn(async () => () => {}),
  show: vi.fn(async () => {}),
  destroy: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => win,
  LogicalSize: class MockLogicalSize {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
  },
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => {
    throw new Error("no tauri bridge in tests");
  }),
}));

function renderRoot() {
  return render(
    <SettingsProvider>
      <AppRoot />
    </SettingsProvider>,
  );
}

beforeEach(() => {
  // AppRoot's own resize/destroy helpers early-return outside a real Tauri webview; flag this jsdom
  // environment as "inside Tauri" so those calls actually reach the mocked window API above.
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  settingsMirror.get.mockReset().mockResolvedValue(null);
  settingsMirror.set.mockReset().mockResolvedValue(undefined);
  win.setSize.mockClear();
  win.center.mockClear();
  win.setFullscreen.mockClear();
  win.unmaximize.mockClear();
  win.setResizable.mockClear();
  win.setMaximizable.mockClear();
  win.maximize.mockClear();
  win.setBackgroundColor.mockClear();
  win.onResized.mockClear();
  win.show.mockClear();
  win.destroy.mockClear();
});

describe("AppRoot — legal gate routing", () => {
  it("renders the legal gate at its locked size instead of the app shell when acceptance is missing", async () => {
    renderRoot();
    await waitFor(() => expect(win.show).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /agree/i })).toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(win.setFullscreen).toHaveBeenCalledWith(false);
    expect(win.unmaximize).toHaveBeenCalled();
    expect(win.setResizable).toHaveBeenCalledWith(false);
    expect(win.setMaximizable).toHaveBeenCalledWith(false);
    expect(win.setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 960, height: 560 }));
    expect(win.center).toHaveBeenCalled();
    expect(win.unmaximize).toHaveBeenCalledBefore(win.setSize);
    expect(win.setResizable).toHaveBeenCalledBefore(win.setSize);
    expect(win.setSize).toHaveBeenCalledBefore(win.show);
  });

  it("skips the legal gate and renders the app shell in browser QA mode even when acceptance is missing", () => {
    qaMode.value = true;
    try {
      renderRoot();
      expect(screen.getByTestId("app-shell")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /agree/i })).not.toBeInTheDocument();
    } finally {
      qaMode.value = false;
    }
  });

  it("renders the checkbox unticked and Agree disabled by default", () => {
    renderRoot();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("button", { name: /agree/i })).toBeDisabled();
  });

  it("uses ViewRight's real trust line and sources document links from legal-manifest.json", () => {
    renderRoot();
    expect(screen.getByText(/works on the documents already on your disk/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /product schedule/i })).toHaveAttribute(
      "href",
      "https://viewright.cc/legal/product-schedule/",
    );
    // The privacy notice deliberately lives at /privacy/, not /legal/privacy/ — proves this isn't a
    // hardcoded "/legal/<slug>/" pattern.
    expect(screen.getByRole("link", { name: /privacy notice/i })).toHaveAttribute(
      "href",
      "https://viewright.cc/privacy/",
    );
  });

  it("shows the re-acceptance headline when a stale prior receipt exists in settings", () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        legalAcceptanceVersion: "viewright-2020-01-01-v1",
        legalAcceptedAt: "2020-01-01T00:00:00.000Z",
        legalEligibilityBasis: "individual",
        legalMaterialSha256: "stale-hash",
      }),
    );
    renderRoot();
    expect(screen.getByText(/terms below have changed/i)).toBeInTheDocument();
  });

  it("does NOT re-prompt when the receipt is already current", () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        legalAcceptanceVersion: REQUIRED_LEGAL_ACCEPTANCE_VERSION,
        legalAcceptedAt: "2026-07-17T09:00:00.000Z",
        legalEligibilityBasis: "individual",
        legalMaterialSha256: LEGAL_MATERIAL_SHA256,
      }),
    );
    renderRoot();
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /agree/i })).not.toBeInTheDocument();
  });

  it("restores workspace controls, maximizes, persists receipt, and swaps to app after Agree", async () => {
    renderRoot();

    fireEvent.click(screen.getByRole("radio", { name: /for myself/i }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /agree/i }));

    await waitFor(() => expect(screen.getByTestId("app-shell")).toBeInTheDocument());

    expect(win.setFullscreen).toHaveBeenCalledWith(false);
    expect(win.setResizable).toHaveBeenCalledWith(true);
    expect(win.setMaximizable).toHaveBeenCalledWith(true);
    expect(win.maximize).toHaveBeenCalled();
    expect(win.setResizable).toHaveBeenCalledBefore(win.maximize);
    expect(win.setMaximizable).toHaveBeenCalledBefore(win.maximize);

    const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    expect(stored.legalAcceptanceVersion).toBe(REQUIRED_LEGAL_ACCEPTANCE_VERSION);
    expect(stored.legalMaterialSha256).toBe(LEGAL_MATERIAL_SHA256);
    expect(stored.legalEligibilityBasis).toBe("individual");
    expect(typeof stored.legalAcceptedAt).toBe("string");
    expect(() => new Date(stored.legalAcceptedAt).toISOString()).not.toThrow();
    expect(new Date(stored.legalAcceptedAt).toISOString()).toBe(stored.legalAcceptedAt);
  });

  it("passes the enterprise basis through to the persisted receipt", async () => {
    renderRoot();
    fireEvent.click(screen.getByRole("radio", { name: /for an organization/i }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /agree/i }));

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
      expect(stored.legalEligibilityBasis).toBe("enterprise");
    });
  });

  it("destroys the window on Quit without persisting any acceptance", async () => {
    renderRoot();
    fireEvent.click(screen.getByRole("button", { name: /quit/i }));

    await waitFor(() => expect(win.destroy).toHaveBeenCalledTimes(1));
    const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    expect(stored.legalAcceptanceVersion ?? "").toBe("");
  });

  it("prepares a current-receipt launch as a maximized workspace before reveal", async () => {
    vi.resetModules();
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        legalAcceptanceVersion: REQUIRED_LEGAL_ACCEPTANCE_VERSION,
        legalAcceptedAt: "2026-07-17T09:00:00.000Z",
        legalEligibilityBasis: "individual",
        legalMaterialSha256: LEGAL_MATERIAL_SHA256,
      }),
    );
    const [{ AppRoot: FreshAppRoot }, { SettingsProvider: FreshSettingsProvider }] =
      await Promise.all([import("./AppRoot"), import("../settings/settings")]);

    render(
      <FreshSettingsProvider>
        <FreshAppRoot />
      </FreshSettingsProvider>,
    );

    await waitFor(() => expect(win.show).toHaveBeenCalled());
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(win.setFullscreen).toHaveBeenCalledWith(false);
    expect(win.setResizable).toHaveBeenCalledWith(true);
    expect(win.setMaximizable).toHaveBeenCalledWith(true);
    expect(win.maximize).toHaveBeenCalledBefore(win.show);
  });
});
