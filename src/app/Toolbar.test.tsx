// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { Toolbar } from "./Toolbar";

afterEach(cleanup);

const htmlDoc: LoadedDocument = {
  path: "D:\\ViewRight QA\\local-preview.html",
  displayName: "local-preview.html",
  format: "html",
  content: "",
};

describe("Toolbar", () => {
  it("hides the centered title on narrow switched views so mode controls do not overlap it", () => {
    render(<Toolbar doc={htmlDoc} title="local-preview.html" view="interactive" onChangeView={vi.fn()} />);

    expect(screen.getByText("local-preview.html").parentElement).toHaveClass("hidden", "md:block");
  });

  it("keeps the centered title visible when there is no mode switch", () => {
    render(<Toolbar doc={{ ...htmlDoc, format: "txt" }} title="scratch.txt" view="preview" onChangeView={vi.fn()} />);

    expect(screen.getByText("scratch.txt").parentElement).toHaveClass("block");
    expect(screen.getByText("scratch.txt").parentElement).not.toHaveClass("hidden");
  });
});
