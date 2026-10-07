import { beforeEach, describe, expect, it } from "vitest";
import {
  acquireResource,
  getResourceCensus,
  heavyResourcesForDocument,
  resetResourceCensusForTests,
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

  it("releases deterministically and is idempotent under a double cleanup", () => {
    const release = acquireResource({ kind: "fabric-canvas", format: "image" });
    expect(getResourceCensus().live).toBe(1);
    release();
    release();
    const census = getResourceCensus();
    expect(census.live).toBe(0);
    expect(census.totals).toEqual({ acquired: 1, released: 1 });
  });

  it("returns false when updating an already-released resource", () => {
    const release = acquireResource({ kind: "pdf-document", format: "pdf" });
    release();
    expect(updateResource(release, { dirty: true })).toBe(false);
  });
});
