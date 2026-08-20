import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

function sourceFiles(root: string): string[] {
  return readdirSync(join(process.cwd(), root), { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [path.replace(/\\/g, "/")] : [];
  });
}

// These tests guard the two ways a future EigenPal bump can silently break ViewRight's DOCX
// integration. They are the safety net that makes adopting upstream fixes (re-vendoring) cheap:
// if a bump removes our load-bearing extension points or un-dedupes ProseMirror, CI fails loud
// instead of the feature quietly dying at runtime.
describe("EigenPal upgrade guards", () => {
  // ViewRight drives the ENTIRE DOCX feature (toolbar, find, outline) through these public props
  // — zero vendor edits. If an upstream version renames or drops any of them, our architecture
  // breaks at runtime with no type error (the props are optional). Assert they survive a bump.
  it("vendor adapter still exposes the props ViewRight's integration depends on", () => {
    const dts = readProjectFile("vendor/docx-editor/packages/react/dist/index.d.ts");
    for (const prop of [
      "renderToolbar?", // host-owned toolbar — ViewRightDocxToolbar renders through this
      "onEditorViewReady?", // hands us the live EditorView the find plugin attaches to
      "disableFindReplaceShortcuts?", // lets ViewRight own Ctrl+F / Ctrl+H instead of the vendor
      "showOutline?", // outline docked in our toolbar (PDF-style)
    ]) {
      expect(dts, `vendor react adapter must keep the public prop \`${prop}\``).toContain(prop);
    }
  });

  it("checks the vendored source adapter that eigenpalReact.ts actually imports", () => {
    const appAdapter = readProjectFile("src/documents/docx/eigenpalReact.ts");
    const sourceAdapterPath = "vendor/docx-editor/packages/react/src/viewright.ts";
    const sourceAdapter = readProjectFile(sourceAdapterPath);
    const editorSource = readProjectFile(
      "vendor/docx-editor/packages/react/src/components/DocxEditor.tsx",
    );

    expect(appAdapter).toContain("vendor/docx-editor/packages/react/src/viewright");
    expect(sourceAdapter).toContain('from "./components/DocxEditor"');
    for (const prop of [
      "renderToolbar?:",
      "onEditorViewReady?:",
      "disableFindReplaceShortcuts?:",
      "showOutline?:",
    ]) {
      expect(editorSource, `${sourceAdapterPath} must preserve runtime prop \`${prop}\``).toContain(
        prop,
      );
    }
  });

  // docxFind.ts attaches a ProseMirror plugin to the vendor editor's live view and relies on
  // BOTH sides sharing ONE prosemirror-view/-state/-model instance (pnpm dedupe). If a vendor
  // bump pins a prosemirror version outside ViewRight's top-level range, pnpm installs a second
  // copy, the `instanceof`/plugin-key machinery stops matching across the boundary, and find
  // decorations silently no-op. The lockfile is the source of truth for resolution, so assert
  // exactly one resolved version of each shared package there.
  it("ProseMirror resolves to a single version (find decorations rely on one shared instance)", () => {
    const lock = readProjectFile("pnpm-lock.yaml");
    for (const dep of ["prosemirror-view", "prosemirror-state", "prosemirror-model"]) {
      const versions = new Set(
        [...lock.matchAll(new RegExp(`^\\s*${dep}@([0-9][^:\\s]*):`, "gm"))].map((m) => m[1]),
      );
      expect(
        [...versions],
        `${dep} must resolve to exactly one version — multiple copies make docxFind's decorations silently no-op`,
      ).toHaveLength(1);
    }
  });

  it("confines DOCX raw ProseMirror runtime imports to the approved find adapter", () => {
    const offenders = sourceFiles("src/documents/docx")
      .filter((path) => !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"))
      .filter((path) => /(?:from|import\()\s*["']prosemirror-/.test(readProjectFile(path)));

    expect(offenders).toEqual(["src/documents/docx/docxFind.ts"]);
  });

  it("vendor tree records its pinned upstream version", () => {
    const versionFile = readProjectFile("vendor/docx-editor/VERSION");
    expect(versionFile).toContain("@eigenpal/docx-editor-core 1.0.2");
    expect(versionFile).toContain("@eigenpal/docx-editor-react 1.0.2");
  });

  it("vendor tree does not carry nested repo metadata or node_modules", () => {
    for (const forbidden of [".git", ".github", "node_modules"]) {
      expect(
        existsSync(join(process.cwd(), "vendor/docx-editor", forbidden)),
        `vendor/docx-editor must not contain ${forbidden}`,
      ).toBe(false);
    }
  });
});
