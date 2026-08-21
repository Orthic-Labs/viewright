import { describe, expect, it } from "vitest";
import { readPdfPageText } from "./usePdfSearch";

describe("readPdfPageText", () => {
  it("collects text from stream chunks, including native WKWebView text-layer output", async () => {
    const page = {
      streamTextContent: () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({
              items: [{ str: "Benchmark page 1" }, { type: "beginMarkedContent" }],
            });
            controller.enqueue({ items: [{ str: "of 40" }] });
            controller.close();
          },
        }),
    } as never;

    await expect(readPdfPageText(page)).resolves.toBe("Benchmark page 1 of 40");
  });
});
