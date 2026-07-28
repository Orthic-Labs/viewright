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
import {
  makeProps,
  providersFrom,
  renderWithSettings,
  toggleSource,
} from "./HtmlDocument.test-utils";

const renderHtml = (overrides = {}) =>
  renderWithSettings(<HtmlDocument {...makeProps(overrides)} />);

describe("HtmlDocument find provider routing", () => {
  it("registers an html-preview provider in interactive mode with the drawer closed (find searches the rendered page)", async () => {
    const registerSearchProvider = vi.fn();
    renderHtml({ view: "interactive", registerSearchProvider });
    await waitFor(() => {
      expect(providersFrom(registerSearchProvider).some((p) => p.kind === "html-preview")).toBe(
        true,
      );
    });
  });

  it("hands find to the source drawer (a 'source' provider) when the drawer is open", async () => {
    const registerSearchProvider = vi.fn();
    renderHtml({ view: "interactive", registerSearchProvider });
    toggleSource();
    await screen.findByRole("textbox");
    await waitFor(() => {
      const provided = providersFrom(registerSearchProvider);
      expect(provided[provided.length - 1]?.kind).toBe("source");
    });
  });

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

// Reproduces the live bug: drawer-open source find shows 0/0 even though the source has the term.
// Wires HtmlDocument to a real FindBar exactly like App does.
describe("HtmlDocument + FindBar integration - source-drawer find", () => {
  function FindHarness() {
    const [provider, setProvider] = useState<SearchProvider | null>(null);
    const [text, setText] = useState("<h1>MailRight</h1>\n<p>Gmail and email accounts</p>");
    return (
      <SettingsProvider>
        <HtmlDocument
          {...makeProps({
            view: "interactive",
            text,
            onChange: setText,
            registerSearchProvider: setProvider,
          })}
        />
        {provider && <FindBar provider={provider} onClose={() => {}} />}
      </SettingsProvider>
    );
  }

  it("the bound FindBar finds matches in the source once the drawer is open", async () => {
    render(<FindHarness />);
    toggleSource();
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), {
      timeout: 2000,
    });
  });

  it("re-finds in the source when the drawer is opened with find already active (provider switch)", async () => {
    render(<FindHarness />);
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    toggleSource();
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), {
      timeout: 2500,
    });
  });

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
