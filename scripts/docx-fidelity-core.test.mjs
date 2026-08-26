// Unit test for the DOCX fidelity gate's truth-extraction layer (V-J). Proves the "truth" side
// of check-docx-fidelity.mjs isn't vacuous: groundTruthText() must actually find text that was
// deliberately planted into a freshly-built corpus fixture, and must NOT find text that was
// never planted. Also covers the parse+serialize round-trip layer and the fidelity-scoring
// helper on a couple of edge cases (empty truth, dropped text).
//
// This is the "also a unit test that the extractor finds the planted text in a generated
// fixture (proves the truth side isn't vacuous)" requirement from the V-J lane spec — the gate
// script itself (check-docx-fidelity.mjs) IS the test for the corpus as a whole; this file
// verifies the primitive the gate is built on.

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildDocxPackage, escapeXmlText } from "./lib/docx-package-builder.mjs";
import {
  extractTextRuns,
  extractModelText,
  fidelityScore,
  groundTruthText,
  roundTripText,
} from "./lib/docx-fidelity-core.mjs";
import { buildFixtureFiles, FIXTURES } from "./lib/docx-corpus-fixtures.mjs";

function paragraphXml(text) {
  return `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
}

describe("groundTruthText", () => {
  it("finds text deliberately planted into a freshly-built .docx package", async () => {
    const planted = "The quick brown fox jumps over the lazy dog — planted marker 8f3c1a.";
    const buffer = await buildDocxPackage({ documentXml: paragraphXml(planted) });

    const truth = await groundTruthText(buffer);

    expect(truth).toContain(planted);
  });

  it("does NOT find text that was never planted (truth side isn't a rubber stamp)", async () => {
    const planted = "Only this sentence exists in the document body.";
    const buffer = await buildDocxPackage({ documentXml: paragraphXml(planted) });

    const truth = await groundTruthText(buffer);

    expect(truth).not.toContain("this text was never written into the fixture");
  });

  it("returns empty string for a valid zip lacking word/document.xml", async () => {
    const zip = new JSZip();
    zip.file("not-a-docx.txt", "this zip has no word/document.xml part");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });

    const truth = await groundTruthText(buffer);

    expect(truth).toBe("");
  });
});

describe("extractTextRuns", () => {
  it("concatenates multiple <w:t> runs in document order and decodes XML entities", () => {
    const xml = `<w:body><w:p><w:r><w:t>Hello &amp; </w:t></w:r><w:r><w:t>welcome</w:t></w:r></w:p></w:body>`;
    expect(extractTextRuns(xml)).toBe("Hello & welcome");
  });

  it("excludes deleted and move-source text while keeping insertions and move destinations", () => {
    const xml = `<w:body><w:p><w:r><w:t>before </w:t></w:r><w:del><w:r><w:delText>deleted </w:delText></w:r></w:del><w:moveFrom><w:r><w:t>moved away </w:t></w:r></w:moveFrom><w:ins><w:r><w:t>inserted </w:t></w:r></w:ins><w:moveTo><w:r><w:t>moved here</w:t></w:r></w:moveTo><w:r><w:t> after</w:t></w:r></w:p></w:body>`;
    expect(extractTextRuns(xml)).toBe("before inserted moved here after");
  });

  it("does not treat text following a self-closing run as visible run content", () => {
    const xml = `<w:body><w:p><w:r><w:t/></w:r>outside<w:r><w:t>visible</w:t></w:r></w:p></w:body>`;
    expect(extractTextRuns(xml)).toBe("visible");
  });

  it("ignores non-<w:t> element text", () => {
    const xml = `<w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Real text</w:t></w:r></w:p></w:body>`;
    expect(extractTextRuns(xml)).toBe("Real text");
  });
});

describe("extractModelText", () => {
  it("recurses through nested tables and keeps visible tracked content", () => {
    const run = (text) => ({ type: "run", content: [{ type: "text", text }] });
    const body = {
      content: [
        {
          type: "paragraph",
          content: [
            run("before "),
            { type: "insertion", content: [run("inserted ")] },
            { type: "deletion", content: [run("deleted ")] },
            { type: "moveFrom", content: [run("moved away ")] },
            { type: "moveTo", content: [run("moved here")] },
          ],
        },
        {
          type: "table",
          rows: [
            {
              cells: [
                {
                  content: [
                    { type: "paragraph", content: [run("outer")] },
                    {
                      type: "table",
                      rows: [
                        { cells: [{ content: [{ type: "paragraph", content: [run("inner")] }] }] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    expect(extractModelText(body)).toBe("before inserted moved here\nouter\ninner");
  });
});

describe("roundTripText (parse + serialize layer)", () => {
  it("survives a plain planted paragraph through parse -> editor model -> serialize -> re-parse", async () => {
    const planted = "Round-trip survival marker 2f9e7b for the fidelity gate's own primitive.";
    const buffer = await buildDocxPackage({ documentXml: paragraphXml(planted) });

    const truth = await groundTruthText(buffer);
    const { parsedText, roundTrippedText, error } = await roundTripText(buffer);

    expect(error).toBeUndefined();
    expect(parsedText).toContain(planted);
    expect(roundTrippedText).toContain(planted);
    expect(fidelityScore(truth, parsedText)).toBeGreaterThanOrEqual(0.99);
    expect(fidelityScore(truth, roundTrippedText)).toBeGreaterThanOrEqual(0.99);
  });

  it.each(["08-tables-nested", "13-tracked-changes-insert"])(
    "preserves %s content with model extraction",
    async (fixtureName) => {
      const fixture = (await buildFixtureFiles()).find(({ name }) => name === fixtureName);
      expect(fixture).toBeDefined();

      const truth = await groundTruthText(fixture.buffer);
      const { parsedText, roundTrippedText, error } = await roundTripText(fixture.buffer);

      expect(error).toBeUndefined();
      expect(fidelityScore(truth, parsedText)).toBeGreaterThanOrEqual(0.99);
      expect(fidelityScore(truth, roundTrippedText)).toBeGreaterThanOrEqual(0.99);
    },
  );

  it("keeps move destinations while excluding move sources in truth and round-trip readings", async () => {
    const documentXml = `<w:p><w:r><w:t xml:space="preserve">before </w:t></w:r><w:moveFrom w:id="1"><w:r><w:t>moved away </w:t></w:r></w:moveFrom><w:moveTo w:id="1"><w:r><w:t>moved here </w:t></w:r></w:moveTo><w:r><w:t>after</w:t></w:r></w:p>`;
    const buffer = await buildDocxPackage({ documentXml });

    const truth = await groundTruthText(buffer);
    const { parsedText, roundTrippedText, error } = await roundTripText(buffer);

    expect(error).toBeUndefined();
    expect(truth).toBe("before moved here after");
    expect(parsedText).toBe(truth);
    expect(roundTrippedText).toBe(truth);
    expect(fidelityScore(truth, parsedText)).toBe(1);
    expect(fidelityScore(truth, roundTrippedText)).toBe(1);
  });
});

describe("fidelityScore", () => {
  it("scores 1 when candidate contains every truth character", () => {
    expect(fidelityScore("hello world", "hello world")).toBe(1);
  });

  it("scores 1 for empty truth (nothing to lose)", () => {
    expect(fidelityScore("", "anything")).toBe(1);
  });

  it("scores below 1 when candidate drops truth content (the blank-render class)", () => {
    expect(fidelityScore("hello world", "")).toBe(0);
  });

  it("is order-insensitive (whitespace-run reordering doesn't count as loss)", () => {
    expect(fidelityScore("ab cd", "cd ab")).toBe(1);
  });
});

describe("corpus fixture generation (used by the gate)", () => {
  it("builds all defined FIXTURES with non-empty ground-truth text", async () => {
    const files = await buildFixtureFiles();
    // At least the 24 generated FIXTURES must be present (the optional real-wechat dogfood file
    // may or may not be included depending on the local machine — see docx-corpus-fixtures.mjs).
    expect(files.length).toBeGreaterThanOrEqual(FIXTURES.length);

    for (const file of files) {
      const truth = await groundTruthText(file.buffer);
      expect(
        truth.length,
        `fixture "${file.name}" should have non-empty ground-truth text`,
      ).toBeGreaterThan(0);
    }
  });
});
