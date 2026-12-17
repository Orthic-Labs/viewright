#!/usr/bin/env node
// Contract 15 — macOS Markdown file-association inspection regression.
//
// Verifies, from SOURCE (always) and from the BUILT app bundle (when present):
//   1. .md/.markdown associations support BOTH net.daringfireball.markdown and
//      io.typora.markdown (support declaration, never an export).
//   2. The Markdown document-type record never uses LSHandlerRank=Owner.
//   3. io.typora.markdown never appears inside UTExportedTypeDeclarations.
//   4. .mdx is NOT part of the Markdown association; it has its own record
//      resolving to the ViewRight-owned exported type app.viewright.mdx.
//   5. The exported MDX type conformsTo public.utf8-plain-text and binds the
//      mdx filename extension.
//
// The built-plist check runs when a bundle exists under src-tauri/target or at
// $VIEWRIGHT_BUILT_APP (a path to a .app or its Contents/Info.plist). Setting
// the env var to a missing path FAILS — a release claim must not skip it.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const failures = [];
const supportedExtensions = readFileSync(join(ROOT, "shared/document_formats.tsv"), "utf8")
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t", 1)[0]);

function read(path) {
  return readFileSync(path, "utf8");
}

function associationByName(tauriConfig, name) {
  return (tauriConfig.bundle.fileAssociations ?? []).find((a) => a.name === name) ?? null;
}

