// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  qaCommitPdfSave,
  qaComposePdfPreview,
  qaCurrentPdfBytes,
  qaInspectPdfPage,
  qaPreparePdfSave,
  resetQaPdfStateForTests,
  sha256Hex,
} from "./browserQaPdf";

// Every test shares this module's in-memory QA disk/token state — reset it so no test observes an
// earlier test's committed bytes or leftover tokens.
beforeEach(() => {
  resetQaPdfStateForTests();
});

// Same fixture `qaDocumentForPath` (browserQa.ts) resolves this path to — `qaPreparePdfSave` etc.
// seed the in-memory QA "disk" lazily from it on first touch, keyed by path equality alone (no
// dependency on `window.location.search`).
const PDF_PATH = "D:\\ViewRight QA\\linked.pdf";

function encoder() {
  return new TextEncoder();
}

async function sourceBytesAndSha() {
  const bytes = await qaCurrentPdfBytes(PDF_PATH);
  if (!bytes) throw new Error("fixture failed to seed");
  return { bytes, sha: await sha256Hex(bytes) };
}

describe("browserQaPdf — prepare_pdf_save mock", () => {
  it("select_compose_base: a <=1-byte annotation payload (sentinel) composes on the source bytes", async () => {
    const { bytes: source, sha } = await sourceBytesAndSha();
    const prepared = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: new Uint8Array([0]),
      sourceCommands: [],
    });
    expect(prepared.candidateBytes).toEqual(source);
    expect(prepared.candidateSha256).toBe(sha);
  });

  it("select_compose_base: a real incremental update (source bytes verbatim + appended data) is accepted as the candidate", async () => {
    const { bytes: source, sha } = await sourceBytesAndSha();
    const appended = encoder().encode("\n% appended annotation objects + new xref\n");
    const incremental = new Uint8Array(source.length + appended.length);
    incremental.set(source, 0);
    incremental.set(appended, source.length);

    const prepared = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: incremental,
      sourceCommands: [],
    });
    expect(prepared.candidateBytes).toEqual(incremental);
  });

  it("select_compose_base: annotation bytes that don't extend the source are rejected as annotation_serialization_failed", async () => {
    const { sha } = await sourceBytesAndSha();
    const foreign = encoder().encode("%PDF-1.7 this is not derived from the source at all............");
    await expect(
      qaPreparePdfSave({
        sourcePath: PDF_PATH,
        expectedSourceSha256: sha,
        annotationPdfBytes: foreign,
        sourceCommands: [],
      }),
    ).rejects.toMatchObject({ code: "annotation_serialization_failed" });
  });

  it("empty (zero-length) annotation bytes are rejected as annotation_serialization_failed, matching pdf_adapter.rs", async () => {
    const { sha } = await sourceBytesAndSha();
    await expect(
      qaPreparePdfSave({
        sourcePath: PDF_PATH,
        expectedSourceSha256: sha,
        annotationPdfBytes: new Uint8Array(0),
        sourceCommands: [],
      }),
    ).rejects.toMatchObject({ code: "annotation_serialization_failed" });
  });

  it("a stale expectedSourceSha256 is rejected as stale_source", async () => {
    await expect(
      qaPreparePdfSave({
        sourcePath: PDF_PATH,
        expectedSourceSha256: "0000000000000000000000000000000000000000000000000000000000000000",
        annotationPdfBytes: new Uint8Array([0]),
        sourceCommands: [],
      }),
    ).rejects.toMatchObject({ code: "stale_source" });
  });
});

describe("browserQaPdf — commit_pdf_save mock", () => {
  it("commit writes the candidate to the QA disk and returns its sha", async () => {
    const { bytes: source, sha } = await sourceBytesAndSha();
    const appended = encoder().encode("\n% ink stroke\n");
    const incremental = new Uint8Array(source.length + appended.length);
    incremental.set(source, 0);
    incremental.set(appended, source.length);

    const prepared = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: incremental,
      sourceCommands: [],
    });
    const result = await qaCommitPdfSave(prepared.token);

    expect(result.committedPath).toBe(PDF_PATH);
    expect(result.committedSha256).toBe(prepared.candidateSha256);
    expect(await qaCurrentPdfBytes(PDF_PATH)).toEqual(incremental);
  });

  it("a token is single-use: committing it twice fails the second time with write_conflict", async () => {
    const { sha } = await sourceBytesAndSha();
    const prepared = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: new Uint8Array([0]),
      sourceCommands: [],
    });
    await qaCommitPdfSave(prepared.token);
    await expect(qaCommitPdfSave(prepared.token)).rejects.toMatchObject({
      code: "write_conflict",
    });
  });

  it("an unknown token is rejected with write_conflict", async () => {
    await expect(qaCommitPdfSave("not-a-real-token")).rejects.toMatchObject({
      code: "write_conflict",
    });
  });

  it("a same-path commit rechecks the source sha and rejects a race with write_conflict", async () => {
    const { bytes: source, sha } = await sourceBytesAndSha();
    const prepared = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: new Uint8Array([0]),
      sourceCommands: [],
    });
    // A second, independently prepared+committed save races ahead and actually changes the disk
    // bytes first (a sentinel-only "other" would leave the sha unchanged and this recheck would
    // have nothing to catch).
    const appended = encoder().encode("\n% racing commit\n");
    const racingBytes = new Uint8Array(source.length + appended.length);
    racingBytes.set(source, 0);
    racingBytes.set(appended, source.length);
    const other = await qaPreparePdfSave({
      sourcePath: PDF_PATH,
      expectedSourceSha256: sha,
      annotationPdfBytes: racingBytes,
      sourceCommands: [],
    });
    await qaCommitPdfSave(other.token);

    await expect(qaCommitPdfSave(prepared.token)).rejects.toMatchObject({
      code: "write_conflict",
    });
  });
});

describe("browserQaPdf — inspect_pdf_page / compose_pdf_preview mocks", () => {
  it("inspect reports the current disk sha and one hand-built editable island on page 1 only", async () => {
    const { sha } = await sourceBytesAndSha();
    const graph = await qaInspectPdfPage(PDF_PATH, 1);
    expect(graph.documentSha256).toBe(sha);
    expect(graph.page).toBe(1);
    expect(graph.islands).toHaveLength(1);
    const island = graph.islands[0];
    expect(island.text).toBe("Page 1: external link below");
    expect(island.editable).toBe(true);
    expect(island.appearance).toMatchObject({ family: "Helvetica", sizePt: 24 });
    // Locator follows the current revision so a stale-sha check on prepare still holds.
    expect(island.locator.documentSha256).toBe(sha);
    // Baseline sits inside the glyph box (PDF y grows upward).
    const [, bottom, , , , top] = island.quads[0];
    expect(island.baseline[1]).toBeGreaterThan(bottom);
    expect(island.baseline[1]).toBeLessThan(top);
    // Page 2 has no fixture island: source-text editing stays native-only beyond this one run.
    expect((await qaInspectPdfPage(PDF_PATH, 2)).islands).toEqual([]);
  });

  it("compose_pdf_preview rejects a stale expected sha", async () => {
    await expect(
      qaComposePdfPreview({
        sourcePath: PDF_PATH,
        expectedSourceSha256: "not-the-real-sha",
        sourceCommands: [],
      }),
    ).rejects.toMatchObject({ code: "stale_source" });
  });
});
