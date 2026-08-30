import { describe, expect, it } from "vitest";
import {
  computeSourceDigest,
  isAddTextDraft,
  isPdfAddText,
  isPdfEditErrorCode,
  isPdfOcrCorrection,
  isPdfSourceEdit,
  isSessionDirty,
  isSourceEditDraft,
  PDF_EDIT_ERROR_CODES,
  type PdfAddText,
  type PdfEditCommand,
  type PdfEditError,
  type PdfOcrCorrection,
  type PdfSourceEdit,
  type PdfSourceLocator,
  type PdfTextAppearance,
  type PdfTextDraft,
} from "./pdfEditModel";

const appearance: PdfTextAppearance = {
  fontId: "source-serif-4",
  family: "Source Serif 4",
  sizePt: 12,
  color: { r: 0, g: 0, b: 0, alpha: 1 },
};

const locator: PdfSourceLocator = {
  documentSha256: "deadbeef",
  page: 1,
  islandDigest: "island-1",
  spans: [
    {
      streamRef: [7, 0],
      contentsIndex: 0,
      operatorIndex: 3,
      operandIndex: 0,
      glyphStart: 0,
      glyphEnd: 4,
      expectedText: "test",
      expectedDigest: "digest-1",
    },
  ],
};

function sourceEdit(overrides: Partial<PdfSourceEdit> = {}): PdfSourceEdit {
  return {
    kind: "replaceSourceText",
    id: "cmd-1",
    locator,
    before: { text: "test", appearance },
    after: { text: "tested", appearance },
    availableBounds: { x: 0, y: 0, width: 100, height: 20 },
    ...overrides,
  };
}

function addText(overrides: Partial<PdfAddText> = {}): PdfAddText {
  return {
    kind: "addText",
    id: "cmd-2",
    page: 1,
    anchor: { x: 10, y: 10 },
    text: "new text",
    appearance,
    ...overrides,
  };
}

function ocrCorrection(overrides: Partial<PdfOcrCorrection> = {}): PdfOcrCorrection {
  return {
    kind: "correctOcrText",
    id: "cmd-ocr",
    page: 1,
    lineId: "1:0:abc",
    rect: { x: 10, y: 10, width: 80, height: 14 },
    text: "correct text",
    appearance,
    coverColor: { r: 1, g: 1, b: 1, alpha: 1 },
    backgroundProof: "nearUniform",
    ...overrides,
  };
}

describe("computeSourceDigest", () => {
  it("is deterministic for the same ordered command list", () => {
    const commands: PdfEditCommand[] = [sourceEdit(), addText()];
    expect(computeSourceDigest(commands)).toBe(computeSourceDigest(commands));
    expect(computeSourceDigest([sourceEdit(), addText()])).toBe(
      computeSourceDigest([sourceEdit(), addText()]),
    );
  });

  it("is insensitive to object key order within a command", () => {
    const a = sourceEdit();
    const b = {
      availableBounds: a.availableBounds,
      after: a.after,
      before: a.before,
      locator: a.locator,
      id: a.id,
      kind: a.kind,
    } as PdfSourceEdit;
    expect(computeSourceDigest([a])).toBe(computeSourceDigest([b]));
  });

  it("changes when command content changes", () => {
    const base = computeSourceDigest([sourceEdit()]);
    const changed = computeSourceDigest([sourceEdit({ id: "cmd-1-changed" })]);
    expect(base).not.toBe(changed);
  });

  it("is order-sensitive, matching undo/redo tail-truncation semantics", () => {
    const forward = computeSourceDigest([sourceEdit(), addText()]);
    const backward = computeSourceDigest([addText(), sourceEdit()]);
    expect(forward).not.toBe(backward);
  });

  it("changes when a command is appended (simulating a new edit)", () => {
    const before = computeSourceDigest([sourceEdit()]);
    const after = computeSourceDigest([sourceEdit(), addText()]);
    expect(before).not.toBe(after);
  });

  it("changes when a command is popped (simulating undo)", () => {
    const withBoth = computeSourceDigest([sourceEdit(), addText()]);
    const withOne = computeSourceDigest([sourceEdit()]);
    expect(withBoth).not.toBe(withOne);
  });

  it("has a fixed, distinguishable digest for empty history", () => {
    expect(computeSourceDigest([])).toBe("empty");
    expect(computeSourceDigest([])).not.toBe(computeSourceDigest([sourceEdit()]));
  });
});

describe("isSessionDirty", () => {
  it("is clean when digests match and annotations are untouched", () => {
    expect(
      isSessionDirty({
        sourceDigest: "abc",
        savedSourceDigest: "abc",
        annotationDirty: false,
      }),
    ).toBe(false);
  });

  it("is dirty when source digest diverges from the saved checkpoint", () => {
    expect(
      isSessionDirty({
        sourceDigest: "abc",
        savedSourceDigest: "def",
        annotationDirty: false,
      }),
    ).toBe(true);
  });

  it("is dirty when annotations changed even if source digest matches", () => {
    expect(
      isSessionDirty({
        sourceDigest: "abc",
        savedSourceDigest: "abc",
        annotationDirty: true,
      }),
    ).toBe(true);
  });

  it("survives undo across a save checkpoint: digest diverging from checkpoint stays dirty even after removing the most recent command", () => {
    const commands = [sourceEdit(), addText()];
    const savedSourceDigest = computeSourceDigest(commands);

    // Undo pops the most recent command — a different history than what was saved, so it must
    // read dirty even though nothing currently "looks new". A boolean was-written flag would get
    // this wrong; digest comparison does not.
    const afterUndo = computeSourceDigest([sourceEdit()]);
    expect(
      isSessionDirty({
        sourceDigest: afterUndo,
        savedSourceDigest,
        annotationDirty: false,
      }),
    ).toBe(true);
  });

  it("is clean again once undo returns to exactly the saved checkpoint's command list", () => {
    const savedSourceDigest = computeSourceDigest([sourceEdit()]);
    const afterUndo = computeSourceDigest([sourceEdit()]);
    expect(
      isSessionDirty({
        sourceDigest: afterUndo,
        savedSourceDigest,
        annotationDirty: false,
      }),
    ).toBe(false);
  });
});

