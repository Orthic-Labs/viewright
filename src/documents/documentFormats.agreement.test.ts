import { describe, expect, it } from "vitest";
import agreementCasesTsv from "../../shared/document_format_cases.tsv?raw";
import { formatFromPath } from "./types";

// Cross-layer agreement: the same cases are asserted by Rust `format_of` in
// src-tauri/src/documents_tests.rs. Editing one side's classifier without the other fails here or there.
const cases = agreementCasesTsv
  .split(/\r?\n/)
  .filter((line) => line.length > 0 && !line.startsWith("#"))
  .map((line) => {
    const [path, format] = line.split("\t");
    return { path, format };
  });

describe("document format agreement (shared with Rust format_of)", () => {
  it("has cases", () => {
    expect(cases.length).toBeGreaterThan(10);
  });

  it.each(cases)("classifies $path as $format", ({ path, format }) => {
    expect(formatFromPath(path)).toBe(format);
  });
});
