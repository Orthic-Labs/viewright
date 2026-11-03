// Shared fixture definitions for the DOCX fidelity corpus (V-J): 20+ genuinely diverse .docx
// files, built entirely by script (JSZip + hand-authored OOXML), covering the text-survival
// failure classes a paint-path fix will be judged against — CJK (the proven state.md 2026-06-12
// failure class), mixed CJK/latin, tables, nested lists, headers/footers, embedded images,
// styles/themes, tracked-changes markup, comments, hyperlinks, page breaks, and Unicode edge
// cases (RTL, emoji, combining marks).
//
// Generated-not-downloaded keeps licensing clean and the corpus reproducible from source —
// building it always reproduces the exact same fixtures (deterministic content).
//
// This module is the single source of truth for fixture content, shared by:
//   - scripts/gen-docx-corpus.mjs         writes the corpus to dogfood-fixtures/docx/corpus/
//                                          for local dogfooding / manual inspection.
//   - scripts/check-docx-fidelity.mjs     regenerates the corpus in-memory (no committed
//                                          binaries — dogfood-fixtures/ is gitignored repo-wide)
//                                          to gate on text-survival fidelity.

import { existsSync, copyFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDocxPackage,
  headerRelId,
  footerRelId,
  escapeXmlText,
} from "./docx-package-builder.mjs";
import { minimalPng } from "../png-fixture.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function p(text) {
  return `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
}

function pStyled(text, styleId) {
  return `<w:p><w:pPr><w:pStyle w:val="${styleId}"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
}

const SECT_PR = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;


/**
 * 00-wechat-export-repro: stands in for the lost real-wechat-docx-copy.docx (issue #265,
 * state.md 2026-06-12: 14 KB, 70 w:t runs, normal paragraphs + tables, black text, mixed
 * Chinese/English packing list). Reproduces the WeChat-export traits: eastAsia-only w:rFonts,
 * w:lang eastAsia zh-CN, dxa tables with w:tblGrid, A4 sectPr with docGrid linePitch, and
 * w:snapToGrid paragraphs. Run count is asserted at build time.
 */
export const WECHAT_REPRO_TEXT_RUNS = {
  title: ["装箱单（Packing List）"],
  lines: [
    ["卖方 Seller：", "深圳市示例科技有限公司", "Shenzhen Example Technology Co., Ltd."],
    ["地址 Address：", "广东省深圳市南山区科技园路 88 号", "No. 88 Keji Road, Nanshan, Shenzhen"],
    ["买方 Buyer：", "Example Trading GmbH"],
    ["联系人 Contact：", "张伟 Zhang Wei", "电话 Tel：", "+86 755 0000 0000"],
    ["发票号 Invoice No.：", "INV-2026-0042", "日期 Date：", "2026-06-12"],
  ],
  header: ["序号 No.", "品名", "Description", "规格 Spec", "数量 Qty", "单位 Unit", "毛重 G.W.(kg)", "净重 N.W.(kg)"],
  rows: [
    ["1", "无线蓝牙耳机", "Wireless Bluetooth Earphones", "BT-200", "500", "个 pcs", "120.5", "110.0"],
    ["2", "移动电源", "Power Bank 10000mAh", "PB-10K", "300", "个 pcs", "96.0", "88.5"],
    ["3", "手机保护壳", "Phone Case (Silicone)", "PC-S01", "1200", "个 pcs", "84.0", "76.0"],
    ["4", "充电数据线", "USB-C Charging Cable 1m", "CB-C1", "2000", "条 pcs", "60.0", "52.0"],
  ],
  after: [
    ["合计 Total：", "4000", "360.5", "326.5"],
    ["包装 Packing：", "纸箱 Carton，共 48 箱 (48 cartons)"],
    ["唛头 Shipping Mark：", "N/M", "页码 Page：1/1"],
    ["备注 Remarks：", "货物已检验合格，Goods inspected and approved."],
    ["签字 Signature：", "______________"],
  ],
};

function wechatRun(text) {
  return `<w:r><w:rPr><w:rFonts w:eastAsia="微软雅黑" w:hint="eastAsia"/><w:color w:val="000000"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r>`;
}

