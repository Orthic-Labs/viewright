// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { SettingsProvider } from "./settings";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("SettingsPanel editor settings", () => {
  it("migrates the old copper default to the ViewRight brand paper theme", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ themeId: "ink-copper" }));

    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").themeId).toBe("viewright-paper");
  });

  it("preserves an explicitly customized copper theme", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ themeId: "ink-copper", customPrimary: "#C46A3D" }));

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
    expect(root.style.getPropertyValue("--paper-rgb")).toBe("34 34 34");
    expect(root.style.getPropertyValue("--panel-2-rgb")).toBe("237 232 222");
    expect(root.style.getPropertyValue("--chrome-paper-rgb")).toBe("247 244 238");
    expect(root.style.getPropertyValue("--chrome-2-rgb")).toBe("29 49 74");
  });

  it("applies reading font choices to the document CSS variable", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Geist" }));

    expect(document.documentElement.style.getPropertyValue("--doc-font")).toBe("'Geist', system-ui, sans-serif");
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").fontFamily).toBe("geist");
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

    expect(screen.getByText("Spell check")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "off" })[0]);

    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").spellcheck).toBe(false);
  });

  it("uses primary text color for selected segmented settings", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    expect(screen.getByRole("button", { name: "normal" })).toHaveClass("text-paper");
    expect(screen.getByRole("button", { name: "normal" })).not.toHaveClass("text-copper-hi");
  });

  it("shows product contact and license details in About", () => {
    render(
      <SettingsProvider>
        <SettingsPanel onClose={vi.fn()} />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "About" }));

    expect(screen.getByText("License: Proprietary Evaluation License")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "hello@viewright.cc" })).toHaveAttribute("href", "mailto:hello@viewright.cc");
    expect(screen.getByRole("link", { name: "viewright.cc" })).toHaveAttribute("href", "https://viewright.cc");
  });
});
