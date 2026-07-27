// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider, useSettings } from "./settings";

const settingsMirror = vi.hoisted(() => ({
  get: vi.fn(async () => null as string | null),
  set: vi.fn(async () => {}),
}));

vi.mock("../state/tauriBridge", () => ({
  getSettingsMirror: settingsMirror.get,
  setMacShellMaterial: vi.fn(async () => false),
  setSettingsMirror: settingsMirror.set,
}));

const STORE_KEY = "vr.settings.v1";

function Probe() {
  const { settings, update } = useSettings();
  return (
    <div>
      <span data-testid="theme">{settings.themeId}</span>
      <button type="button" onClick={() => update({ themeId: "midnight" })}>
        change
      </button>
    </div>
  );
}

function renderProbe() {
  return render(
    <SettingsProvider>
      <Probe />
    </SettingsProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  settingsMirror.get.mockReset().mockResolvedValue(null);
  settingsMirror.set.mockReset().mockResolvedValue(undefined);
});

describe("settings durability mirror (V-I)", () => {
  it("hydrates from the SQLite mirror when localStorage is empty", async () => {
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    settingsMirror.get.mockResolvedValue(
      JSON.stringify({
        themeId: "auto",
        brandDefaultMigrated: true,
        appFontDefaultMigrated: true,
        fontFamily: "spline-sans-mono",
      }),
    );

    renderProbe();

    await waitFor(() => expect(settingsMirror.get).toHaveBeenCalledWith(STORE_KEY));
    await waitFor(() => expect(screen.getByTestId("theme")).toHaveTextContent("auto"));

    // Hydrated value must be written back to localStorage so it's the fast path next launch.
    await waitFor(() => {
      const raw = localStorage.getItem(STORE_KEY);
      expect(raw).not.toBeNull();
      expect(JSON.parse(raw as string).themeId).toBe("auto");
    });
  });

  it("never calls the mirror when localStorage already has a value (local wins)", async () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        themeId: "ink-copper",
        brandDefaultMigrated: true,
        appFontDefaultMigrated: true,
        fontFamily: "spline-sans-mono",
        customPrimary: "#ff0000",
      }),
    );

    renderProbe();

    await screen.findByTestId("theme");
    expect(settingsMirror.get).not.toHaveBeenCalled();
  });

  it("double-writes on save: localStorage synchronously, mirror fire-and-forget", async () => {
    renderProbe();
    await screen.findByTestId("theme");

    // Let the initial hydration-decision effect settle before asserting on subsequent writes.
    await waitFor(() => expect(localStorage.getItem(STORE_KEY)).not.toBeNull());
    settingsMirror.set.mockClear();

    await act(async () => {
      screen.getByRole("button", { name: "change" }).click();
    });

    expect(screen.getByTestId("theme")).toHaveTextContent("midnight");
    const raw = localStorage.getItem(STORE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string).themeId).toBe("midnight");

    await waitFor(() => expect(settingsMirror.set).toHaveBeenCalled());
    const [key, value] = settingsMirror.set.mock.calls.at(-1) as [string, string];
    expect(key).toBe(STORE_KEY);
    expect(JSON.parse(value).themeId).toBe("midnight");
  });

  it("QA/browser mode stays untouched: a null mirror result never overwrites defaults", async () => {
    settingsMirror.get.mockResolvedValue(null);

    renderProbe();

    await waitFor(() => expect(settingsMirror.get).toHaveBeenCalled());
    // Default theme from settings.tsx's DEFAULTS (light preset) — mirror had nothing to hydrate.
    expect(screen.getByTestId("theme").textContent).not.toBe("");
  });
});
