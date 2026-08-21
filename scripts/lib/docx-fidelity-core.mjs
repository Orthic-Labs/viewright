// Shared truth-extraction + round-trip layer for the DOCX fidelity gate (V-J).
//
// Two independent readings of the SAME .docx bytes are compared by the gate:
//   1. groundTruthText()  — reads word/document.xml straight out of the zip and extracts
//                            visible text runs. This is the "truth" side: what text runs render
//                            in the file, with zero dependency on the vendored parser being
//                            correct. Deleted text and move sources are excluded; insertions
//                            and move destinations are included.
//   2. roundTripText()    — runs the file through the SAME parse path DocxPane.tsx uses
//                            (@eigenpal/docx-editor-core's parseDocx), extracts visible text
//                            from the parsed model, serializes back to a new .docx via
//                            repackDocx, and re-extracts. This is the "parse+serialize" layer —
//                            the spec's own documented fallback for when the paint path (ProseMirror
//                            + DOM layout) can't run headless in Node.
//
// A file whose groundTruthText() is non-empty but whose roundTripText() comes back empty is
// exactly the blank-render failure class from state.md 2026-06-12 (real-wechat-docx-copy.docx:
// 70 extractable text runs, blank editor). That's what check-docx-fidelity.mjs gates on.

import JSZip from "jszip";
import { parseDocx, repackDocx } from "@eigenpal/docx-editor-core/headless";

/**
 * Reads word/document.xml directly from the zip and extracts visible <w:t> run text in document
 * order. This does NOT go through the vendored parser — it is the independent ground truth the
 * parser is judged against, per the lane spec ("extract expected text runs directly from the
 * zip's word/document.xml (the truth)"). OOXML deletion text and move sources are not visible
 * document content, while tracked insertions and move destinations are visible.
 *
 * @param {ArrayBuffer|Uint8Array} buffer
 * @returns {Promise<string>}
 */
export async function groundTruthText(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file("word/document.xml");
  if (!entry) return "";
  const xml = await entry.async("string");
  return extractTextRuns(xml);
}

/**
 * Extracts the concatenated visible text of <w:t> elements in a document.xml (or header/footer)
 * string, in document order. Deliberately narrow (w:t only, not every element's textContent) so
 * it mirrors what a real Word run actually renders as visible text, and so it stays independent
 * of the vendored parser's own text-extraction logic. Text nested in w:del or w:moveFrom is
 * excluded; w:ins and w:moveTo remain included.
 *
 * @param {string} xml
 * @returns {string}
 */
export function extractTextRuns(xml) {
  let out = "";
  let hiddenDepth = 0;
  let activeText = false;

  for (const token of xml.match(/<[^>]+>|[^<]+/g) ?? []) {
    if (!token.startsWith("<")) {
      if (activeText) out += decodeXmlEntities(token);
      continue;
    }

    const tagMatch = token.match(/^<\/?\s*([\w:-]+)/);
    if (!tagMatch) continue;
    const tagName = tagMatch[1];
    const isClosing = /^<\//.test(token);
    const isSelfClosing = /\/\s*>$/.test(token);

    if (tagName === "w:t") {
      activeText = !isClosing && !isSelfClosing && hiddenDepth === 0;
      if (isClosing) activeText = false;
      continue;
    }

    if (tagName === "w:delText") {
      activeText = false;
      continue;
    }

    if (tagName === "w:del" || tagName === "w:moveFrom") {
      if (isClosing) hiddenDepth = Math.max(0, hiddenDepth - 1);
      else if (!isSelfClosing) hiddenDepth += 1;
    }
  }
  return out;
}

/**
 * Extracts visible text from the parsed DOCX model used by the fidelity gate.
 *
 * The editor model retains richer content than its general-purpose text helpers, so the gate
 * walks that model independently when measuring parse/serialize survival. Nested tables recurse
 * through table-cell blocks. Tracked insertions and move destinations are visible document
 * content; deleted text and move sources are excluded because their OOXML text is not part of the
 * accepted document body.
 *
 * @param {{content?: unknown[]}} body
 * @returns {string}
 */
export function extractModelText(body) {
  if (!body || !Array.isArray(body.content)) return "";
  return extractBlocks(body.content);
}

