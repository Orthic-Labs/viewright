import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("DOCX adapter boundary", () => {
  it("does not ship Eigenpal's toolbar through the active editor adapter", () => {
    const source = readProjectFile("vendor/docx-editor/packages/react/src/components/DocxEditor.tsx");
    const compiled = readProjectFile("node_modules/@eigenpal/docx-editor-react/dist/index.mjs");

    expect(source).not.toContain("DocxEditorToolbar");
    expect(source).not.toContain("showToolbar && !readOnlyProp");
    expect(compiled).not.toContain("DocxEditorToolbar");
    expect(compiled).toContain("renderToolbar");
  });

  it("keeps ReadRight's DOCX toolbar in the app layer", () => {
    const pane = readProjectFile("src/documents/docx/DocxPane.tsx");
    const toolbar = readProjectFile("src/documents/docx/ReadRightDocxToolbar.tsx");

    expect(pane).toContain("ReadRightDocxToolbar");
    expect(toolbar).toContain("useDocxCommandBridge");
  });
});
