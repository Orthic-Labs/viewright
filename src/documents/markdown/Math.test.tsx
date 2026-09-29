// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MathBlock } from "./Math";

afterEach(() => cleanup());

describe("MathBlock", () => {
  it("renders TeX through KaTeX", async () => {
    const { container } = render(<MathBlock value={"\\frac{a}{b}"} display />);
    await waitFor(() => expect(container.querySelector(".katex-display .katex")).not.toBeNull());
    expect(container.querySelector(".katex-html .mfrac")).not.toBeNull();
  });

  it("shows the KaTeX parse error for invalid TeX", async () => {
    render(<MathBlock value={"\\frac{a"} display />);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Math could not render"),
    );
  });
});
