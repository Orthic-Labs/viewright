import { describe, expect, it } from "vitest";
import { formatPdfRangeHeader, parseContentRangeTotal } from "./pdfBenchTransport";

describe("PDF benchmark range helpers", () => {
  it("formats PDF.js end-exclusive byte ranges as HTTP inclusive ranges", () => {
    expect(formatPdfRangeHeader(0, 65_536)).toBe("bytes=0-65535");
    expect(formatPdfRangeHeader(65_536, 131_072)).toBe("bytes=65536-131071");
  });

  it("rejects invalid ranges", () => {
    expect(() => formatPdfRangeHeader(10, 10)).toThrow();
    expect(() => formatPdfRangeHeader(-1, 10)).toThrow();
  });

  it("parses a total PDF length from Content-Range", () => {
    expect(parseContentRangeTotal("bytes 0-0/104857600")).toBe(104_857_600);
    expect(parseContentRangeTotal("bytes 0-65535/104857600")).toBe(104_857_600);
    expect(parseContentRangeTotal("bytes */104857600")).toBeNull();
    expect(parseContentRangeTotal(null)).toBeNull();
  });
});
