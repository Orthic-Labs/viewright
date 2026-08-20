import { expect, test } from "vitest";
import { compactRecord, validateFullMatrix, validateRecord } from "./resource-matrix-contract.mjs";

function census(live = 0) {
  return {
    live,
    heavy: 0,
    estimatedBytes: 0,
    pinnedDirty: 0,
    evictableDirty: 0,
    totals: { acquired: live, released: 0 },
  };
}

function record(overrides = {}) {
  return {
    schema_version: 1,
    scenario: "B",
    platform: "browser",
    format: "txt",
    sample_id: "browser-txt-first-open",
    method: "browser-cdp",
    useful_paint_ms: 12,
    peak_observed_ms: 34,
    resources: { before: census(), steady: census(1), after_close: census() },
    runtime: { js_heap_used_bytes: null, js_heap_total_bytes: null, js_heap_limit_bytes: null },
    process_memory: null,
    transfer: { requests: 2, transfer_bytes: 3, decoded_body_bytes: 4 },
    close: { attempted: true },
    tab_count: null,
    dirty_formats: [],
    ...overrides,
  };
}

test("accepts a truthful browser first-open record with unavailable native metrics", () => {
  expect(validateRecord(record()).format).toBe("txt");
  expect(compactRecord(record()).resources.steady).toEqual(census(1));
});

test("accepts native app-process memory field names", () => {
  expect(
    validateRecord(
      record({
        platform: "macos",
        process_memory: {
          app_process_rss_bytes: 10,
          app_process_tree_rss_bytes: 20,
          app_process_count: 2,
        },
      }),
    ).process_memory.app_process_count,
  ).toBe(2);
});

test("preserves validated fixture identity", () => {
  const fixture = { source_filename: "large.txt", bytes: 123, sha256: "a".repeat(64) };
  expect(validateRecord(record({ scenario: "E", fixture })).fixture).toEqual(fixture);
  expect(compactRecord(record({ scenario: "E", fixture })).fixture).toEqual(fixture);
});

test("requires close census when close was attempted", () => {
  expect(() =>
    validateRecord(
      record({ resources: { before: census(), steady: census(1), after_close: null } }),
    ),
  ).toThrow(/close requires resources\.after_close/);
});

test("full-matrix gate accepts read-only PDF while still requiring dirty DOCX at 10 and 50 tabs", () => {
  const records = [
    record({ scenario: "A", format: null, sample_id: "cold" }),
    record({ scenario: "C", format: "pdf", sample_id: "switch" }),
  ];
  for (const scenario of ["B", "E"])
    for (const format of ["txt", "md", "html", "docx", "image", "pdf"])
      records.push(record({ scenario, format, sample_id: `${scenario}-${format}` }));
  for (const tab_count of [10, 50])
    records.push(
      record({
        scenario: "D",
        format: null,
        sample_id: `stress-${tab_count}`,
        tab_count,
        dirty_formats: ["docx"],
        not_applicable: { pdf: "read-only" },
      }),
    );
  expect(validateFullMatrix(records)).toBe(true);
  records.at(-1).not_applicable = {};
  expect(() => validateFullMatrix(records)).toThrow(/PDF or mark it read-only/);
  records.at(-1).not_applicable = { pdf: "read-only" };
  records.at(-1).dirty_formats = [];
  expect(() => validateFullMatrix(records)).toThrow(/dirty DOCX/);
});

test("Scenario D permits no generic not-applicable exemptions", () => {
  expect(() =>
    validateRecord(
      record({
        scenario: "D",
        format: null,
        tab_count: 10,
        dirty_formats: ["docx"],
        not_applicable: { docx: "read-only" },
      }),
    ),
  ).toThrow(/only permits not_applicable\.pdf/);
  expect(compactRecord(record({ not_applicable: { pdf: "read-only" } })).not_applicable).toEqual({
    pdf: "read-only",
  });
  expect(
    validateRecord(
      record({
        scenario: "D",
        format: null,
        tab_count: 10,
        dirty_formats: ["docx"],
        not_applicable: { pdf: "read-only" },
        fixture: null,
      }),
    ).fixture,
  ).toBeNull();
});
