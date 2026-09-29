// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeBlock } from "./CodeBlock";

vi.mock("./shikiHighlighter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./shikiHighlighter")>()),
  getShikiHighlighter: async () => ({
    loadLanguage: async () => {
      throw new Error("unsupported language");
    },
    codeToHtml: (code: string) => `<pre><code>${code}</code></pre>`,
  }),
}));

afterEach(() => cleanup());

describe("CodeBlock highlight fallback cache", () => {
  it("keeps an unsupported-language warning across a cached remount", async () => {
    const code = "const unsupported = true;";
    const first = render(<CodeBlock code={code} lang="not-a-real-language" />);

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Syntax highlighting is unavailable for “not-a-real-language”; showing plain text.",
      ),
    );
    first.unmount();

    render(<CodeBlock code={code} lang="not-a-real-language" />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Syntax highlighting is unavailable for “not-a-real-language”; showing plain text.",
    );
  });
});
