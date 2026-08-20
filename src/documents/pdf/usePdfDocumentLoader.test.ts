// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(),
  version: "test",
  PDFDataRangeTransport: class PDFDataRangeTransport {},
}));

async function loadLoader() {
  vi.resetModules();
  return import("./usePdfDocumentLoader");
}

describe("PDF benchmark password injection", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    (import.meta.env as Record<string, unknown>).DEV = true;
  });

  it("only exposes password while DEV benchmark autopilot is armed", async () => {
    vi.stubEnv("VITE_PDF_BENCH_PASSWORD", "viewright");
    const loader = await loadLoader();
    expect(loader.getPdfBenchPassword()).toBeNull();

    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    const armedLoader = await loadLoader();
    expect(armedLoader.getPdfBenchPassword()).toBe("viewright");
  });

  it("does not expose empty password", async () => {
    vi.stubEnv("VITE_PDF_BENCH_AUTOPILOT", "1");
    vi.stubEnv("VITE_PDF_BENCH_PASSWORD", "");
    const loader = await loadLoader();
    expect(loader.getPdfBenchPassword()).toBeNull();
  });
});
