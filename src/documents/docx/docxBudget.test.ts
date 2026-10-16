import { describe, expect, it } from "vitest";
import {
  DOCX_MAX_ENTRIES,
  DOCX_MAX_ENTRY_BYTES,
  DOCX_MAX_UNCOMPRESSED_BYTES,
  DocxBudgetError,
  assertDocxWithinBudget,
} from "./docxBudget";

/** Minimal ZIP whose central directory declares the given (compressed, uncompressed) sizes. */
function fakeZip(entries: [number, number][]): ArrayBuffer {
  const cd = entries.length * 47;
  const buf = new ArrayBuffer(cd + 22);
  const v = new DataView(buf);
  entries.forEach(([c, u], i) => {
    const p = i * 47;
    v.setUint32(p, 0x02014b50, true);
    v.setUint32(p + 20, c, true);
    v.setUint32(p + 24, u, true);
    v.setUint16(p + 28, 1, true);
  });
  const e = cd;
  v.setUint32(e, 0x06054b50, true);
  v.setUint16(e + 10, entries.length, true);
  v.setUint32(e + 12, cd, true);
  v.setUint32(e + 16, 0, true);
  return buf;
}

describe("assertDocxWithinBudget", () => {
  it("accepts a normal and a tiny highly-compressed document", () => {
    expect(() => assertDocxWithinBudget(fakeZip([[5_000, 40_000], [90_000_00, 9_500_000]]))).not.toThrow();
    expect(() => assertDocxWithinBudget(fakeZip([[100, 50_000_000]]))).not.toThrow();
  });
  it("refuses an aggregate over budget", () => {
    const part = DOCX_MAX_UNCOMPRESSED_BYTES / 2 + 1;
    expect(() => assertDocxWithinBudget(fakeZip([[part, part], [part, part]]))).toThrow(DocxBudgetError);
  });
  it("refuses an oversize single entry", () => {
    expect(() => assertDocxWithinBudget(fakeZip([[1000, DOCX_MAX_ENTRY_BYTES + 1]]))).toThrow(/part/);
  });
  it("refuses a high-ratio bomb", () => {
    expect(() => assertDocxWithinBudget(fakeZip([[100_000, 200_000_000]]))).toThrow(/:1/);
  });
  it("refuses too many entries and ZIP64 sentinels", () => {
    const many = Array.from({ length: DOCX_MAX_ENTRIES + 1 }, () => [1, 1] as [number, number]);
    expect(() => assertDocxWithinBudget(fakeZip(many))).toThrow(/parts/);
    expect(() => assertDocxWithinBudget(fakeZip([[1, 0xffffffff]]))).toThrow(DocxBudgetError);
  });
  it("ignores non-zip input", () => {
    expect(() => assertDocxWithinBudget(new ArrayBuffer(100))).not.toThrow();
  });
});