describe("PdfEditCommand discriminated union narrowing", () => {
  it("narrows to PdfSourceEdit via isPdfSourceEdit, exposing locator/before/after", () => {
    const command: PdfEditCommand = sourceEdit();
    expect(isPdfSourceEdit(command)).toBe(true);
    expect(isPdfAddText(command)).toBe(false);
    if (isPdfSourceEdit(command)) {
      // Compile-time proof of narrowing: these fields only exist on PdfSourceEdit.
      expect(command.locator.islandDigest).toBe("island-1");
      expect(command.before.text).toBe("test");
      expect(command.after.text).toBe("tested");
    }
  });

  it("narrows to PdfAddText via isPdfAddText, exposing page/anchor", () => {
    const command: PdfEditCommand = addText();
    expect(isPdfAddText(command)).toBe(true);
    expect(isPdfSourceEdit(command)).toBe(false);
    if (isPdfAddText(command)) {
      expect(command.page).toBe(1);
      expect(command.anchor).toEqual({ x: 10, y: 10 });
    }
  });

  it("narrows to OCR correction via isPdfOcrCorrection", () => {
    const command: PdfEditCommand = ocrCorrection();
    expect(isPdfOcrCorrection(command)).toBe(true);
    if (isPdfOcrCorrection(command)) expect(command.lineId).toBe("1:0:abc");
  });

  it("switches over kind exhaustively without a default branch", () => {
    function describeCommand(command: PdfEditCommand): string {
      switch (command.kind) {
        case "replaceSourceText":
          return `replace:${command.id}`;
        case "addText":
          return `add:${command.id}`;
        case "correctOcrText":
          return `ocr:${command.id}`;
      }
    }
    expect(describeCommand(sourceEdit())).toBe("replace:cmd-1");
    expect(describeCommand(addText())).toBe("add:cmd-2");
    expect(describeCommand(ocrCorrection())).toBe("ocr:cmd-ocr");
  });
});

describe("PdfTextDraft discriminated narrowing", () => {
  const sourceEditDraft: PdfTextDraft = {
    kind: "sourceEdit",
    id: "draft-1",
    page: 1,
    rect: { x: 0, y: 0, width: 50, height: 12 },
    text: "editing",
    appearance,
    locator,
    originalText: "original",
    originalAppearance: appearance,
    availableBounds: { x: 0, y: 0, width: 100, height: 20 },
    anchor: null,
    overflow: false,
  };

  const addTextDraft: PdfTextDraft = {
    kind: "addText",
    id: "draft-2",
    page: 1,
    rect: { x: 10, y: 10, width: 40, height: 12 },
    text: "brand new",
    appearance,
    locator: null,
    originalText: null,
    originalAppearance: null,
    availableBounds: null,
    anchor: { x: 10, y: 10 },
    overflow: false,
  };

  it("isSourceEditDraft narrows locator to non-null", () => {
    expect(isSourceEditDraft(sourceEditDraft)).toBe(true);
    expect(isSourceEditDraft(addTextDraft)).toBe(false);
    if (isSourceEditDraft(sourceEditDraft)) {
      expect(sourceEditDraft.locator.islandDigest).toBe("island-1");
    }
  });

  it("isAddTextDraft narrows anchor to non-null", () => {
    expect(isAddTextDraft(addTextDraft)).toBe(true);
    expect(isAddTextDraft(sourceEditDraft)).toBe(false);
    if (isAddTextDraft(addTextDraft)) {
      expect(addTextDraft.anchor.x).toBe(10);
    }
  });
});

describe("PdfEditError code union", () => {
  it("lists exactly the §11 error variants, snake_case, with no duplicates", () => {
    const expected = [
      "stale_source",
      "source_digest_mismatch",
      "no_unique_match",
      "unsupported_transform",
      "unsupported_encoding",
      "missing_glyph",
      "font_embedding_denied",
      "text_overflow",
      "malformed_content",
      "encrypted_document",
      "annotation_serialization_failed",
      "verification_failed",
      "write_conflict",
    ];
    expect([...PDF_EDIT_ERROR_CODES].sort()).toEqual([...expected].sort());
    expect(new Set(PDF_EDIT_ERROR_CODES).size).toBe(PDF_EDIT_ERROR_CODES.length);
  });

  it("isPdfEditErrorCode accepts every declared code and rejects unknown strings", () => {
    for (const code of PDF_EDIT_ERROR_CODES) {
      expect(isPdfEditErrorCode(code)).toBe(true);
    }
    expect(isPdfEditErrorCode("not_a_real_code")).toBe(false);
    expect(isPdfEditErrorCode(42)).toBe(false);
    expect(isPdfEditErrorCode(null)).toBe(false);
  });

  it("a PdfEditError value carries code + contextual message, never document text by contract", () => {
    const error: PdfEditError = { code: "text_overflow", message: "run exceeds 2 available lines" };
    expect(isPdfEditErrorCode(error.code)).toBe(true);
    expect(error.message.length).toBeGreaterThan(0);
  });
});
