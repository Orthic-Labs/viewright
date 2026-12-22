#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readShippedSource } from "./lib/shared-source.mjs";

const ROOT = process.cwd();
const tauriConfig = JSON.parse(readFileSync(join(ROOT, "src-tauri/tauri.conf.json"), "utf8"));
const plist = readFileSync(join(ROOT, "src-tauri/Info.plist"), "utf8");
const hooks = readFileSync(join(ROOT, "src-tauri/windows/hooks.nsi"), "utf8");
const sidebarIcons = readShippedSource("src/documents/FileTypeIcon.tsx");
const iconGenerator = readFileSync(join(ROOT, "src-tauri/icons/make_filetype_icons.py"), "utf8");
const resources = tauriConfig.bundle.resources ?? {};
const associations = tauriConfig.bundle.fileAssociations ?? [];
const failures = [];

const iconByAssociation = new Map([
  ["ViewRight Markdown Document", "markdown"],
  ["ViewRight MDX Document", "markdown"],
  ["ViewRight Text and Code Document", "text"],
  ["ViewRight PDF Document", "pdf"],
  ["ViewRight Word Document", "docx"],
  ["ViewRight HTML Document", "html"],
  ["ViewRight Image Document", "image"],
]);

const sidebarColorByGeneratorKey = new Map([
  ["markdown", ["md", "#2F7D45"]],
  ["text", ["txt", "#68707A"]],
  ["pdf", ["pdf", "#B83A2F"]],
  ["docx", ["docx", "#1F5FAE"]],
  ["html", ["html", "#B45424"]],
  ["image", ["image", "#8A3B8E"]],
]);

function valuesFromArray(block, key) {
  const match = block.match(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`));
  return match ? [...match[1].matchAll(/<string>([^<]+)<\/string>/g)].map((entry) => entry[1]) : [];
}

function stringValue(block, key) {
  return block.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`))?.[1] ?? null;
}

function sameValues(left, right) {
  return [...left].sort().join("\0") === [...right].sort().join("\0");
}

function verifyIco(path) {
  const data = readFileSync(path);
  if (data.length < 6 || data.readUInt16LE(0) !== 0 || data.readUInt16LE(2) !== 1) return false;
  const count = data.readUInt16LE(4);
  const sizes = [];
  for (let index = 0; index < count; index += 1) {
    const width = data[6 + index * 16] || 256;
    const height = data[7 + index * 16] || 256;
    if (width === height) sizes.push(width);
  }
  return [16, 20, 24, 32, 40, 48, 64, 128, 256].every((size) => sizes.includes(size));
}

function verifyIcns(path) {
  const data = readFileSync(path);
  return (
    data.length >= 8 &&
    data.subarray(0, 4).toString("ascii") === "icns" &&
    data.readUInt32BE(4) === data.length
  );
}

const plistBlocks = [
  ...plist.matchAll(/<dict>\s*<key>CFBundleTypeExtensions<\/key>[\s\S]*?<\/dict>/g),
].map((match) => match[0]);
const plistUtiBlocks = [
  ...plist.matchAll(/<dict>\s*<key>LSItemContentTypes<\/key>[\s\S]*?<\/dict>/g),
].map((match) => match[0]);

if (associations.length !== iconByAssociation.size) {
  failures.push(
    `expected ${iconByAssociation.size} file-association groups, found ${associations.length}`,
  );
}

for (const [generatorKey, [sidebarKey, color]] of sidebarColorByGeneratorKey) {
  const escapedColor = color.replace("#", "\\#");
  const sidebarPattern = new RegExp(
    `${sidebarKey}:\\s*\\{[^}]*color:\\s*["']${escapedColor}["']`,
    "i",
  );
  const generatorPattern = new RegExp(
    `DocumentIcon\\(["']${generatorKey}["'][^\\n]*["']${escapedColor}["']`,
    "i",
  );
  if (!sidebarPattern.test(sidebarIcons))
    failures.push(`sidebar color drifted for ${sidebarKey}: expected ${color}`);
  if (!generatorPattern.test(iconGenerator))
    failures.push(`OS icon color drifted for ${generatorKey}: expected ${color}`);
}

