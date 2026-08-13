import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("DOCX adapter boundary", () => {
  it("does not ship Eigenpal's toolbar through the active editor adapter", () => {
    const source = readProjectFile(
      "vendor/docx-editor/packages/react/src/components/DocxEditor.tsx",
    );
    const compiled = readProjectFile("node_modules/@eigenpal/docx-editor-react/dist/index.mjs");

    expect(source).not.toContain("DocxEditorToolbar");
    expect(source).not.toContain("showToolbar && !readOnlyProp");
    expect(compiled).not.toContain("DocxEditorToolbar");
    expect(compiled).toContain("renderToolbar");
  });

  it("keeps ViewRight's DOCX toolbar in the app layer", () => {
    const pane = readProjectFile("src/documents/docx/DocxPane.tsx");
    const toolbar = readProjectFile("src/documents/docx/ViewRightDocxToolbar.tsx");

    expect(pane).toContain("ViewRightDocxToolbar");
    expect(toolbar).toContain("useDocxCommandBridge");
  });

  it("does not expose the vendor's in-editor Open (data-loss guard)", () => {
    // The vendor file picker swaps the editor buffer without changing the active
    // doc.path, so a later Save would overwrite the original file. ViewRight's DOCX
    // Open must route through the brokered open flow, never the bridge's open.
    const menuApi = readProjectFile("src/documents/docx/menuApi.ts");
    const pane = readProjectFile("src/documents/docx/DocxPane.tsx");
    const bridge = readProjectFile("src/documents/docx/useDocxCommandBridge.ts");
    const actionBar = readProjectFile("src/app/DocActionBar.tsx");

    expect(menuApi).not.toContain("open:");
    expect(pane).not.toContain("ctxRef.current?.open()");
    expect(bridge).not.toContain("ctx.open()");
    expect(actionBar).not.toContain("api.open()");
    // Opening is sidebar/Ctrl+O only — no Open menu item in any File menu (text or DOCX).
    expect(actionBar).not.toContain("Open…</Item>");
  });
});
