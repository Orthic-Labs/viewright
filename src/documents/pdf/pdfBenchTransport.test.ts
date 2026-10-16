import { describe, expect, it } from "vitest";
import {
  MAX_BUFFERED_PDF_BYTES,
  formatPdfRangeHeader,
  shouldRangeLoadInsteadOfBuffer,
} from "./pdfBenchTransport";

describe("pdf loader transport options", () => {
  it("range-loads instead of buffering past the cap", () => {
    expect(shouldRangeLoadInsteadOfBuffer(String(MAX_BUFFERED_PDF_BYTES + 1))).toBe(true);
    expect(shouldRangeLoadInsteadOfBuffer(String(MAX_BUFFERED_PDF_BYTES))).toBe(false);
    expect(shouldRangeLoadInsteadOfBuffer(null)).toBe(false);
  });
  it("formats inclusive range headers", () => {
    expect(formatPdfRangeHeader(0, 65536)).toBe("bytes=0-65535");
    expect(() => formatPdfRangeHeader(5, 5)).toThrow();
  });
});
