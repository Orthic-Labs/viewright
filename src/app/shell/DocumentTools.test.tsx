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

  it("defaults existing settings to full width & makes a reading column opt-in", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ readingWidthPx: 900 }));
    renderTools("md");
    fireEvent.click(screen.getByRole("button", { name: "Text size" }));
    const full = screen.getByRole("button", { name: "Full width" });
    const column = screen.getByRole("button", { name: "Reading column" });
    expect(full).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.style.getPropertyValue("--doc-measure")).toBe("100cqi");
    expect(screen.queryByRole("slider", { name: "Reading column width" })).toBeNull();
    fireEvent.click(column);
    expect(column).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("slider", { name: "Reading column width" })).toHaveValue("900");
    expect(document.documentElement.style.getPropertyValue("--doc-measure")).toBe("900px");
    fireEvent.click(full);
    expect(document.documentElement.style.getPropertyValue("--doc-measure")).toBe("100cqi");
    expect(JSON.parse(localStorage.getItem("vr.settings.v1")!).readingWidthMode).toBe("full");
  });

  it("restores an explicitly selected reading column", () => {
    localStorage.setItem(
      "vr.settings.v1",
      JSON.stringify({ readingWidthPx: 700, readingWidthMode: "column" }),
    );
    renderTools("md");
    fireEvent.click(screen.getByRole("button", { name: "Text size" }));
    expect(screen.getByRole("button", { name: "Reading column" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(document.documentElement.style.getPropertyValue("--doc-measure")).toBe("700px");
  });

  it("offers no reading font on source surfaces", () => {
    renderTools("md", "source");
    fireEvent.click(screen.getByRole("button", { name: "Text size" }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
