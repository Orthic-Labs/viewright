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
});
