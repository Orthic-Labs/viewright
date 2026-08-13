// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownPropertiesPanel } from "./MarkdownPropertiesPanel";
function makeCore(source: string) {
  return MarkdownDocumentCore.create({ documentId: "properties.md", initialLogicalSource: source });
}
afterEach(cleanup);
describe("MarkdownPropertiesPanel", () => {
  it("keeps dirty title while external author & body changes arrive, then saves merged values", () => {
    const core = makeCore("---\ntitle: Old\nauthor: First\n---\nOld body\n");
    const { rerender } = render(<MarkdownPropertiesPanel core={core} />);
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Draft title" } });
    core.replaceFromExternal("---\ntitle: External\nauthor: Second\n---\nNew body\n");
    rerender(<MarkdownPropertiesPanel core={core} />);
    expect(screen.getByLabelText("title")).toHaveValue("Draft title");
    expect(screen.getByLabelText("author")).toHaveValue("Second");
    expect(core.snapshot().logicalSource).toContain("New body");
    fireEvent.click(screen.getByTestId("properties-save"));
    expect(core.snapshot().logicalSource).toContain("title: Draft title");
    expect(core.snapshot().logicalSource).toContain("author: Second");
  });
  it("drops dirty values when mounted panel switches cores", () => {
    const coreA = makeCore("---\ntitle: A\n---\nA\n"),
      coreB = makeCore("---\ntitle: B\n---\nB\n");
    const { rerender } = render(<MarkdownPropertiesPanel core={coreA} />);
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Dirty A" } });
    rerender(<MarkdownPropertiesPanel core={coreB} />);
    expect(screen.getByLabelText("title")).toHaveValue("B");
  });
  it("clears dirty keys after no-op save so external values surface", () => {
    const core = makeCore("---\ntitle: Old\nauthor: First\n---\nBody\n");
    const { rerender } = render(<MarkdownPropertiesPanel core={core} />);
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Draft title" } });
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Old" } });
    fireEvent.click(screen.getByTestId("properties-save"));
    core.replaceFromExternal("---\ntitle: External\nauthor: Second\n---\nBody\n");
    rerender(<MarkdownPropertiesPanel core={core} />);
    expect(screen.getByLabelText("title")).toHaveValue("External");
    expect(screen.getByLabelText("author")).toHaveValue("Second");
  });
});