function arrayValues(block, key) {
  const match = block?.match(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`));
  return match ? [...match[1].matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1]) : [];
}

function plistStringValue(plist, key) {
  return plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1] ?? null;
}

function topLevelDictsInArray(plist, key) {
  const keyOffset = plist.indexOf(`<key>${key}</key>`);
  if (keyOffset === -1) return [];
  const arrayOffset = plist.indexOf("<array>", keyOffset);
  if (arrayOffset === -1) return [];

  const records = [];
  const tokenPattern = /<\/?(?:array|dict)>/g;
  let arrayDepth = 0;
  let dictDepth = 0;
  let recordStart = -1;
  for (const match of plist.slice(arrayOffset).matchAll(tokenPattern)) {
    const token = match[0];
    const offset = arrayOffset + match.index;
    if (token === "<array>") arrayDepth += 1;
    else if (token === "</array>") {
      arrayDepth -= 1;
      if (arrayDepth === 0) break;
    } else if (token === "<dict>") {
      if (arrayDepth === 1 && dictDepth === 0) recordStart = offset;
      dictDepth += 1;
    } else if (token === "</dict>") {
      dictDepth -= 1;
      if (arrayDepth === 1 && dictDepth === 0 && recordStart !== -1) {
        records.push(plist.slice(recordStart, offset + token.length));
        recordStart = -1;
      }
    }
  }
  return records;
}

function checkPlist(plist, label) {
  for (const key of ["CFBundleDisplayName", "CFBundleName"]) {
    const value = plistStringValue(plist, key);
    if (value !== "ViewRight") {
      failures.push(`${label}: ${key} must be exactly ViewRight (found ${value ?? "missing"})`);
    }
  }

  const documentTypes = topLevelDictsInArray(plist, "CFBundleDocumentTypes");
  if (!documentTypes.length) failures.push(`${label}: CFBundleDocumentTypes missing or empty`);
  const declaredExtensions = new Set(
    documentTypes.flatMap((record) => arrayValues(record, "CFBundleTypeExtensions")),
  );
  const missingExtensions = supportedExtensions.filter(
    (extension) => !declaredExtensions.has(extension),
  );
  const unsupportedExtensions = [...declaredExtensions].filter(
    (extension) => !supportedExtensions.includes(extension),
  );
  if (missingExtensions.length) {
    failures.push(
      `${label}: supported extensions missing from CFBundleDocumentTypes: ${missingExtensions.join(", ")}`,
    );
  }
  if (unsupportedExtensions.length) {
    failures.push(
      `${label}: undeclared runtime extensions appear in CFBundleDocumentTypes: ${unsupportedExtensions.join(", ")}`,
    );
  }

  // Markdown UTI support record keeps both identifiers with Default rank.
  const markdownUtiRecord = documentTypes.find((record) =>
    arrayValues(record, "LSItemContentTypes").includes("net.daringfireball.markdown"),
  );
  if (!markdownUtiRecord) {
    failures.push(`${label}: no LSItemContentTypes record declares net.daringfireball.markdown`);
  } else {
    if (!markdownUtiRecord.includes("io.typora.markdown")) {
      failures.push(`${label}: Markdown UTI record dropped io.typora.markdown support`);
    }
    if (markdownUtiRecord.includes("app.viewright.mdx")) {
      failures.push(`${label}: MDX UTI conflated into the Markdown record`);
    }
  }

  // Every Markdown declaration must be an Editor with Default rank. Inspect whole document-type
  // dictionaries: role/rank are siblings of extension/content-type arrays, not inside them.
  const markdownRecords = documentTypes.filter((record) => {
    const extensions = arrayValues(record, "CFBundleTypeExtensions");
    const types = arrayValues(record, "LSItemContentTypes");
    return (
      extensions.includes("md") ||
      extensions.includes("markdown") ||
      types.includes("net.daringfireball.markdown") ||
      types.includes("io.typora.markdown")
    );
  });
  for (const [index, record] of markdownRecords.entries()) {
    if (!/<key>CFBundleTypeRole<\/key>\s*<string>Editor<\/string>/.test(record)) {
      failures.push(`${label}: Markdown document-type record ${index} role is not Editor`);
    }
    if (!/<key>LSHandlerRank<\/key>\s*<string>Default<\/string>/.test(record)) {
      failures.push(`${label}: Markdown document-type record ${index} rank is not Default`);
    }
    if (/<key>LSHandlerRank<\/key>\s*<string>Owner<\/string>/.test(record)) {
      failures.push(`${label}: Markdown document-type record ${index} uses LSHandlerRank=Owner`);
    }
  }

  // Typora's UTI must never be exported/owned by ViewRight. The exported block
  // nests arrays/dicts, so slice a structural region instead of regex-balancing.
  const exportedStart = plist.indexOf("<key>UTExportedTypeDeclarations</key>");
  if (exportedStart === -1) {
    failures.push(`${label}: UTExportedTypeDeclarations missing entirely`);
  }
  const exportedEnd =
    exportedStart === -1 ? -1 : plist.indexOf("<key>CFBundleDocumentTypes</key>", exportedStart);
  const exported = plist.slice(
    exportedStart,
    exportedEnd === -1 ? Math.min(plist.length, exportedStart + 4000) : exportedEnd,
  );
  if (exported.includes("io.typora.markdown")) {
    failures.push(`${label}: io.typora.markdown must not appear in UTExportedTypeDeclarations`);
  }
  if (exported.includes("net.daringfireball.markdown")) {
    failures.push(`${label}: net.daringfireball.markdown must not be exported by ViewRight`);
  }

  // MDX: separate extension record + owned exported type.
  const mdxExtBlock = documentTypes.find((record) =>
    arrayValues(record, "CFBundleTypeExtensions").includes("mdx"),
  );
  if (!mdxExtBlock) {
    failures.push(`${label}: no CFBundleTypeExtensions record owns mdx`);
  } else if (
    mdxExtBlock.includes("<string>md</string>") ||
    mdxExtBlock.includes("<string>markdown</string>")
  ) {
    failures.push(`${label}: mdx shares a record with md/markdown extensions`);
  }
  if (!exported.includes("app.viewright.mdx")) {
    failures.push(`${label}: UTExportedTypeDeclarations missing app.viewright.mdx`);
  } else {
    if (!exported.includes("public.utf8-plain-text")) {
      failures.push(`${label}: app.viewright.mdx does not conform to public.utf8-plain-text`);
    }
    if (!/<key>public\.filename-extension<\/key>[\s\S]*?<string>mdx<\/string>/.test(exported)) {
      failures.push(`${label}: app.viewright.mdx does not bind the mdx filename extension`);
    }
  }
}

// ── Source config ───────────────────────────────────────────────────────────
const tauriConfig = JSON.parse(read(join(ROOT, "src-tauri/tauri.conf.json")));
const sourcePlist = read(join(ROOT, "src-tauri/Info.plist"));

const md = associationByName(tauriConfig, "ViewRight Markdown Document");
if (!md) failures.push("tauri.conf.json: ViewRight Markdown Document association missing");
else {
  if (md.ext.includes("mdx"))
    failures.push("tauri.conf.json: Markdown association still claims mdx");
  const types = md.contentTypes ?? [];
  if (!types.includes("net.daringfireball.markdown")) {
    failures.push("tauri.conf.json: Markdown association dropped net.daringfireball.markdown");
  }
  if (!types.includes("io.typora.markdown")) {
    failures.push("tauri.conf.json: Markdown association dropped io.typora.markdown support");
  }
}
const mdx = associationByName(tauriConfig, "ViewRight MDX Document");
if (!mdx) failures.push("tauri.conf.json: separate ViewRight MDX Document association missing");
else if ((mdx.contentTypes ?? []).join() !== "app.viewright.mdx") {
  failures.push("tauri.conf.json: MDX association must resolve only to app.viewright.mdx");
}
const configuredExtensions = new Set(
  (tauriConfig.bundle.fileAssociations ?? []).flatMap((association) => association.ext ?? []),
);
const configMissingExtensions = supportedExtensions.filter(
  (extension) => !configuredExtensions.has(extension),
);
const configUnsupportedExtensions = [...configuredExtensions].filter(
  (extension) => !supportedExtensions.includes(extension),
);
if (configMissingExtensions.length) {
  failures.push(
    `tauri.conf.json: supported extensions missing from fileAssociations: ${configMissingExtensions.join(", ")}`,
  );
}
if (configUnsupportedExtensions.length) {
  failures.push(
    `tauri.conf.json: undeclared runtime extensions appear in fileAssociations: ${configUnsupportedExtensions.join(", ")}`,
  );
}

checkPlist(sourcePlist, "source Info.plist");

// The source markdown extension record must not carry mdx.
const sourceMdExt = [
  ...sourcePlist.matchAll(/<key>CFBundleTypeExtensions<\/key>\s*<array>([\s\S]*?)<\/array>/g),
]
  .map((m) => m[0] + m[1])
  .find((b) => b.includes("<string>md</string>"));
if (sourceMdExt?.includes("<string>mdx</string>")) {
  failures.push("source Info.plist: md/mdx share one extension record");
}

// ── Built app bundle (when present) ─────────────────────────────────────────
const candidates = [];
if (process.env.VIEWRIGHT_BUILT_APP) {
  const p = process.env.VIEWRIGHT_BUILT_APP;
  candidates.push(p.endsWith("Info.plist") ? p : join(p, "Contents/Info.plist"));
} else {
  const targetBase = process.env.CARGO_TARGET_DIR || join(ROOT, "src-tauri", "target");
  candidates.push(
    join(targetBase, "release", "bundle", "macos", "ViewRight.app", "Contents", "Info.plist"),
  );
}
const builtPlistPath = candidates.find(existsSync);
if (process.env.VIEWRIGHT_BUILT_APP && !builtPlistPath) {
  failures.push(`VIEWRIGHT_BUILT_APP points at a bundle that does not exist: ${candidates[0]}`);
} else if (builtPlistPath) {
  console.log(`  built bundle: ${builtPlistPath}`);
  checkPlist(read(builtPlistPath), "built Info.plist");
} else {
  console.log(
    "  built bundle: none found — built-plist check skipped (set VIEWRIGHT_BUILT_APP to require it)",
  );
}

if (failures.length) {
  console.error(`check-mac-file-associations: FAIL (${failures.length})`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("check-mac-file-associations: PASS");
