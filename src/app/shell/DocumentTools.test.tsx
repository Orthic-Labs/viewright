// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../../documents/types";
import { SettingsProvider } from "../../settings/settings";
import { DocumentTools } from "./DocumentTools";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const doc = (format: LoadedDocument["format"]) =>
  ({ path: `/t/a.${format}`, displayName: "a", format, content: "" }) as LoadedDocument;

const renderTools = (format: LoadedDocument["format"], view: "preview" | "source" = "preview") =>
  render(
    <SettingsProvider>
      <DocumentTools
        doc={doc(format)}
        view={view}
        inspectorOpen={false}
        onToggleInspector={vi.fn()}
      />
    </SettingsProvider>,
  );

describe("DocumentTools reading font", () => {
  it("sets the document font from the Aa menu without touching the interface font", () => {
    renderTools("md");
    fireEvent.click(screen.getByRole("button", { name: "Text size" }));
    const geist = screen.getByRole("radio", { name: "Geist" });
    expect(screen.getByRole("radio", { name: "Sentient" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(geist);

    expect(geist).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.style.getPropertyValue("--doc-font")).toBe(
      "'Geist', system-ui, sans-serif",
    );
    expect(document.documentElement.style.getPropertyValue("--app-font")).toBe("");
    // Monospace faces stay for code and source, not reading.
    expect(screen.queryByRole("radio", { name: "JetBrains Mono" })).toBeNull();
  });

  it("offers no reading font on source surfaces", () => {
    renderTools("md", "source");
    fireEvent.click(screen.getByRole("button", { name: "Text size" }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
