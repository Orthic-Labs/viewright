import { beforeEach, describe, expect, it } from "vitest";
import {
  acquireResource,
  documentHasPinnedState,
  getResourceCensus,
  heavyResourcesForDocument,
  resetResourceCensusForTests,
  runtimeClassFor,
  updateResource,
} from "./resourceCensus";

beforeEach(() => resetResourceCensusForTests());

describe("resource census", () => {
  it("tracks native park/reuse as one owner alongside preview workers", () => {
    const native = acquireResource({
      kind: "pdf-native-reader",
      documentPath: "a.pdf",
      format: "pdf",
    });
    const preview = acquireResource({
      kind: "pdf-preview-worker",
      documentPath: "a.pdf",
      format: "pdf",
    });
    updateResource(native, { kind: "pdf-native-parked-reader" });
    expect(getResourceCensus().byKind["pdf-native-reader"]).toBeUndefined();
    expect(getResourceCensus().byKind["pdf-native-parked-reader"]).toBe(1);
    expect(heavyResourcesForDocument("a.pdf")).toBe(2);
    updateResource(native, { kind: "pdf-native-reader" });
    expect(getResourceCensus().totals).toEqual({ acquired: 2, released: 0 });
    native();
    preview();
    expect(getResourceCensus().totals).toEqual({ acquired: 2, released: 2 });
    expect(getResourceCensus().heavy).toBe(0);
  });

  it("counts live resources by kind and format", () => {
    acquireResource({ kind: "pdf-document", documentPath: "a.pdf", format: "pdf" });
    acquireResource({ kind: "pdf-page-canvas", documentPath: "a.pdf", format: "pdf" });
    acquireResource({ kind: "codemirror-view", documentPath: "n.txt", format: "txt" });

    const census = getResourceCensus();
    expect(census.live).toBe(3);
    expect(census.byKind["pdf-page-canvas"]).toBe(1);
    expect(census.byFormat.pdf?.live).toBe(2);
    expect(census.byFormat.txt?.live).toBe(1);
  });

  it("counts MDX and Web iframe runtimes as owned heavyweight resources", () => {
    const mdxRelease = acquireResource({
      kind: "mdx-iframe",
      documentPath: "/notes.mdx",
      format: "mdx",
    });
    const webRelease = acquireResource({
      kind: "web-iframe",
      documentPath: "web:https://example.test/",
      format: "web",
    });

    const census = getResourceCensus();
    expect(census.heavy).toBe(2);
    expect(census.byKind["mdx-iframe"]).toBe(1);
    expect(census.byKind["web-iframe"]).toBe(1);
    expect(census.byFormat.mdx?.heavy).toBe(1);
    expect(census.byFormat.web?.heavy).toBe(1);
    expect(heavyResourcesForDocument("/notes.mdx")).toBe(1);

    mdxRelease();
    webRelease();
    expect(getResourceCensus().live).toBe(0);
  });

  it("keeps MDX and Web intrinsically heavy after their iframe is released", () => {
    expect(runtimeClassFor("mdx-iframe")).toBe("heavy");
    expect(runtimeClassFor("web-iframe")).toBe("heavy");
  });

  it("separates heavy from light runtimes so eight TXT panes are not eight PDF panes", () => {
    for (let i = 0; i < 8; i++)
      acquireResource({ kind: "codemirror-view", documentPath: `t${i}.txt`, format: "txt" });
    expect(getResourceCensus().heavy).toBe(0);

    for (let i = 0; i < 8; i++)
      acquireResource({ kind: "pdf-document", documentPath: `p${i}.pdf`, format: "pdf" });
    expect(getResourceCensus().heavy).toBe(8);
    expect(runtimeClassFor("codemirror-view")).toBe("light");
    expect(runtimeClassFor("docx-editor")).toBe("heavy");
  });

  it("releases deterministically and is idempotent under a double cleanup", () => {
    const release = acquireResource({ kind: "fabric-canvas", format: "image" });
    expect(getResourceCensus().live).toBe(1);
    release();
    release();
    const census = getResourceCensus();
    expect(census.live).toBe(0);
    expect(census.totals).toEqual({ acquired: 1, released: 1 });
  });

  it("sums caller-supplied byte estimates rather than measuring them", () => {
    acquireResource({ kind: "pdf-page-canvas", format: "pdf", estimatedBytes: 1000 * 1400 * 4 });
    acquireResource({ kind: "pdf-page-canvas", format: "pdf", estimatedBytes: 1000 * 1400 * 4 });
    expect(getResourceCensus().byFormat.pdf?.estimatedBytes).toBe(2 * 1000 * 1400 * 4);
  });

  it("treats a dirty resource without an external owner as pinned", () => {
    const release = acquireResource({
      kind: "image-viewer",
      documentPath: "photo.png",
      format: "image",
    });
    updateResource(release, { dirty: true, stateExternalized: false });

    expect(getResourceCensus().pinnedDirty).toBe(1);
    expect(getResourceCensus().evictableDirty).toBe(0);
    expect(documentHasPinnedState("photo.png")).toBe(true);
  });

  it("treats a dirty resource with externalized state as evictable", () => {
    const release = acquireResource({
      kind: "image-viewer",
      documentPath: "photo.png",
      format: "image",
    });
    // This is the state flip P0-3 (image edit-recipe externalization) has to produce.
    updateResource(release, { dirty: true, stateExternalized: true });

    const census = getResourceCensus();
    expect(census.pinnedDirty).toBe(0);
    expect(census.evictableDirty).toBe(1);
    expect(documentHasPinnedState("photo.png")).toBe(false);
  });

  it("reports pinned vs evictable dirty panes per format", () => {
    const docx = acquireResource({ kind: "docx-editor", documentPath: "a.docx", format: "docx" });
    updateResource(docx, { dirty: true, stateExternalized: false });
    const image = acquireResource({ kind: "image-viewer", documentPath: "b.png", format: "image" });
    updateResource(image, { dirty: true, stateExternalized: true });

    const census = getResourceCensus();
    // The residual-gap line in the resource contract requires exactly this split to stay visible:
    // DOCX still pins its pane, image no longer does.
    expect(census.byFormat.docx?.pinnedDirty).toBe(1);
    expect(census.byFormat.docx?.evictableDirty).toBe(0);
    expect(census.byFormat.image?.pinnedDirty).toBe(0);
    expect(census.byFormat.image?.evictableDirty).toBe(1);
  });

  it("attributes heavy runtimes to their owning document", () => {
    acquireResource({ kind: "pdf-document", documentPath: "a.pdf", format: "pdf" });
    acquireResource({ kind: "pdf-page-canvas", documentPath: "a.pdf", format: "pdf" });
    acquireResource({ kind: "pdf-document", documentPath: "b.pdf", format: "pdf" });

    expect(heavyResourcesForDocument("a.pdf")).toBe(2);
    expect(heavyResourcesForDocument("b.pdf")).toBe(1);
    expect(heavyResourcesForDocument("missing.pdf")).toBe(0);
  });

  it("returns false when updating an already-released resource", () => {
    const release = acquireResource({ kind: "pdf-document", format: "pdf" });
    release();
    expect(updateResource(release, { dirty: true })).toBe(false);
  });

  it("drops to zero when every acquisition is released, so a stress run can assert no leak", () => {
    const releases = Array.from({ length: 20 }, (_, i) =>
      acquireResource({ kind: "html-iframe", documentPath: `d${i}.html`, format: "html" }),
    );
    expect(getResourceCensus().live).toBe(20);
    for (const release of releases) release();

    const census = getResourceCensus();
    expect(census.live).toBe(0);
    expect(census.heavy).toBe(0);
    expect(census.totals.acquired).toBe(census.totals.released);
  });
});
