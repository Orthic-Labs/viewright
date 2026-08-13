// Minimal-but-real OOXML package builder for the fidelity corpus (scripts/gen-docx-corpus.mjs).
//
// Builds a valid .docx zip from a small declarative spec: the caller supplies
// word/document.xml body content plus optional headers/footers/comments/hyperlink
// relationships/media, and this module wires the surrounding package plumbing
// (content types, package rels, styles, theme, numbering, core/app props) that
// every corpus fixture needs regardless of what it's testing.
//
// This intentionally mirrors vendor/docx-editor/packages/core/src/docx/rezip/createEmpty.ts's
// minimal-valid-package shape (content types + rels + styles), extended with the optional
// parts (headers/footers/numbering/comments/media/theme) the corpus fixtures need.

import JSZip from "jszip";

const CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types";
const PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const DOC_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/**
 * @param {object} spec
 * @param {string} spec.documentXml - full <w:body>…</w:body> inner content (no outer <w:document>).
 * @param {string} [spec.stylesXml] - overrides the default minimal styles.xml body.
 * @param {string} [spec.themeXml] - optional word/theme/theme1.xml content; adds the rel + content-type when present.
 * @param {string} [spec.numberingXml] - optional word/numbering.xml content; adds the rel + content-type when present.
 * @param {Record<string,string>} [spec.headers] - filename ("header1.xml") -> <w:hdr>…</w:hdr> content.
 * @param {Record<string,string>} [spec.footers] - filename ("footer1.xml") -> <w:ftr>…</w:ftr> content.
 * @param {string} [spec.commentsXml] - optional word/comments.xml content.
 * @param {Array<{id:string,target:string,external?:boolean}>} [spec.hyperlinkRels] - extra document.xml.rels hyperlink relationships.
 * @param {Array<{name:string,bytes:Uint8Array,contentType:string}>} [spec.media] - word/media/* files + their content type.
 * @param {Array<{id:string,target:string,typeSuffix:string}>} [spec.imageRels] - document.xml.rels image relationships (typeSuffix e.g. "image").
 * @returns {Promise<ArrayBuffer>}
 */
export async function buildDocxPackage(spec) {
  const {
    documentXml,
    stylesXml = DEFAULT_STYLES_XML,
    themeXml,
    numberingXml,
    headers = {},
    footers = {},
    commentsXml,
    hyperlinkRels = [],
    media = [],
    imageRels = [],
  } = spec;

  const zip = new JSZip();
  const headerNames = Object.keys(headers);
  const footerNames = Object.keys(footers);

  zip.file(
    "[Content_Types].xml",
    buildContentTypes({
      headerNames,
      footerNames,
      hasComments: !!commentsXml,
      hasNumbering: !!numberingXml,
      hasTheme: !!themeXml,
      media,
    }),
  );
  zip.file("_rels/.rels", PACKAGE_RELS);
  zip.file(
    "word/_rels/document.xml.rels",
    buildDocumentRels({
      headerNames,
      footerNames,
      hasComments: !!commentsXml,
      hasNumbering: !!numberingXml,
      hasTheme: !!themeXml,
      hyperlinkRels,
      imageRels,
    }),
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NAMESPACES}>\n<w:body>${documentXml}</w:body>\n</w:document>`,
  );
  zip.file("word/styles.xml", stylesXml);
  zip.file("docProps/core.xml", coreProps());
  zip.file("docProps/app.xml", APP_PROPS);

  if (themeXml) zip.file("word/theme/theme1.xml", themeXml);
  if (numberingXml) zip.file("word/numbering.xml", numberingXml);
  if (commentsXml) zip.file("word/comments.xml", commentsXml);
  for (const name of headerNames)
    zip.file(
      `word/${name}`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${headers[name]}`,
    );
  for (const name of footerNames)
    zip.file(
      `word/${name}`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${footers[name]}`,
    );
  for (const item of media) zip.file(`word/media/${item.name}`, item.bytes);

  return zip.generateAsync({ type: "arraybuffer" });
}

const NAMESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';

const DEFAULT_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="200" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
</w:styles>`;

const PACKAGE_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG_REL_NS}">
  <Relationship Id="rId1" Type="${DOC_REL_NS}/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="${DOC_REL_NS}/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

