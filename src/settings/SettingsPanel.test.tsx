// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SettingsPanel } from "./SettingsPanel";
import { SettingsProvider } from "./settings";
import * as platform from "../platform";

const openExternal = vi.fn(async () => {});
const secureStore = vi.hoisted(() => ({
  delete: vi.fn(async () => false),
  get: vi.fn(async () => null),
  set: vi.fn(async () => false),
}));
const settingsMirror = vi.hoisted(() => ({
  get: vi.fn(async () => null as string | null),
  set: vi.fn(async () => {}),
}));
const updaterCheck = vi.hoisted(() => vi.fn(async () => null));
const updaterRelaunch = vi.hoisted(() => vi.fn(async () => {}));
const nativeLicense = vi.hoisted(() => ({
  inTauri: vi.fn(() => false),
  fileAssociationStatus: vi.fn(async () => ({ formats: [] })),
  openFileAssociationSettings: vi.fn(async () => {}),
  setFileAssociationDefaults: vi.fn(async () => ({ formats: [], allSet: false })),
  lifecycle: vi.fn(async () => ({ kind: "active_lifetime", isPro: true })),
  refresh: vi.fn(async () => {}),
}));

const packageVersion = (
  JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as { version: string }
).version;

vi.mock("@tauri-apps/plugin-updater", () => ({ check: updaterCheck }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: updaterRelaunch }));

vi.mock("../state/tauriBridge", () => ({
  deleteSecureUpdateLicense: secureStore.delete,
  getLicenseLifecycleSnapshot: nativeLicense.lifecycle,
  getOrCreateSecureDeviceId: vi.fn(async () => ({ id: "native-device" })),
  getSecureUpdateLicense: secureStore.get,
  getSettingsMirror: settingsMirror.get,
  fileAssociationStatus: nativeLicense.fileAssociationStatus,
  inTauri: nativeLicense.inTauri,
  isBrowserQaMode: () => false,
  openFileAssociationSettings: nativeLicense.openFileAssociationSettings,
  openExternal: (url: string) => openExternal(url),
  refreshAndReanchorLicense: nativeLicense.refresh,
  setSecureUpdateLicense: secureStore.set,
  setFileAssociationDefaults: nativeLicense.setFileAssociationDefaults,
  setSettingsMirror: settingsMirror.set,
}));

function renderSettingsPanel(onClose = vi.fn()) {
  return render(
    <SettingsProvider>
      <SettingsPanel onClose={onClose} />
    </SettingsProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  openExternal.mockClear();
  secureStore.delete.mockReset().mockResolvedValue(false);
  secureStore.get.mockReset().mockResolvedValue(null);
  secureStore.set.mockReset().mockResolvedValue(false);
  settingsMirror.get.mockReset().mockResolvedValue(null);
  settingsMirror.set.mockReset().mockResolvedValue(undefined);
  updaterCheck.mockReset().mockResolvedValue(null);
  updaterRelaunch.mockReset().mockResolvedValue(undefined);
  nativeLicense.inTauri.mockReset().mockReturnValue(false);
  nativeLicense.fileAssociationStatus.mockReset().mockResolvedValue({ formats: [] });
  nativeLicense.openFileAssociationSettings.mockReset().mockResolvedValue(undefined);
  nativeLicense.setFileAssociationDefaults
    .mockReset()
    .mockResolvedValue({ formats: [], allSet: false });
  nativeLicense.lifecycle.mockReset().mockResolvedValue({ kind: "active_lifetime", isPro: true });
  nativeLicense.refresh.mockReset().mockResolvedValue(undefined);
});

