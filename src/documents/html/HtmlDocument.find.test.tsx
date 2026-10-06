// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import "./HtmlDocument.bridge-mock";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";

// documentPrinting.ts statically imports pdfjs-dist for the PDF print path; its canvas module
// references DOMMatrix at eval time, which jsdom doesn't provide. This test never prints a PDF, so a
// bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
import { FindBar } from "../../app/FindBar";
import { SettingsProvider } from "../../settings/settings";
import type { SearchProvider } from "../types";
import { HtmlDocument } from "./HtmlDocument";
import { makeProps, renderWithSettings, toggleSource } from "./HtmlDocument.test-utils";

const renderHtml = (overrides = {}) =>
  renderWithSettings(<HtmlDocument {...makeProps(overrides)} />);

describe("HtmlDocument find provider routing", () => {
  it("drawer-open leaves a working source provider as the CURRENT one (preview provider's cleanup doesn't clobber it)", async () => {
    const calls: (string | null)[] = [];
    let current: SearchProvider | null = null;
    const registerSearchProvider = vi.fn((p: SearchProvider | null) => {
      calls.push(p ? p.kind : null);
      current = p;
    });
    renderHtml({ view: "interactive", text: "<h1>Hello</h1>", registerSearchProvider });
    await waitFor(() => expect(calls.includes("html-preview")).toBe(true));
    toggleSource();
    await screen.findByRole("textbox");
    // The raw last call, including nulls, must be source; a trailing null would mean preview cleanup clobbered it.
    await waitFor(() => expect(calls[calls.length - 1]).toBe("source"));
    expect(current).not.toBeNull();
    expect(current?.kind).toBe("source");
    // And that provider actually finds in the source text ("<h1>Hello</h1>" -> "h1" appears twice).
    expect(current?.find("h1", { matchCase: false, wholeWord: false })).toEqual({
      count: 2,
      activeIndex: 0,
    });
  });
});

// Controlled callback-churn reproduction complements browser surface-transition coverage.
describe("HtmlDocument + FindBar integration - source-drawer find", () => {
  it("source find survives an onChange that changes identity every render (no provider churn)", async () => {
    function ChurnHarness() {
      const [, force] = useState(0);
      const [provider, setProvider] = useState<SearchProvider | null>(null);
      const text = "<h1>MailRight</h1> Gmail email";
      useEffect(() => {
        const id = setInterval(() => force((n) => n + 1), 25);
        return () => clearInterval(id);
      }, []);
      return (
        <SettingsProvider>
          <HtmlDocument
            {...makeProps({
              view: "interactive",
              text,
              onChange: () => {},
              registerSearchProvider: setProvider,
            })}
          />
          {provider && <FindBar provider={provider} onClose={() => {}} />}
        </SettingsProvider>
      );
    }
    render(<ChurnHarness />);
    toggleSource();
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), {
      timeout: 3000,
    });
  });
});
