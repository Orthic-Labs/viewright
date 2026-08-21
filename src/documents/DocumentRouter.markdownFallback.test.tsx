// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownTextFallback } from "./DocumentRouter";

describe("Markdown first paint", () => {
  it("keeps source text readable while parsed Markdown chunks load", () => {
    const { container } = render(<MarkdownTextFallback text="# Visible immediately" />);

    expect(screen.getByText("# Visible immediately")).toBeVisible();
    expect(container.querySelector("[data-vr-markdown-first-paint] pre")).toHaveStyle({
      background: "var(--reader-surface)",
      color: "var(--doc-fg)",
    });
    expect(container.querySelector("[data-vr-markdown-first-paint] pre")).toHaveClass(
      "vr-markdown-document-geometry",
    );
  });
});
