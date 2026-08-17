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

describe("document toolbar find alignment", () => {
  it("hangs below the toolbar by default, as the single-row formats expect", () => {
    const { container } = render(<DocumentToolbarSearch findBar={<div data-testid="fb" />} />);

    const overlay = container.querySelector("[data-vr-toolbar-find]");
    expect(overlay).toHaveAttribute("data-vr-find-align", "below");
    expect(overlay?.className).toContain("top-full");
  });

  it("pins to the top when aligned beside, so a taller toolbar cannot push find down", () => {
    // Markdown's toolbar is a tall, wrapping cluster: anchoring below it drove the find bar far
    // down the page, and every extra toolbar row made it worse. `beside` decouples the two.
    const { container } = render(
      <DocumentToolbarSearch findBar={<div data-testid="fb" />} align="beside" />,
    );

    const overlay = container.querySelector("[data-vr-toolbar-find]");
    expect(overlay).toHaveAttribute("data-vr-find-align", "beside");
    expect(overlay?.className).toContain("top-3");
    expect(overlay?.className).not.toContain("top-full");
  });
});
