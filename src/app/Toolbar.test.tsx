// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
  it("shows the centered document title and no longer carries the view switch (moved to the action bar)", () => {
    render(<Toolbar doc={htmlDoc} title="local-preview.html" />);

    expect(screen.getByText("local-preview.html")).toBeInTheDocument();
    // The Preview/Source · Interactive/Safe switch now lives in DocActionBar.
    expect(screen.queryByText("interactive")).not.toBeInTheDocument();
    expect(screen.queryByText("safe")).not.toBeInTheDocument();
  });

  it("falls back to the app name when no document is open", () => {
    render(<Toolbar doc={null} title="" />);
    expect(screen.getByText("ViewRight")).toBeInTheDocument();
  });
});