const APP_PROPS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>ViewRight DOCX Fidelity Corpus</Application>
  <AppVersion>1.0.0</AppVersion>
</Properties>`;

function coreProps() {
  const now = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:creator>ViewRight fidelity corpus generator</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
</cp:coreProperties>`;
}

function buildContentTypes({
  headerNames,
  footerNames,
  hasComments,
  hasNumbering,
  hasTheme,
  media,
}) {
  const overrides = [
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`,
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`,
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`,
  ];
  if (hasTheme)
    overrides.push(
      `<Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    );
  if (hasNumbering)
    overrides.push(
      `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>`,
    );
  if (hasComments)
    overrides.push(
      `<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>`,
    );
  for (const name of headerNames)
    overrides.push(
      `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>`,
    );
  for (const name of footerNames)
    overrides.push(
      `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`,
    );

  const defaultExts = new Set(["rels", "xml"]);
  for (const item of media) defaultExts.add(item.contentType.ext);
  const defaults = [...defaultExts].map((ext) => {
    if (ext === "rels")
      return `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`;
    if (ext === "xml") return `<Default Extension="xml" ContentType="application/xml"/>`;
    const mime =
      media.find((m) => m.contentType.ext === ext)?.contentType.mime ?? "application/octet-stream";
    return `<Default Extension="${ext}" ContentType="${mime}"/>`;
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${CT_NS}">
  ${defaults.join("\n  ")}
  ${overrides.join("\n  ")}
</Types>`;
}

function buildDocumentRels({
  headerNames,
  footerNames,
  hasComments,
  hasNumbering,
  hasTheme,
  hyperlinkRels,
  imageRels,
}) {
  let n = 1;
  const rels = [`<Relationship Id="rId${n++}" Type="${DOC_REL_NS}/styles" Target="styles.xml"/>`];
  if (hasTheme)
    rels.push(
      `<Relationship Id="rId${n++}" Type="${DOC_REL_NS}/theme" Target="theme/theme1.xml"/>`,
    );
  if (hasNumbering)
    rels.push(
      `<Relationship Id="rId${n++}" Type="${DOC_REL_NS}/numbering" Target="numbering.xml"/>`,
    );
  if (hasComments)
    rels.push(`<Relationship Id="rId${n++}" Type="${DOC_REL_NS}/comments" Target="comments.xml"/>`);
  for (const name of headerNames)
    rels.push(
      `<Relationship Id="${headerRelId(name)}" Type="${DOC_REL_NS}/header" Target="${name}"/>`,
    );
  for (const name of footerNames)
    rels.push(
      `<Relationship Id="${footerRelId(name)}" Type="${DOC_REL_NS}/footer" Target="${name}"/>`,
    );
  for (const rel of hyperlinkRels) {
    const mode = rel.external === false ? "" : ' TargetMode="External"';
    rels.push(
      `<Relationship Id="${rel.id}" Type="${DOC_REL_NS}/hyperlink" Target="${rel.target}"${mode}/>`,
    );
  }
  for (const rel of imageRels)
    rels.push(`<Relationship Id="${rel.id}" Type="${DOC_REL_NS}/image" Target="${rel.target}"/>`);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG_REL_NS}">
  ${rels.join("\n  ")}
</Relationships>`;
}

/** Stable, deterministic rel ids for header/footer filenames so callers can reference them from sectPr. */
export function headerRelId(name) {
  return `rIdHdr_${name.replace(/\W+/g, "_")}`;
}
export function footerRelId(name) {
  return `rIdFtr_${name.replace(/\W+/g, "_")}`;
}

/** Escapes XML special characters in run text. */
export function escapeXmlText(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
