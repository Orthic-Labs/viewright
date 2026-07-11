import { describe, expect, it, vi } from "vitest";
import { syncActiveFormatSavers } from "./activeFormatSavers";

describe("syncActiveFormatSavers", () => {
  it("restores the registered saver when a warm binary tab becomes active", () => {
    const saveDocx = vi.fn();
    const saveImage = vi.fn();
    const docxSaver = { current: null };
    const imageSaver = { current: null };
    const docxSavers = new Map([["/a.docx", saveDocx]]);
    const imageSavers = new Map([["/b.png", saveImage]]);

    syncActiveFormatSavers("/a.docx", docxSaver, imageSaver, docxSavers, imageSavers);
    expect(docxSaver.current).toBe(saveDocx);
    expect(imageSaver.current).toBeNull();

    syncActiveFormatSavers("/b.png", docxSaver, imageSaver, docxSavers, imageSavers);
    expect(docxSaver.current).toBeNull();
    expect(imageSaver.current).toBe(saveImage);

    syncActiveFormatSavers(null, docxSaver, imageSaver, docxSavers, imageSavers);
    expect(docxSaver.current).toBeNull();
    expect(imageSaver.current).toBeNull();
  });
});
