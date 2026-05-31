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