for (const association of associations) {
  const stem = iconByAssociation.get(association.name);
  if (!stem) {
    failures.push(`no document icon mapping for association: ${association.name}`);
    continue;
  }

  const plistBlock = plistBlocks.find(
    (block) => stringValue(block, "CFBundleTypeName") === association.name,
  );
  const plistUtiBlock = plistUtiBlocks.find(
    (block) => stringValue(block, "CFBundleTypeName") === association.name,
  );
  if (!plistBlock) {
    failures.push(`Info.plist is missing document type: ${association.name}`);
  } else {
    const plistExtensions = valuesFromArray(plistBlock, "CFBundleTypeExtensions");
    if (!sameValues(plistExtensions, association.ext)) {
      failures.push(`Info.plist extensions drifted for ${association.name}`);
    }
    if (stringValue(plistBlock, "CFBundleTypeRole") !== association.role) {
      failures.push(`Info.plist role drifted for ${association.name}`);
    }
    if (stringValue(plistBlock, "CFBundleTypeIconFile") !== `viewright-${stem}.icns`) {
      failures.push(`Info.plist icon drifted for ${association.name}`);
    }
  }
  if (!Array.isArray(association.contentTypes) || association.contentTypes.length === 0) {
    failures.push(`Tauri config is missing macOS content types for ${association.name}`);
  } else if (!plistUtiBlock) {
    failures.push(`Info.plist is missing UTI document type: ${association.name}`);
  } else {
    if (
      !sameValues(valuesFromArray(plistUtiBlock, "LSItemContentTypes"), association.contentTypes)
    ) {
      failures.push(`Info.plist content types drifted for ${association.name}`);
    }
    if (stringValue(plistUtiBlock, "CFBundleTypeRole") !== association.role) {
      failures.push(`Info.plist UTI role drifted for ${association.name}`);
    }
    if (stringValue(plistUtiBlock, "CFBundleTypeIconFile") !== `viewright-${stem}.icns`) {
      failures.push(`Info.plist UTI icon drifted for ${association.name}`);
    }
  }

  for (const extension of ["ico", "icns"]) {
    const fileName = `viewright-${stem}.${extension}`;
    const source = `icons/filetypes/${fileName}`;
    if (resources[source] !== fileName) {
      failures.push(`bundle resource mapping missing or wrong: ${source} -> ${fileName}`);
    }
    const fullPath = join(ROOT, "src-tauri/icons/filetypes", fileName);
    if (!existsSync(fullPath)) {
      failures.push(`missing generated document icon: ${fileName}`);
    } else if (extension === "ico" && !verifyIco(fullPath)) {
      failures.push(`invalid or incomplete multi-resolution ICO: ${fileName}`);
    } else if (extension === "icns" && !verifyIcns(fullPath)) {
      failures.push(`invalid ICNS container: ${fileName}`);
    }
  }

  const hookLine = `WriteRegStr SHELL_CONTEXT "Software\\Classes\\${association.name}\\DefaultIcon" "" "$INSTDIR\\viewright-${stem}.ico,0"`;
  if (!hooks.includes(hookLine)) {
    failures.push(`Windows DefaultIcon registration missing for ${association.name}`);
  }
}

if (plistBlocks.length !== associations.length) {
  failures.push(
    `expected ${associations.length} Info.plist document types, found ${plistBlocks.length}`,
  );
}
if (plistUtiBlocks.length !== associations.length) {
  failures.push(
    `expected ${associations.length} Info.plist UTI document types, found ${plistUtiBlocks.length}`,
  );
}

if (
  !/<key>NSUpdateSecurityPolicy<\/key>\s*<dict>[\s\S]*?<key>AllowProcesses<\/key>\s*<dict>[\s\S]*?<key>6KLGD3LLKF<\/key>\s*<array>\s*<string>app\.viewright<\/string>\s*<\/array>/.test(
    plist,
  )
) {
  failures.push(
    "Info.plist must authorize only ViewRight's signed process to replace its app bundle",
  );
}

if (!stringValue(plist, "NSSystemAdministrationUsageDescription")) {
  failures.push("Info.plist is missing the customer-facing updater administration purpose string");
}

if (!existsSync(join(ROOT, "src-tauri/icons/filetypes/preview.png"))) {
  failures.push("missing document icon preview.png");
}

if (failures.length > 0) {
  console.error(`file-type icon check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `file-type icon check passed (${associations.length} association groups, macOS UTIs, adaptive ICO + ICNS assets, and Windows/macOS registration aligned).`,
);
