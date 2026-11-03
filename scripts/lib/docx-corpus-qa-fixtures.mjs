import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import { buildFixtureFiles } from "./docx-corpus-fixtures.mjs";

// Keep this map explicit: browser QA must prove rendered outcomes for every generated fixture,
// while slot 00 remains available for optional real-world WeChat dogfood bytes.
export const DOCX_CORPUS_MANIFEST = Object.freeze([
  {
    // Mandatory generated stand-in for the lost real-wechat-docx-copy.docx (issue #265).
    name: "00-wechat-export-repro",
    expectedText: [
      "装箱单（Packing List）",
      "Shenzhen Example Technology Co., Ltd.",
      "无线蓝牙耳机",
      "USB-C Charging Cable 1m",
      "货物已检验合格，Goods inspected and approved.",
    ],
    edit: true,
    structures: [
      { selector: ".layout-table", min: 1 },
      { selector: ".layout-table-row", min: 5 },
      { selector: ".layout-table-cell", min: 40 },
      { selector: ".layout-paragraph", min: 10 },
    ],
  },
  {
    name: "00-real-wechat-docx-copy",
    // Optional dogfood fixture: skipped with a logged note when the real file is absent.
    optional: true,
    expectedText: [],
    minimumTextLength: 1,
    edit: false,
    structures: [],
  },
  {
    name: "01-plain-paragraphs",
    expectedText: [
      "This is the first plain paragraph of the fidelity corpus.",
      "A second paragraph follows, with no special formatting at all.",
      "A third paragraph closes out the plain-text baseline case.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 3 }],
  },
  {
    name: "02-cjk-simplified",
    expectedText: [
      "这是一个中文段落，用于测试文档解析的完整性。",
      "最后一段验证长文本的往返保真度是否保持一致。",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 3 }],
  },
  {
    name: "03-cjk-traditional",
    expectedText: [
      "這是一個繁體中文段落，用於測試文件解析的完整性。",
      "第二段包含更多的繁體中文字符和標點符號。",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "04-mixed-cjk-latin",
    expectedText: [
      "ViewRight 是一个 document viewer",
      "Hello 世界",
      "日本語 and 한국어",
      "約2,900円",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 3 }],
  },
  {
    name: "05-japanese-kana",
    expectedText: [
      "これはひらがなとカタカナのテストです。",
      "コンピュータープログラムは正しく動作します。",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "06-korean-hangul",
    expectedText: [
      "이것은 한글 텍스트 테스트입니다.",
      "문서 파싱이 올바르게 작동하는지 확인합니다.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "07-tables-simple",
    expectedText: ["A table follows:", "Header A", "Row 2 Cell B", "Text after the table."],
    edit: true,
    structures: [
      { selector: ".layout-table", min: 1 },
      { selector: ".layout-table-row", min: 3 },
      { selector: ".layout-table-cell", min: 6 },
    ],
  },
  {
    name: "08-tables-nested",
    expectedText: ["Outer cell text before nested table.", "Nested cell"],
    edit: true,
    structures: [
      { selector: ".layout-table", min: 2 },
      { selector: ".layout-nested-table", min: 1 },
      { selector: ".layout-table-cell", min: 2 },
    ],
  },
  {
    name: "09-nested-lists",
    expectedText: [
      "Top-level item one",
      "Nested sub-item one-a",
      "Deeply nested one-b-i",
      "Top-level item two",
    ],
    edit: true,
    structures: [{ selector: ".layout-list-marker", min: 6 }],
  },
  {
    name: "10-headers-footers",
    expectedText: [
      "Body text with a header and footer attached.",
      "Confidential — Document Header",
      "Page footer text — ViewRight fidelity corpus",
    ],
    edit: true,
    structures: [
      { selector: ".layout-page-header", min: 1 },
      { selector: ".layout-page-footer", min: 1 },
    ],
  },
  {
    name: "11-embedded-image",
    expectedText: ["An embedded image follows this paragraph.", "Text after the image."],
    edit: true,
    // Inline drawings are painted directly as layout-run images; `.layout-image` is
    // reserved for anchored/block drawings. Require decoded pixels, not just node presence.
    structures: [{ selector: "img.layout-run-image", min: 1 }],
    loadedImages: { selector: "img.layout-run-image", min: 1 },
  },
  {
    name: "12-styles-theme",
    expectedText: [
      "Heading One Styled Text",
      "Body paragraph under the heading, using themed colors.",
      "Heading Two Styled Text",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 4 }],
  },
  {
    name: "13-tracked-changes-insert",
    expectedText: [
      "Original text before the insertion.",
      "This sentence was inserted via tracked changes.",
      "A second unaffected paragraph.",
    ],
    edit: true,
    structures: [{ selector: ".docx-insertion", min: 1 }],
  },
  {
    name: "14-tracked-changes-delete",
    // Editing view intentionally keeps deleted text visible with `.docx-deletion`
    // styling so users can review or reject changes.
    expectedText: [
      "Text that stays.",
      "This sentence was deleted via tracked changes.",
      "Text that continues after.",
    ],
    edit: true,
    structures: [{ selector: ".docx-deletion", min: 1 }],
  },
  {
    name: "15-comments",
    expectedText: [
      "This paragraph has an attached comment.",
      "A second paragraph without any comment.",
    ],
    edit: true,
    structures: [{ selector: "[data-comment-id='1']", min: 1 }],
    globalStructures: [
      {
        selector: ".docx-comment-card[data-comment-id='1']",
        min: 1,
        expectedText: "This is a review comment attached to the paragraph.",
      },
    ],
    saveDiagnostics: {
      commentIds: [1],
      expectedBody: "This is a review comment attached to the paragraph.",
    },
    featureExpectation: {
      feature: "comment-body",
      expectedVisibleOutcome:
        "anchored paragraph text & comment marker render; review body remains sidebar metadata",
    },
  },
  {
    name: "16-hyperlinks",
    expectedText: ["Visit the", "ViewRight homepage", "for more information."],
    edit: true,
    // Browser DOM keeps href attribute spelling while `HTMLAnchorElement.href` may canonicalize
    // the origin with a trailing slash; assert origin identity without coupling to that spelling.
    structures: [{ selector: "a[href^='https://viewright.cc']", min: 1 }],
  },
  {
    name: "17-page-breaks",
    expectedText: [
      "Content on page one.",
      "Content on page two, after an explicit page break.",
      "Content on page three, after a second page break.",
    ],
    edit: true,
    structures: [{ selector: ".layout-page", min: 3 }],
  },
  {
    name: "18-unicode-rtl-arabic",
    expectedText: [
      "مرحبا بكم في هذا المستند التجريبي.",
      "هذه فقرة ثانية باللغة العربية لاختبار النص من اليمين إلى اليسار.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "19-unicode-rtl-hebrew",
    expectedText: [
      "שלום וברוכים הבאים למסמך הבדיקה הזה.",
      "זהו פסקה שנייה בעברית לבדיקת טקסט מימין לשמאל.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "20-unicode-emoji",
    expectedText: [
      "Emoji stress test: 😀 😃 😄 😁 🎉 🚀 ✅ ❌ 🔥 💯",
      "👍🏻 👍🏽 👍🏿",
      "👨‍👩‍👧‍👦 🏳️‍🌈",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    name: "21-unicode-combining-marks",
    expectedText: [
      "NFD combining marks: é à ô ñ ç",
      "NFC precomposed equivalents: café àbc ôtel ñ garçon",
      "Việt Nam, Thành phố Hồ Chí Minh",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 3 }],
  },
  {
    name: "22-long-document-stress",
    expectedText: [
      "Stress paragraph 1 of 60",
      "Stress paragraph 30 of 60",
      "Stress paragraph 60 of 60",
    ],
    edit: true,
    structures: [
      { selector: ".layout-page", min: 2 },
      { selector: ".layout-paragraph", min: 60 },
    ],
  },
  {
    name: "23-empty-paragraphs-whitespace",
    expectedText: [
      "Paragraph with real content.",
      "Another paragraph with real content after blank/whitespace-only paragraphs.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 5 }],
  },
  {
    name: "24-special-xml-chars",
    expectedText: [
      "Text with special XML characters: <tag> & \"quotes\" 'apostrophes' and 100% > 50%.",
      "Ampersands & less-than < greater-than > in sequence: a & b < c > d.",
    ],
    edit: true,
    structures: [{ selector: ".layout-paragraph", min: 2 }],
  },
  {
    // Synthetic #265 defect class: pgSz 0 and no docDefaults; text must reach pixels after repair.
    name: "25-synthetic-wechat-like",
    expectedText: ["合同编号 Contract No.：", "示例贸易有限公司", "Synthetic Sample", "本文件为合成回归样本。"],
    edit: true,
    structures: [
      { selector: ".layout-table", min: 1 },
      { selector: ".layout-paragraph", min: 4 },
    ],
  },
]);

export function docxCorpusFileName(name) {
  return `${name}.docx`;
}

function decodeXmlEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractVisibleDocumentText(xml) {
  let out = "";
  let hiddenDepth = 0;
  let activeText = false;
  for (const token of xml.match(/<[^>]+>|[^<]+/g) ?? []) {
    if (!token.startsWith("<")) {
      if (activeText) out += decodeXmlEntities(token);
      continue;
    }
    const tag = token.match(/^<\/?\s*([\w:-]+)/)?.[1];
    if (!tag) continue;
    const closing = /^<\//.test(token);
    const selfClosing = /\/\s*>$/.test(token);
    if (tag === "w:t") {
      activeText = !closing && !selfClosing && hiddenDepth === 0;
      if (closing) activeText = false;
      continue;
    }
    if (tag === "w:delText") {
      activeText = false;
      continue;
    }
    if (tag === "w:del" || tag === "w:moveFrom") {
      if (closing) hiddenDepth = Math.max(0, hiddenDepth - 1);
      else if (!selfClosing) hiddenDepth += 1;
    }
  }
  return out;
}

async function sourceTextFromFixture(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  return documentXml ? extractVisibleDocumentText(documentXml) : "";
}

/** Materialize generated corpus bytes into static preview output before browser navigation. */
export async function materializeDocxCorpus(destination) {
  mkdirSync(destination, { recursive: true });
  const files = await buildFixtureFiles();
  const byName = new Map(files.map((fixture) => [fixture.name, fixture]));
  const materialized = [];
  for (const entry of DOCX_CORPUS_MANIFEST) {
    const fixture = byName.get(entry.name);
    if (!fixture) {
      if (entry.optional) {
        console.log(`SKIP (optional dogfood fixture absent): ${entry.name}`);
        continue;
      }
      throw new Error(`DOCX corpus fixture missing from generator: ${entry.name}`);
    }
    const fileName = docxCorpusFileName(entry.name);
    const bytes = Buffer.from(fixture.buffer);
    writeFileSync(join(destination, fileName), bytes);
    materialized.push({
      ...entry,
      fileName,
      byteLength: bytes.byteLength,
      inputSha256: createHash("sha256").update(bytes).digest("hex"),
      sourceText: await sourceTextFromFixture(fixture.buffer),
    });
  }
  return { files: materialized, manifest: DOCX_CORPUS_MANIFEST };
}