function wechatPara(texts, { font = "微软雅黑", jc } = {}) {
  const runs = [].concat(texts).map((t) => wechatRun(t).replace("微软雅黑", font)).join("");
  return `<w:p><w:pPr><w:snapToGrid w:val="0"/>${jc ? `<w:jc w:val="${jc}"/>` : ""}<w:rPr><w:rFonts w:eastAsia="${font}"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:pPr>${runs}</w:p>`;
}

function wechatCell(text, width, font = "SimSun") {
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${wechatPara(text, { font })}</w:tc>`;
}

function wechatTable(widths, rows) {
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  const border = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`)
    .join("");
  const trs = rows
    .map((cells) => `<w:tr>${cells.map((c, i) => wechatCell(c, widths[i])).join("")}</w:tr>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>`;
}

const WECHAT_SECT_PR = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/><w:cols w:space="425"/><w:docGrid w:type="lines" w:linePitch="312"/></w:sectPr>`;

function buildWechatReproXml() {
  const d = WECHAT_REPRO_TEXT_RUNS;
  const parts = [wechatPara(d.title, { jc: "center" })];
  for (const line of d.lines) parts.push(wechatPara(line));
  parts.push(wechatTable([540, 1100, 2000, 800, 700, 700, 700, 700], [d.header, ...d.rows]));
  for (const line of d.after) parts.push(wechatPara(line));
  const xml = parts.join("");
  const runs = (xml.match(/<w:t /g) ?? []).length;
  if (runs !== 70) throw new Error(`00-wechat-export-repro must keep 70 w:t runs, built ${runs}`);
  return xml + WECHAT_SECT_PR;
}

/** Each entry: { name, build: () => Promise<{documentXml, ...packageBuilderSpec}> } */
export const FIXTURES = [
  {
    name: "00-wechat-export-repro",
    async build() {
      return { documentXml: buildWechatReproXml() };
    },
  },
  {
    name: "01-plain-paragraphs",
    async build() {
      const paras = [
        "This is the first plain paragraph of the fidelity corpus.",
        "A second paragraph follows, with no special formatting at all.",
        "A third paragraph closes out the plain-text baseline case.",
      ]
        .map(p)
        .join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "02-cjk-simplified",
    async build() {
      // The proven failure class from state.md 2026-06-12 (real-wechat-docx-copy.docx): CJK text.
      const paras = [
        p("这是一个中文段落，用于测试文档解析的完整性。"),
        p("第二段包含更多的简体中文字符和标点符号。"),
        p("最后一段验证长文本的往返保真度是否保持一致。"),
      ].join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "03-cjk-traditional",
    async build() {
      const paras = [
        p("這是一個繁體中文段落，用於測試文件解析的完整性。"),
        p("第二段包含更多的繁體中文字符和標點符號。"),
      ].join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "04-mixed-cjk-latin",
    async build() {
      const paras = [
        p("ViewRight 是一个 document viewer，支持 DOCX 和 PDF 格式。"),
        p("Mixed script test: Hello 世界, this is 日本語 and 한국어 in one paragraph."),
        p("価格は $19.99 (約2,900円) です。Price is $19.99 (approximately ¥2,900)."),
      ].join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "05-japanese-kana",
    async build() {
      const paras = [
        p("これはひらがなとカタカナのテストです。"),
        p("コンピュータープログラムは正しく動作します。"),
      ].join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "06-korean-hangul",
    async build() {
      const paras = [
        p("이것은 한글 텍스트 테스트입니다."),
        p("문서 파싱이 올바르게 작동하는지 확인합니다."),
      ].join("");
      return { documentXml: paras + SECT_PR };
    },
  },
  {
    name: "07-tables-simple",
    async build() {
      const table = `<w:tbl>
        <w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>
        </w:tblBorders></w:tblPr>
        <w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>
        <w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Header A")}</w:tc><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Header B")}</w:tc></w:tr>
        <w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Row 1 Cell A")}</w:tc><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Row 1 Cell B")}</w:tc></w:tr>
        <w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Row 2 Cell A")}</w:tc><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p("Row 2 Cell B")}</w:tc></w:tr>
      </w:tbl>`;
      return { documentXml: p("A table follows:") + table + p("Text after the table.") + SECT_PR };
    },
  },
  {
    name: "08-tables-nested",
    async build() {
      const innerTable = `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="1500"/></w:tblGrid>
        <w:tr><w:tc><w:tcPr><w:tcW w:w="1500" w:type="dxa"/></w:tcPr>${p("Nested cell")}</w:tc></w:tr></w:tbl>`;
      const outerTable = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid><w:gridCol w:w="6000"/></w:tblGrid>
        <w:tr><w:tc><w:tcPr><w:tcW w:w="6000" w:type="dxa"/></w:tcPr>${p("Outer cell text before nested table.")}${innerTable}</w:tc></w:tr></w:tbl>`;
      return { documentXml: outerTable + SECT_PR };
    },
  },
  {
    name: "09-nested-lists",
    async build() {
      const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:start w:val="1"/></w:lvl>
    <w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/><w:start w:val="1"/></w:lvl>
    <w:lvl w:ilvl="2"><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%3."/><w:start w:val="1"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>`;
      const item = (text, ilvl) =>
        `<w:p><w:pPr><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
      const body = [
        item("Top-level item one", 0),
        item("Nested sub-item one-a", 1),
        item("Nested sub-item one-b", 1),
        item("Deeply nested one-b-i", 2),
        item("Top-level item two", 0),
        item("Nested sub-item two-a", 1),
      ].join("");
      return { documentXml: body + SECT_PR, numberingXml };
    },
  },
  {
    name: "10-headers-footers",
    async build() {
      const headerXml = `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p("Confidential — Document Header")}</w:hdr>`;
      const footerXml = `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p("Page footer text — ViewRight fidelity corpus")}</w:ftr>`;
      const headers = { "header1.xml": headerXml };
      const footers = { "footer1.xml": footerXml };
      const sectPr = `<w:sectPr>
        <w:headerReference w:type="default" r:id="${headerRelId("header1.xml")}"/>
        <w:footerReference w:type="default" r:id="${footerRelId("footer1.xml")}"/>
        <w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      </w:sectPr>`;
      return {
        documentXml: p("Body text with a header and footer attached.") + sectPr,
        headers,
        footers,
      };
    },
  },
  {
    name: "11-embedded-image",
    async build() {
      const png = minimalPng(64, 48);
      const imageRelId = "rIdImg1";
      const drawing = `<w:p><w:r><w:drawing>
        <wp:inline distT="0" distB="0" distL="0" distR="0">
          <wp:extent cx="609600" cy="457200"/>
          <wp:docPr id="1" name="Fidelity Corpus Image"/>
          <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic><pic:blipFill><a:blip r:embed="${imageRelId}"/></pic:blipFill>
              <pic:spPr><a:xfrm><a:ext cx="609600" cy="457200"/></a:xfrm></pic:spPr>
            </pic:pic>
          </a:graphicData></a:graphic>
        </wp:inline>
      </w:drawing></w:r></w:p>`;
      return {
        documentXml:
          p("An embedded image follows this paragraph.") +
          drawing +
          p("Text after the image.") +
          SECT_PR,
        media: [{ name: "image1.png", bytes: png, contentType: { ext: "png", mime: "image/png" } }],
        imageRels: [{ id: imageRelId, target: "media/image1.png" }],
      };
    },
  },
  {
    name: "12-styles-theme",
    async build() {
      const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Fidelity Corpus Theme">
  <a:themeElements>
    <a:clrScheme name="Corpus">
      <a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
      <a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1F3864"/></a:dk2>
      <a:lt2><a:srgbClr val="EEECE1"/></a:lt2>
      <a:accent1><a:srgbClr val="4472C4"/></a:accent1>
      <a:accent2><a:srgbClr val="ED7D31"/></a:accent2>
      <a:accent3><a:srgbClr val="A5A5A5"/></a:accent3>
      <a:accent4><a:srgbClr val="FFC000"/></a:accent4>
      <a:accent5><a:srgbClr val="5B9BD5"/></a:accent5>
      <a:accent6><a:srgbClr val="70AD47"/></a:accent6>
      <a:hlink><a:srgbClr val="0563C1"/></a:hlink>
      <a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Corpus"><a:majorFont><a:latin typeface="Calibri Light"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="Corpus"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`;
      const body = [
        pStyled("Heading One Styled Text", "Heading1"),
        p("Body paragraph under the heading, using themed colors."),
        pStyled("Heading Two Styled Text", "Heading2"),
        p("Another body paragraph closing the styled section."),
      ].join("");
      return { documentXml: body + SECT_PR, themeXml };
    },
  },
  {
    name: "13-tracked-changes-insert",
    async build() {
      const body = `<w:p><w:r><w:t xml:space="preserve">Original text before the insertion. </w:t></w:r><w:ins w:id="1" w:author="Reviewer A" w:date="2026-06-01T00:00:00Z"><w:r><w:t xml:space="preserve">This sentence was inserted via tracked changes.</w:t></w:r></w:ins></w:p>${p("A second unaffected paragraph.")}`;
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "14-tracked-changes-delete",
    async build() {
      const body = `<w:p><w:r><w:t xml:space="preserve">Text that stays. </w:t></w:r><w:del w:id="2" w:author="Reviewer B" w:date="2026-06-02T00:00:00Z"><w:r><w:delText xml:space="preserve">This sentence was deleted via tracked changes.</w:delText></w:r></w:del><w:r><w:t xml:space="preserve"> Text that continues after.</w:t></w:r></w:p>`;
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "15-comments",
    async build() {
      const commentsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:comment w:id="1" w:author="Editor" w:date="2026-06-03T00:00:00Z" w:initials="ED"><w:p><w:r><w:t xml:space="preserve">This is a review comment attached to the paragraph.</w:t></w:r></w:p></w:comment>
</w:comments>`;
      const body = `<w:p><w:commentRangeStart w:id="1"/><w:r><w:t xml:space="preserve">This paragraph has an attached comment.</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p>${p("A second paragraph without any comment.")}`;
      return { documentXml: body + SECT_PR, commentsXml };
    },
  },
  {
    name: "16-hyperlinks",
    async build() {
      const relId = "rIdLink1";
      const body = `<w:p><w:r><w:t xml:space="preserve">Visit the </w:t></w:r><w:hyperlink r:id="${relId}"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">ViewRight homepage</w:t></w:r></w:hyperlink><w:r><w:t xml:space="preserve"> for more information.</w:t></w:r></w:p>`;
      return {
        documentXml: body + SECT_PR,
        hyperlinkRels: [{ id: relId, target: "https://viewright.cc", external: true }],
      };
    },
  },
  {
    name: "17-page-breaks",
    async build() {
      const body = [
        p("Content on page one."),
        `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`,
        p("Content on page two, after an explicit page break."),
        `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`,
        p("Content on page three, after a second page break."),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "18-unicode-rtl-arabic",
    async build() {
      const body = [
        p("مرحبا بكم في هذا المستند التجريبي."),
        p("هذه فقرة ثانية باللغة العربية لاختبار النص من اليمين إلى اليسار."),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "19-unicode-rtl-hebrew",
    async build() {
      const body = [
        p("שלום וברוכים הבאים למסמך הבדיקה הזה."),
        p("זהו פסקה שנייה בעברית לבדיקת טקסט מימין לשמאל."),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "20-unicode-emoji",
    async build() {
      const body = [
        p("Emoji stress test: 😀 😃 😄 😁 🎉 🚀 ✅ ❌ 🔥 💯"),
        p(
          "Combined emoji with skin tone modifiers: 👍🏻 👍🏽 👍🏿 and ZWJ sequences: 👨‍👩‍👧‍👦 🏳️‍🌈",
        ),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "21-unicode-combining-marks",
    async build() {
      // Combining diacritics (NFD-style) mixed with precomposed (NFC) forms of similar text.
      const nfd = "é à ô ñ ç"; // e + combining acute, etc.
      const nfc = "café àbc ôtel ñ garçon";
      const body = [
        p(`NFD combining marks: ${nfd}`),
        p(`NFC precomposed equivalents: ${nfc}`),
        p("Vietnamese multi-diacritic: Việt Nam, Thành phố Hồ Chí Minh"),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "22-long-document-stress",
    async build() {
      const paras = [];
      for (let i = 1; i <= 60; i++) {
        paras.push(
          p(
            `Stress paragraph ${i} of 60 — repeated body copy to exercise a longer document with ${i} numbered markers scattered through the text for spot-checking.`,
          ),
        );
      }
      return { documentXml: paras.join("") + SECT_PR };
    },
  },
  {
    name: "23-empty-paragraphs-whitespace",
    async build() {
      const body = [
        p("Paragraph with real content."),
        `<w:p/>`,
        `<w:p><w:r><w:t xml:space="preserve">   </w:t></w:r></w:p>`,
        p("Another paragraph with real content after blank/whitespace-only paragraphs."),
        `<w:p/>`,
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "24-special-xml-chars",
    async build() {
      const body = [
        p("Text with special XML characters: <tag> & \"quotes\" 'apostrophes' and 100% > 50%."),
        p("Ampersands & less-than < greater-than > in sequence: a & b < c > d."),
      ].join("");
      return { documentXml: body + SECT_PR };
    },
  },
  {
    name: "25-synthetic-wechat-like",
    async build() {
      // #265 defect class: WeChat-export traits plus the section/style gaps real exports carry and
      // the parser keeps verbatim: pgSz of 0 (no content width) and no w:docDefaults. The app
      // repairs the section geometry before parsing (src/documents/docx/docxSectionRepair.ts).
      const parts = [
        wechatPara(["合同编号 Contract No.：", "SYN-2026-0265"], { jc: "center" }),
        wechatPara(["甲方 Party A：", "示例贸易有限公司"]),
        wechatTable([900, 3000, 3000], [["序号 No.", "品名", "Description"], ["1", "合成样品", "Synthetic Sample"]]),
        wechatPara(["备注 Remark：", "本文件为合成回归样本。"]),
      ].join("");
      const sect = `<w:sectPr><w:pgSz w:w="0" w:h="0"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/><w:docGrid w:type="lines" w:linePitch="312"/></w:sectPr>`;
      const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
      return { documentXml: parts + sect, stylesXml };
    },
  },
];

/**
 * Locates the real-wechat-docx-copy.docx dogfood file if present anywhere in the repo. This is
 * the exact file that proved the blank-render bug (state.md 2026-06-12: 70 extractable text
 * runs, blank editor). It is disposable QA material and is NOT guaranteed to exist — callers
 * must handle the null case (see gen-docx-corpus.mjs / check-docx-fidelity.mjs).
 *
 * @returns {string|null}
 */
export function findWechatSource() {
  const candidates = [
    join(REPO_ROOT, "dogfood-fixtures", "real-wechat-docx-copy.docx"),
    join(REPO_ROOT, "real-wechat-docx-copy.docx"),
  ];
  return candidates.find((path) => existsSync(path)) ?? null;
}

/**
 * Copies the real-wechat dogfood file (if present) to `dest`, tolerating a read-only source
 * file landing read-only on Windows (chmod both source-overwrite and destination to 0o666 so
 * repeated runs never EPERM on overwrite).
 *
 * @param {string} dest
 * @returns {string|null} the source path used, or null if the file isn't present anywhere.
 */
export function copyWechatFixture(dest) {
  const source = findWechatSource();
  if (!source) return null;
  if (existsSync(dest)) {
    try {
      chmodSync(dest, 0o666);
    } catch {
      // best-effort; copyFileSync below will surface any real failure
    }
  }
  copyFileSync(source, dest);
  chmodSync(dest, 0o666);
  return source;
}

/**
 * Builds every corpus fixture (the 24 generated FIXTURES plus the real-wechat dogfood file, if
 * present) purely in memory as `{ name, buffer }` pairs — no disk writes. This is what the gate
 * (check-docx-fidelity.mjs) uses so the corpus is always fresh and never depends on committed
 * binaries (dogfood-fixtures/ is gitignored repo-wide).
 *
 * @returns {Promise<Array<{name: string, buffer: ArrayBuffer, note?: string}>>}
 */
export async function buildFixtureFiles() {
  const results = [];
  for (const fixture of FIXTURES) {
    const spec = await fixture.build();
    const buffer = await buildDocxPackage(spec);
    results.push({ name: fixture.name, buffer });
  }

  const wechatSource = findWechatSource();
  if (wechatSource) {
    const { readFileSync } = await import("node:fs");
    const bytes = readFileSync(wechatSource);
    results.unshift({
      name: "00-real-wechat-docx-copy",
      buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      note: `copied from ${wechatSource}`,
    });
  }

  return results;
}
