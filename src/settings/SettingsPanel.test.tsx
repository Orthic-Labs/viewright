// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { SettingsProvider } from "./settings";

const openExternal = vi.fn(async () => {});
const secureStore = vi.hoisted(() => ({
  delete: vi.fn(async () => false),
  get: vi.fn(async () => null),
  set: vi.fn(async () => false),
}));

vi.mock("../state/bridge", () => ({
  deleteSecureValue: secureStore.delete,
  getSecureValue: secureStore.get,
  openExternal: (url: string) => openExternal(url),
  setSecureValue: secureStore.set,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  openExternal.mockClear();
  secureStore.delete.mockReset().mockResolvedValue(false);
  secureStore.get.mockReset().mockResolvedValue(null);
  secureStore.set.mockReset().mockResolvedValue(false);
});

describe("SettingsPanel editor settings", () => {
  it("migrates the old copper default to the ViewRight brand paper theme", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ themeId: "ink-copper" }));

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").themeId).toBe(
      "viewright-paper",
    );
  });

  it("preserves an explicitly customized copper theme", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({ themeId: "ink-copper", customPrimary: "#C46A3D" }),
    );

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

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
    expect(root.style.getPropertyValue("--panel-2-rgb")).toBe("237 232 223");
    expect(root.style.getPropertyValue("--chrome-paper-rgb")).toBe("247 243 236");
    expect(root.style.getPropertyValue("--chrome-2-rgb")).toBe("36 48 80");
  });

  it("uses Spline Sans Mono as the default app UI font while keeping document typography separate", () => {
    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>,
    );

    expect(document.documentElement.style.getPropertyValue("--app-font")).toBe(
      "'Spline Sans Mono', ui-monospace, monospace",
    );
    expect(document.documentElement.style.getPropertyValue("--doc-font")).toBe(
      '"Sentient", Georgia, serif',
    );
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe(
      "spline-sans-mono",
    );
  });

  it("migrates the old brand app-font default to the mono UI default", () => {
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
    expect(saved.fontFamily).toBe("spline-sans-mono");
    expect(saved.appFontDefaultMigrated).toBe(true);
  });

  it("applies font choices to the app CSS variable without changing document fonts", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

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

  it("shows theme, typography, and editor as first-level settings tabs", () => {
    const onClose = vi.fn();
    render(
      <SettingsProvider>
        <SettingsPanel onClose={onClose} />
      </SettingsProvider>,
    );

    expect(screen.getByRole("dialog", { name: "Settings" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Theme" })).toHaveClass("bg-panel-2");
    expect(screen.getByRole("button", { name: "Theme" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Theme presets")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Appearance" })).not.toBeInTheDocument();
    expect(screen.queryByText("App font")).not.toBeInTheDocument();
    expect(screen.queryByText("Spell check")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Typography" }));
    expect(screen.getByText("App font")).toBeInTheDocument();
    expect(screen.queryByText("Theme presets")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(screen.getByText("Spell check")).toBeInTheDocument();
    expect(screen.getByText("Word wrap")).toBeInTheDocument();
    expect(screen.queryByText("App font")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    expect(screen.getByText("Update license")).toBeInTheDocument();
    expect(screen.queryByText("Spell check")).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("dialog", { name: "Settings" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps keyboard focus inside the settings dialog", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    const dialog = screen.getByRole("dialog", { name: "Settings" });
    const first = screen.getByRole("button", { name: "Theme" });
    const last = screen.getByRole("button", { name: "Reset to defaults" });

    last.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(first).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("labels accent color pickers and resets custom colors", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    const primary = screen.getByLabelText("Primary accent color");
    fireEvent.change(primary, { target: { value: "#336699" } });

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").customPrimary).toBe(
      "#336699",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset Primary accent" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").customPrimary).toBeNull();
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

  it("persists the spellcheck toggle", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(screen.getByText("Spell check")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spell check off" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").spellcheck).toBe(false);
  });

  it("persists the session restore toggle", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Privacy" }));
    expect(screen.getByText("Session restore")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Session restore off" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").restoreSession).toBe(false);
  });

  it("uses primary text color for selected segmented settings", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Typography" }));
    expect(screen.getByRole("button", { name: "Normal reading contrast" })).toHaveClass(
      "text-paper",
    );
    expect(screen.getByRole("button", { name: "Normal reading contrast" })).not.toHaveClass(
      "text-copper-hi",
    );
  });

  it("shows product contact and license details in About", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "About" }));

    expect(screen.getByText("License: Proprietary Evaluation License")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "hello@viewright.cc" })).toHaveAttribute(
      "href",
      "mailto:hello@viewright.cc",
    );
    expect(screen.getByRole("link", { name: "viewright.cc" })).toHaveAttribute(
      "href",
      "https://viewright.cc",
    );
  });

  it("checks for updates from Updates and opens a newer public release fallback", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: "v0.2.0",
        html_url: "https://github.com/adrdsouza/viewright/releases/tag/v0.2.0",
      }),
    } as Response);

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(await screen.findByText("ViewRight v0.2.0 is available as a manual download.")).toBeInTheDocument();
    expect(openExternal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open release page" }));
    expect(openExternal).toHaveBeenCalledWith(
      "https://github.com/adrdsouza/viewright/releases/tag/v0.2.0",
    );
  });

  it("reports current from Updates when GitHub has no latest release yet", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response);

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(await screen.findByText("No newer release found.")).toBeInTheDocument();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens the update license purchase page", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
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

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.change(screen.getByLabelText("Update license key"), {
      target: { value: "VR-TEST-KEY" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));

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

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.change(screen.getByLabelText("Update license key"), {
      target: { value: "VR-SECURE-KEY" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));

    expect(await screen.findByText("Lifetime updates active on this device")).toBeInTheDocument();
    expect(secureStore.set).toHaveBeenCalledWith(
      "secure_update_license_set",
      expect.objectContaining({
        activationToken: "act_secure",
        key: undefined,
        licenseId: "lic_secure",
        status: "active",
      }),
    );
    expect(localStorage.getItem("vr.updateLicense.v1")).toBeNull();
  });

  it("persists automatic update check preference", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.click(screen.getByRole("button", { name: "Automatic update checks on" }));

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").autoCheckUpdates).toBe(true);
  });
});
