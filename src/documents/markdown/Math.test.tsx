// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MathBlock } from "./Math";

afterEach(() => cleanup());

describe("MathBlock", () => {
  it("shows the KaTeX parse error for invalid TeX", async () => {
    render(<MathBlock value={"\\frac{a"} display />);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Math could not render"),
    );
  });
});