describe("SettingsPanel editor settings", () => {
  it("migrates the old copper default to the ViewRight brand paper theme", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ themeId: "ink-copper" }));

    renderSettingsPanel();

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").themeId).toBe(
      "viewright-paper",
    );
  });

  it("preserves an explicitly customized copper theme", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({ themeId: "ink-copper", customPrimary: "#C46A3D" }),
    );

    renderSettingsPanel();

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").themeId).toBe("ink-copper");
  });

  it("publishes RGB theme channels for opacity-aware text and surface utilities", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ themeId: "viewright-paper" }));

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );

    const root = document.documentElement;
    expect(root.style.getPropertyValue("--paper-rgb")).toBe("33 28 24");
    expect(root.style.getPropertyValue("--panel-2-rgb")).toBe("243 238 230");
    // Paper's chrome is warm cream-grey with dark text (it was navy with light text).
    expect(root.style.getPropertyValue("--chrome-paper-rgb")).toBe("33 28 24");
    expect(root.style.getPropertyValue("--chrome-2-rgb")).toBe("224 216 203");
  });

  it("uses Inter as the default app UI font while keeping document typography separate", () => {
    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );

    expect(document.documentElement.style.getPropertyValue("--app-font")).toBe(
      "'Inter', system-ui, sans-serif",
    );
    expect(document.documentElement.style.getPropertyValue("--doc-font")).toBe(
      '"Sentient", Georgia, serif',
    );
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe("inter");
  });

  it("migrates the old brand app-font default forward to the Inter UI default", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({ fontFamily: "sentient", brandDefaultMigrated: true }),
    );

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );

    const saved = JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}");
    // Chains through both migrations: sentient → mono → Inter.
    expect(saved.fontFamily).toBe("inter");
    expect(saved.appFontDefaultMigrated).toBe(true);
    expect(saved.appFontInterMigrated).toBe(true);
  });

  it("moves a user still on the previous mono default onto Inter, but keeps an explicit choice", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({
        fontFamily: "spline-sans-mono",
        brandDefaultMigrated: true,
        appFontDefaultMigrated: true,
      }),
    );
    const { unmount } = render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe("inter");
    unmount();

    // An explicitly chosen family is never rewritten by the migration.
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({
        fontFamily: "geist",
        brandDefaultMigrated: true,
        appFontDefaultMigrated: true,
      }),
    );
    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe("geist");
  });

  it("applies font choices to the app CSS variable without changing document fonts", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Typography" }));
    fireEvent.click(screen.getByRole("button", { name: "Geist" }));

    expect(document.documentElement.style.getPropertyValue("--app-font")).toBe(
      "'Geist', system-ui, sans-serif",
    );
    expect(document.documentElement.style.getPropertyValue("--doc-font")).toBe(
      '"Sentient", Georgia, serif',
    );
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe("geist");
  });

  it("opens on About and groups app tools before preferences", () => {
    const onClose = vi.fn();
    renderSettingsPanel(onClose);

    expect(screen.getByRole("dialog", { name: "Settings" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "About" })).toHaveClass("bg-panel-2");
    expect(screen.getByRole("button", { name: "About" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText(/Your documents, opened locally/)).toBeInTheDocument();
    expect(screen.getByText("App updates")).toBeInTheDocument();
    expect(screen.getByText("Update license")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Updates" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "About" })).not.toBeInTheDocument();
    expect(screen.getByText("App")).toBeInTheDocument();
    expect(screen.getByText("Preferences")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "File associations" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Build /)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Appearance" })).not.toBeInTheDocument();
    expect(screen.queryByText("App font")).not.toBeInTheDocument();
    expect(screen.queryByText("Spell check")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Theme" }));
    expect(screen.getByRole("button", { name: "Theme: Paper" })).toBeInTheDocument();
    expect(screen.queryByText("Shell")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Typography" }));
    expect(screen.getByText("App font")).toBeInTheDocument();
    expect(screen.queryByText("Theme presets")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(screen.getByText("Spell check")).toBeInTheDocument();
    expect(screen.getByText("Word wrap")).toBeInTheDocument();
    expect(screen.queryByText("App font")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "About" }));
    expect(screen.getByText("Update license")).toBeInTheDocument();
    expect(screen.queryByText("Spell check")).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("dialog", { name: "Settings" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows compact file associations as its own native app section", async () => {
    vi.spyOn(platform, "isMac").mockReturnValue(true);
    nativeLicense.inTauri.mockReturnValue(true);
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "File associations" }));

    expect(screen.getByText("Open by default")).toBeInTheDocument();
    expect(screen.getByText("Select all formats")).toBeInTheDocument();
    expect(screen.queryByText("macOS file associations")).not.toBeInTheDocument();
    expect(await screen.findByText("86 file types")).toBeVisible();
  });

  it("shows the same dedicated section on Windows without macOS-only controls", async () => {
    vi.spyOn(platform, "isMac").mockReturnValue(false);
    vi.spyOn(platform, "isWindows").mockReturnValue(true);
    nativeLicense.inTauri.mockReturnValue(true);
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "File associations" }));

    expect(screen.getByText("Open by default")).toBeInTheDocument();
    expect(screen.getByText(/Windows protects default-app choices/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Windows Default Apps" })).toBeVisible();
    expect(screen.queryByText("Select all formats")).not.toBeInTheDocument();
  });

  it("keeps keyboard focus inside the settings dialog", () => {
    renderSettingsPanel();

    const dialog = screen.getByRole("dialog", { name: "Settings" });
    const first = screen.getByRole("button", { name: "About" });
    const last = screen.getByRole("link", { name: "Third-party Notices" });

    last.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(first).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("applies one theme to shell and documents, with finite accent colors", () => {
    renderSettingsPanel();
    fireEvent.click(screen.getByRole("button", { name: "Theme" }));

    fireEvent.click(screen.getByRole("button", { name: "Theme: Black & Grey" }));
    fireEvent.click(screen.getByRole("button", { name: "Interface accent: Iris" }));
    fireEvent.click(screen.getByRole("button", { name: "Code accent: Teal" }));

    const saved = JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}");
    expect(saved.themeId).toBe("black-grey");
    expect(saved.shellThemeId ?? null).toBeNull();
    expect(saved.bodyThemeId ?? null).toBeNull();
    expect(saved.primaryAccentId).toBe("iris");
    expect(saved.secondaryAccentId).toBe("teal");

    const root = document.documentElement;
    expect(root.style.getPropertyValue("--chrome")).toBe("#050608");
    expect(root.style.getPropertyValue("--ink")).toBe("#101216");
    // Black & Grey is dark, so the accents resolve to their dark-mode variants.
    expect(root.style.getPropertyValue("--copper")).toBe("#A78BFA");
    expect(root.style.getPropertyValue("--accent-2")).toBe("#5EC8C8");
    expect(document.querySelector("[data-settings-shell]")).toHaveClass("vr-chrome", "bg-panel");
    expect(document.querySelector("[data-settings-body]")).toHaveClass("bg-ink");
  });

  it("accepts rgb and rgba custom colors when publishing opacity channels", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({
        themeId: "viewright-paper",
        customPrimary: "rgb(12, 34, 56)",
        customSecondary: "rgba(98, 76, 54, 0.5)",
      }),
    );

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );

    const root = document.documentElement;
    expect(root.style.getPropertyValue("--copper-rgb")).toBe("12 34 56");
    expect(root.style.getPropertyValue("--copper-hi-rgb")).toBe("12 34 56");
    expect(root.style.getPropertyValue("--accent-2-rgb")).toBe("98 76 54");
  });

  it.each([
    [{ themeId: "parchment-sienna" }, "viewright-paper"],
    [{ themeId: "viewright-night" }, "black-grey"],
    [{ themeId: "slate-amber" }, "black-grey"],
    [
      { themeId: "auto", shellThemeId: "viewright-night", bodyThemeId: "daylight-slate" },
      "viewright-paper",
    ],
    [{ themeId: "no-such-theme" }, "viewright-paper"],
  ])("migrates removed or split theme settings %j to %s", (stored, expected) => {
    localStorage.setItem("vr.settings.v1", JSON.stringify(stored));
    renderSettingsPanel();
    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    fireEvent.click(screen.getByRole("button", { name: "Spell check off" })); // force a save
    const saved = JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}");
    expect(saved.themeId).toBe(expected);
    expect(saved.shellThemeId ?? null).toBeNull();
    expect(saved.bodyThemeId ?? null).toBeNull();
  });

  it("persists the spellcheck toggle", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(screen.getByText("Spell check")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spell check off" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").spellcheck).toBe(false);
  });

  it("persists the session restore toggle", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Privacy" }));
    expect(screen.getByText("Session restore")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Session restore off" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").restoreSession).toBe(false);
  });

  it("uses primary text color for selected segmented settings", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Typography" }));
    expect(screen.getByRole("button", { name: "Normal reading contrast" })).toHaveClass(
      "text-paper",
    );
    expect(screen.getByRole("button", { name: "Normal reading contrast" })).not.toHaveClass(
      "text-copper-hi",
    );
  });

  it("shows product contact and license details in About", () => {
    renderSettingsPanel();

    const desktopLicense = screen.getByText("Right Suite Desktop License v1.0");
    const appUpdates = screen.getByText("App updates");
    const updateLicense = screen.getByText("Update license");

    expect(desktopLicense).toBeInTheDocument();
    expect(appUpdates.compareDocumentPosition(updateLicense)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(updateLicense.compareDocumentPosition(desktopLicense)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(
      screen.getAllByText(new RegExp(`^ViewRight ${packageVersion.replaceAll(".", "\\.")}$`)),
    ).toHaveLength(1);
    expect(document.querySelector("[data-update-license]")).toHaveClass("mt-auto");
    expect(screen.getByRole("link", { name: "hello@viewright.cc" })).toHaveAttribute(
      "href",
      "mailto:hello@viewright.cc",
    );
    expect(screen.getByRole("link", { name: "viewright.cc" })).toHaveAttribute(
      "href",
      "https://viewright.cc",
    );
  });

  it("lays theme controls out as four full-width rows", () => {
    renderSettingsPanel();
    fireEvent.click(screen.getByRole("button", { name: "Theme" }));

    const rows = Array.from(document.querySelectorAll("[data-theme-row]")).map((row) =>
      row.getAttribute("data-theme-row"),
    );
    expect(rows).toEqual(["Theme", "Interface accent", "Code accent"]);
  });

  it("shows the Pro nudge from public RightApps metadata without a GitHub fallback", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        schema: 1,
        appKey: "viewright",
        platform: "windows",
        patchVersion: null,
        updateVersion: "0.2.0",
      }),
    } as Response);

    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(
      await screen.findByText("An update license is required for this channel."),
    ).toBeInTheDocument();
    expect(openExternal).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Download public installer" }),
    ).not.toBeInTheDocument();
  });

  it("checks for updates from Updates and opens a newer public release fallback", async () => {
    updaterCheck.mockRejectedValueOnce(new Error("updater unavailable"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        schema: 1,
        appKey: "viewright",
        platform: "windows",
        patchVersion: "0.2.0",
        updateVersion: null,
      }),
    } as Response);

    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(
      await screen.findByText("ViewRight 0.2.0 is available as a manual download."),
    ).toBeInTheDocument();
    expect(openExternal).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Download public installer" }));
    expect(openExternal).toHaveBeenCalledWith(
      "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/current/ViewRight_x64-setup.exe",
    );
  });

  it("distinguishes a downloaded update installation failure and offers recovery", async () => {
    updaterCheck.mockResolvedValueOnce({
      version: "0.2.0",
      rawJson: { tier: "patch" },
      downloadAndInstall: vi.fn(async () => {
        throw new Error("Failed to move the new app into place");
      }),
    });
    updaterCheck.mockResolvedValueOnce({
      version: "0.2.0",
      rawJson: { tier: "patch" },
      downloadAndInstall: vi.fn(async () => {}),
    });

    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Install & relaunch" }));

    expect(
      await screen.findByText(
        "The update downloaded, but ViewRight couldn't replace the installed app.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't check releases.")).not.toBeInTheDocument();
    expect(screen.getByText(/Failed to move the new app into place/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try install again" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Download signed installer" }));
    expect(openExternal).toHaveBeenCalledWith(
      "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/current/ViewRight_x64-setup.exe",
    );

    fireEvent.click(screen.getByRole("button", { name: "Try install again" }));
    await waitFor(() => expect(updaterRelaunch).toHaveBeenCalledOnce());
  });

  it("reports current when RightApps has no release for this platform", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        schema: 1,
        appKey: "viewright",
        platform: "windows",
        patchVersion: null,
        updateVersion: null,
      }),
    } as Response);

    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(await screen.findByText("You’re up to date.")).toBeInTheDocument();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens the update license purchase page", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("button", { name: "Buy update license" }));

    expect(openExternal).toHaveBeenCalledWith("https://viewright.cc/pricing/");
  });

  it("activates and stores a one-device update license", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        activationToken: "act_abc",
        licenseId: "lic_123",
        message: "Activated",
        ok: true,
        status: "active",
        updatesUntil: null,
      }),
    } as Response);

    renderSettingsPanel();

    fireEvent.change(screen.getByLabelText("Update license key"), {
      target: { value: "VR-TEST-KEY" },
    });
    // V-A: Activate is disabled ("Preparing...") until the keyring device-id reconcile settles —
    // wait for the real button before clicking it.
    fireEvent.click(await screen.findByRole("button", { name: "Activate" }));

    expect(await screen.findByText("Lifetime updates active on this device")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buy update license" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activate" })).not.toBeInTheDocument();
    expect(screen.getByText("Plan")).toBeInTheDocument();
    expect(screen.getByText("Lifetime updates — active")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove license" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Update license key")).not.toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem("vr.updateLicense.v1") ?? "{}");
    expect(stored.activationToken).toBe("act_abc");
    expect(stored.key).toBeUndefined();
    expect(stored.status).toBe("active");
    expect(stored.licenseId).toBe("lic_123");
  });

  it("stores activation in secure storage when the desktop backend is available", async () => {
    nativeLicense.inTauri.mockReturnValue(true);
    secureStore.set.mockResolvedValue(true);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        activationToken: "act_secure",
        licenseId: "lic_secure",
        ok: true,
        status: "active",
      }),
    } as Response);

    renderSettingsPanel();

    fireEvent.change(screen.getByLabelText("Update license key"), {
      target: { value: "VR-SECURE-KEY" },
    });
    // V-A: wait for the keyring device-id reconcile to settle before the button is clickable.
    fireEvent.click(await screen.findByRole("button", { name: "Activate" }));

    expect(await screen.findByText("Lifetime updates active on this device")).toBeInTheDocument();
    expect(secureStore.set).toHaveBeenCalledWith(
      expect.objectContaining({
        activationToken: "act_secure",
        key: undefined,
        licenseId: "lic_secure",
        status: "active",
      }),
    );
    expect(localStorage.getItem("vr.updateLicense.v1")).toBeNull();
  });

  it("does not label an unverified saved lifetime license as both Free and active", async () => {
    nativeLicense.inTauri.mockReturnValue(true);
    nativeLicense.lifecycle.mockResolvedValue({ kind: "free", isPro: false });
    secureStore.get.mockResolvedValue({
      activationToken: "act_saved",
      deviceId: "native-device",
      licenseId: "lic_saved",
      licenseKind: "lifetime",
      message: "A current signed update license is required.",
      signedToken: "signed_saved",
      status: "active",
    });

    renderSettingsPanel();

    expect(await screen.findByText("Update license needs verification")).toBeInTheDocument();
    expect(screen.getByText("Lifetime updates — verification required")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify purchase" })).toBeInTheDocument();
    expect(screen.queryByText("Free public build")).not.toBeInTheDocument();
    expect(
      screen.queryByText("A current signed update license is required."),
    ).not.toBeInTheDocument();
  });

  it("automatically refreshes a saved paid license with an invalid native snapshot", async () => {
    nativeLicense.inTauri.mockReturnValue(true);
    nativeLicense.lifecycle
      .mockResolvedValueOnce({
        kind: "invalid",
        isPro: false,
        message: "A current signed update license is required.",
      })
      .mockResolvedValueOnce({ kind: "active_lifetime", isPro: true });
    secureStore.get.mockResolvedValue({
      activationToken: "act_saved",
      deviceId: "native-device",
      licenseId: "lic_saved",
      licenseKind: "lifetime",
      signedToken: "signed_saved",
      status: "active",
    });

    renderSettingsPanel();

    expect(await screen.findByText("Lifetime updates active on this device")).toBeInTheDocument();
    expect(nativeLicense.refresh).toHaveBeenCalledOnce();
    expect(
      screen.queryByText("A current signed update license is required."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Free public build")).not.toBeInTheDocument();
  });

  it("does not mislabel an expired trial as a lifetime purchase needing verification", async () => {
    nativeLicense.inTauri.mockReturnValue(true);
    nativeLicense.lifecycle.mockResolvedValue({ kind: "expired_trial", isPro: false });
    secureStore.get.mockResolvedValue({
      deviceId: "native-device",
      licenseKind: "trial",
      status: "active",
    });

    renderSettingsPanel();

    expect(await screen.findByText("Update trial expired")).toBeInTheDocument();
    expect(screen.getByText("Trial updates — expired")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verify purchase" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Lifetime updates/)).not.toBeInTheDocument();
  });

  it("offers the one-time online confirmation when a lifetime token reaches its signed boundary", async () => {
    nativeLicense.inTauri.mockReturnValue(true);
    nativeLicense.lifecycle
      .mockResolvedValueOnce({
        kind: "verification_required",
        isPro: false,
        confirmationDueAtUnix: 1_800_000_000,
      })
      .mockResolvedValueOnce({ kind: "active_lifetime", isPro: true });
    secureStore.get.mockResolvedValue({
      activationToken: "act_confirm",
      deviceId: "native-device",
      signedToken: "signed_confirm",
      status: "active",
      validUntil: null,
    });

    renderSettingsPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Verify purchase" }));

    await waitFor(() => expect(nativeLicense.refresh).toHaveBeenCalledOnce());
    expect(await screen.findByText("Lifetime updates active on this device")).toBeInTheDocument();
  });

  it("persists automatic update check preference", () => {
    renderSettingsPanel();

    fireEvent.click(screen.getByRole("switch", { name: "Automatic update checks" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").autoCheckUpdates).toBe(true);
    expect(screen.getByRole("switch", { name: "Automatic update checks" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});
