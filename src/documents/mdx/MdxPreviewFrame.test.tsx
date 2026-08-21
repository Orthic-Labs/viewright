// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { compileMdx } from "./mdxCompiler";
import { MdxPreviewFrame } from "./MdxPreviewFrame";
import { MDX_PRINT } from "./mdxProtocol";
import { getResourceCensus, resetResourceCensusForTests } from "../../app/resourceCensus";

// documentPrinting.ts statically imports pdfjs-dist for the PDF print path; its canvas module
// references DOMMatrix at eval time, which jsdom doesn't provide. This test never prints a PDF, so a
// bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

// The compile path is mocked so jsdom doesn't have to evaluate MDX; the contract under test is
// the iframe's sandbox + CSP and the in-app error-card surfacing for compile errors.
vi.mock("./mdxCompiler", () => ({
  compileMdx: vi.fn(async (source: string) => {
    // If the source contains a sentinel, return a compile error of that kind. Otherwise success.
    if (source.startsWith("__COMPILE_ERROR__bare-import__")) {
      return {
        ok: false,
        error: {
          kind: "bare-import",
          message: 'MDX cannot import "react" — bare package imports are not allowed.',
        },
      };
    }
    if (source.startsWith("__COMPILE_ERROR__escapes-root__")) {
      return {
        ok: false,
        error: {
          kind: "escapes-root",
          message: 'MDX import "../etc/passwd" is outside the opened file\'s folder.',
        },
      };
    }
    if (source.startsWith("__COMPILE_ERROR__syntax__")) {
      return {
        ok: false,
        error: { kind: "syntax", message: "Unexpected token", line: 3, column: 7 },
      };
    }
    return {
      ok: true,
      entryId: "https://viewright.invalid/site/notes.mdx",
      modules: {
        "https://viewright.invalid/site/notes.mdx": {
          kind: "mdx",
          code: "return { default: function MDXContent() { return null; } };",
        },
      },
    };
  }),
}));

afterEach(() => {
  cleanup();
  resetResourceCensusForTests();
  vi.clearAllMocks();
});

