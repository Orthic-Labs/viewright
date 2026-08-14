// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DocumentFindButton, DocumentToolbarFindRow } from "./DocumentToolbarFind";

describe("document toolbar find", () => {
  it("exposes one accessible toolbar trigger with active state", () => {
    const onRequestFind = vi.fn();
    render(<DocumentFindButton onRequestFind={onRequestFind} active />);

    const trigger = screen.getByRole("button", { name: "Find or replace" });
    expect(trigger).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(trigger);
    expect(onRequestFind).toHaveBeenCalledTimes(1);
  });

  it("owns open FindBar content in a flat toolbar row", () => {
    const { container } = render(
      <DocumentToolbarFindRow findBar={<div data-testid="find-bar" />} />,
    );

    expect(screen.getByTestId("find-bar")).toBeInTheDocument();
    expect(container.querySelector("[data-vr-toolbar-find]")).toHaveClass("border-t", "bg-panel-2");
  });

  it("renders no row or trigger without toolbar ownership", () => {
    const { container } = render(
      <>
        <DocumentFindButton />
        <DocumentToolbarFindRow />
      </>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
