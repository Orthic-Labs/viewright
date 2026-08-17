// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DocumentToolbarSearch } from "./DocumentToolbarFind";

describe("document toolbar find", () => {
  it("exposes separate accessible Find and Replace triggers", () => {
    const onRequestFind = vi.fn();
    const onRequestReplace = vi.fn();
    render(
      <DocumentToolbarSearch
        onRequestFind={onRequestFind}
        onRequestReplace={onRequestReplace}
        activeMode="find"
      />,
    );

    const find = screen.getByRole("button", { name: "Find" });
    const replace = screen.getByRole("button", { name: "Replace" });
    expect(find).toHaveAttribute("aria-pressed", "true");
    expect(replace).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(find);
    fireEvent.click(replace);
    expect(onRequestFind).toHaveBeenCalledTimes(1);
    expect(onRequestReplace).toHaveBeenCalledTimes(1);
  });

  it("floats open FindBar content below toolbar mode buttons", () => {
    const { container } = render(
      <DocumentToolbarSearch
        findBar={<div data-testid="find-bar" />}
        activeMode="find"
        onRequestFind={() => {}}
      />,
    );

    expect(screen.getByTestId("find-bar")).toBeInTheDocument();
    expect(container.querySelector("[data-vr-toolbar-search]")).toHaveAttribute(
      "data-vr-search-open",
      "true",
    );
    expect(container.querySelector("[data-vr-toolbar-find]")).toHaveClass("absolute", "top-full");
  });

  it("renders no row or trigger without toolbar ownership", () => {
    const { container } = render(<DocumentToolbarSearch />);

    expect(container).toBeEmptyDOMElement();
  });
});