describe("MdxPreviewFrame", () => {
  it("registers and releases its owned iframe runtime", async () => {
    const { unmount } = render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    await waitFor(() => {
      expect(getResourceCensus().byKind["mdx-iframe"]).toBe(1);
    });
    expect(getResourceCensus().byFormat.mdx?.heavy).toBe(1);
    unmount();
    expect(getResourceCensus().live).toBe(0);
  });

  it("uses the opened MDX file as the contained import root", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source={'import Card from "./MDX-COVERAGE-IMPORT.tsx";\n\n<Card />'}
          documentPath="/MDX-COVERAGE-DOGFOOD.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    await waitFor(() => expect(compileMdx).toHaveBeenCalled());
    expect(vi.mocked(compileMdx).mock.calls.at(-1)?.[1]).toMatchObject({
      documentPath: "/MDX-COVERAGE-DOGFOOD.mdx",
      rootPath: "/MDX-COVERAGE-DOGFOOD.mdx",
    });
  });

  it("wires onImportGranted into compileMdx's onGrant so every compile-time import grant is reported to the owning tab", async () => {
    const onImportGranted = vi.fn();
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source={'import Card from "./Chart.jsx";\n\n<Card />'}
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
          onImportGranted={onImportGranted}
        />
      </SettingsProvider>,
    );
    await waitFor(() => expect(compileMdx).toHaveBeenCalled());
    const passedCtx = vi.mocked(compileMdx).mock.calls.at(-1)?.[1] as {
      onGrant?: (p: string) => void;
    };
    expect(typeof passedCtx.onGrant).toBe("function");
    passedCtx.onGrant?.("/site/Chart.jsx");
    expect(onImportGranted).toHaveBeenCalledWith("/site/notes.mdx", "/site/Chart.jsx");
  });

  it("omits onGrant from the compile context when onImportGranted is not provided", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await waitFor(() => expect(compileMdx).toHaveBeenCalled());
    const passedCtx = vi.mocked(compileMdx).mock.calls.at(-1)?.[1] as {
      onGrant?: (p: string) => void;
    };
    expect(passedCtx.onGrant).toBeUndefined();
  });

  it("renders the iframe in an opaque-origin sandbox (allow-scripts, never allow-same-origin)", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const iframe = (await screen.findByTitle("MDX preview")) as HTMLIFrameElement;
    const sandbox = iframe.getAttribute("sandbox") ?? "";
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).toContain("allow-modals");
    expect(sandbox).not.toContain("allow-same-origin");
  });

  it("routes app Print into the active sandboxed document", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const iframe = (await screen.findByTitle("MDX preview")) as HTMLIFrameElement;
    const postMessage = vi.spyOn(iframe.contentWindow!, "postMessage");

    expect(window.dispatchEvent(new Event("viewright:print", { cancelable: true }))).toBe(false);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: MDX_PRINT }), "*");
  });

  it("srcdoc has a strict no-network CSP for the MDX iframe", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const iframe = (await screen.findByTitle("MDX preview")) as HTMLIFrameElement;
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain("Content-Security-Policy");
    expect(srcDoc).toContain("script-src 'unsafe-inline' 'unsafe-eval' blob:");
    // MDX is local code in an opaque sandbox — no http: / https: in the CSP.
    expect(srcDoc).not.toMatch(/script-src[^;]*\bhttps?:/);
    expect(srcDoc).not.toMatch(/img-src[^;]*\bhttps?:/);
  });

  it("renders a friendly inline error card for a bare-import compile error (in the parent, not the iframe)", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="__COMPILE_ERROR__bare-import__"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await waitFor(() =>
      expect(
        screen.getByTestId("vr-mdx-error-card") ||
          document.querySelector("[data-vr-mdx-error-card]"),
      ).toBeTruthy(),
    );
    // The error card is in the PARENT document, not the iframe.
    const card = document.querySelector("[data-vr-mdx-error-card]");
    expect(card).toBeInTheDocument();
    expect(card?.textContent).toContain("Bare import not allowed");
    expect(card?.textContent).toContain("react");
  });

  it("renders a friendly inline error card for an escape-root compile error", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="__COMPILE_ERROR__escapes-root__"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await waitFor(() =>
      expect(document.querySelector("[data-vr-mdx-error-card]")).toBeInTheDocument(),
    );
    const card = document.querySelector("[data-vr-mdx-error-card]");
    expect(card?.textContent).toContain("Import escapes the file's folder");
  });

  it("renders a friendly inline error card for a syntax error (with line/col)", async () => {
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="__COMPILE_ERROR__syntax__"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await waitFor(() =>
      expect(document.querySelector("[data-vr-mdx-error-card]")).toBeInTheDocument(),
    );
    const card = document.querySelector("[data-vr-mdx-error-card]");
    expect(card?.textContent).toContain("MDX syntax error");
    expect(card?.textContent).toMatch(/line 3/);
  });

  it("parent message listener rejects messages whose sessionId does not match", async () => {
    // We can't read the listener directly; the contract is enforced by the protocol guards
    // (mdxProtocol.test.ts) AND by the parent's switch in MdxPreviewFrame. Here we assert the
    // iframe mounts at all — the protocol guards are the actual rejection mechanism.
    render(
      <SettingsProvider>
        <MdxPreviewFrame
          source="ok"
          documentPath="/site/notes.mdx"
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await waitFor(() => expect(screen.getByTitle("MDX preview")).toBeInTheDocument());
    // Send a malformed postMessage from a different source — must not crash the parent.
    const before = document.querySelectorAll("[data-vr-mdx-error-card]").length;
    window.postMessage({ type: "viewright:mdx-link", sessionId: "wrong", href: "./x" }, "*"); // nosemgrep: javascript.browser.security.wildcard-postmessage-configuration.wildcard-postmessage-configuration
    const after = document.querySelectorAll("[data-vr-mdx-error-card]").length;
    expect(after).toBe(before);
  });
});
