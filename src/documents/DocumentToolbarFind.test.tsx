// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DocumentToolbarSearch } from "./DocumentToolbarFind";

describe("document toolbar find", () => {
  it("renders no persistent find or replace controls", () => {
    const { container } = render(
      <DocumentToolbarSearch
        onRequestFind={() => {}}
        onRequestReplace={() => {}}
        activeMode="find"
      />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: "Find" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace" })).not.toBeInTheDocument();
  });

  it("floats shortcut-opened FindBar below top chrome without reserving a toolbar row", () => {
    const { container } = render(
      <DocumentToolbarSearch
        findBar={<div data-testid="find-bar" />}
        activeMode="find"
        onRequestFind={() => {}}
      />,
    );

    expect(screen.getByTestId("find-bar")).toBeInTheDocument();
    expect(container.querySelector("[data-vr-toolbar-find]")).toHaveClass(
      "absolute",
      "right-3",
      "top-full",
    );
    expect(container.querySelector("[data-vr-toolbar-search]")).not.toBeInTheDocument();
  });

  it("renders no row or trigger without toolbar ownership", () => {
    const { container } = render(<DocumentToolbarSearch />);

    expect(container).toBeEmptyDOMElement();
  });
});