function extractBlocks(blocks) {
  return blocks
    .map((block) => {
      if (!block || typeof block !== "object") return "";
      if (block.type === "paragraph") return extractParagraphText(block);
      if (block.type === "table") return extractTableText(block);
      return "";
    })
    .join("\n");
}

function extractParagraphText(paragraph) {
  if (!Array.isArray(paragraph.content)) return "";
  return paragraph.content.map(extractInlineText).join("");
}

function extractInlineText(item) {
  if (!item || typeof item !== "object") return "";

  switch (item.type) {
    case "run":
      return extractRunText(item);
    case "hyperlink":
      return Array.isArray(item.children) ? item.children.map(extractInlineText).join("") : "";
    case "insertion":
    case "moveTo":
      return Array.isArray(item.content) ? item.content.map(extractInlineText).join("") : "";
    case "deletion":
    case "moveFrom":
      return "";
    default:
      return "";
  }
}

function extractRunText(run) {
  if (!Array.isArray(run.content)) return "";
  return run.content
    .filter((content) => content?.type === "text")
    .map((content) => content.text ?? "")
    .join("");
}

function extractTableText(table) {
  if (!Array.isArray(table.rows)) return "";
  const cells = [];
  for (const row of table.rows) {
    if (!Array.isArray(row?.cells)) continue;
    for (const cell of row.cells) {
      cells.push(Array.isArray(cell?.content) ? extractBlocks(cell.content) : "");
    }
  }
  return cells.join("\t");
}

function decodeXmlEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Runs a .docx buffer through the same parse path DocxPane.tsx uses (parseDocx from
 * @eigenpal/docx-editor-core), extracts visible model text, serializes back to a fresh .docx
 * buffer via repackDocx, and re-extracts. Returns both readings plus any parser warnings so the
 * gate can report exactly where fidelity was lost.
 *
 * preloadFonts is forced off: the vendored parser's font loader touches `document`/`document.fonts`
 * (browser-only globals) when preloadFonts defaults to true, which fails outright in plain Node —
 * this is the "paint path can't run headless" boundary the lane spec calls out. Font preloading has
 * no bearing on text survival, so disabling it is safe for this gate's purpose.
 *
 * @param {ArrayBuffer} buffer
 * @returns {Promise<{parsedText: string, roundTrippedText: string, warnings: string[], error?: string}>}
 */
export async function roundTripText(buffer) {
  try {
    const doc = await parseDocx(buffer, { preloadFonts: false });
    const parsedText = extractModelText(doc.package.document);
    const warnings = doc.warnings ?? [];

    let roundTrippedText = "";
    try {
      const repacked = await repackDocx(doc);
      const doc2 = await parseDocx(repacked, { preloadFonts: false });
      roundTrippedText = extractModelText(doc2.package.document);
    } catch (repackError) {
      return {
        parsedText,
        roundTrippedText: "",
        warnings,
        error: `repack/reparse failed: ${describeError(repackError)}`,
      };
    }

    return { parsedText, roundTrippedText, warnings };
  } catch (parseError) {
    return {
      parsedText: "",
      roundTrippedText: "",
      warnings: [],
      error: `parse failed: ${describeError(parseError)}`,
    };
  }
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Fidelity score: fraction of the ground-truth text's non-whitespace characters that also
 * appear (as a character multiset, order-insensitive) in the candidate text. Order-insensitive
 * and multiset-based because the vendored parser/serializer can legitimately reorder trivial
 * whitespace-run boundaries without losing content — the gate cares about DROPPED text, not
 * byte-identical layout.
 *
 * @param {string} truth
 * @param {string} candidate
 * @returns {number} 0..1
 */
export function fidelityScore(truth, candidate) {
  const truthChars = charMultiset(truth);
  const totalTruth = sumCounts(truthChars);
  if (totalTruth === 0) return 1; // nothing to lose
  const candidateChars = charMultiset(candidate);
  let survived = 0;
  for (const [ch, count] of truthChars) {
    survived += Math.min(count, candidateChars.get(ch) ?? 0);
  }
  return survived / totalTruth;
}

function charMultiset(text) {
  const map = new Map();
  for (const ch of text) {
    if (/\s/.test(ch)) continue;
    map.set(ch, (map.get(ch) ?? 0) + 1);
  }
  return map;
}

function sumCounts(map) {
  let total = 0;
  for (const count of map.values()) total += count;
  return total;
}
