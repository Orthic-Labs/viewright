#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { readShippedSource, sharedTheme } from "./lib/shared-source.mjs";

const ROOT = process.cwd();
const DARK_ACCENT = "#3FA3DE";
const LIGHT_ACCENT = "#0C6AA5";
// The interface: a green accent, with the blue half of the wordmark.
const INTERFACE_ACCENT = "#246F60";
const WORDMARK_ACCENT = "#0066F1";
const RETIRED_ACCENTS = ["#3B82F6", "#0066F1", "#2C84BE", "#2880B8"];
const failures = [];

const activeTextFiles = [
  "src/settings/themes.ts",
  "src/documents/searchUtils.ts",
  "src/documents/mdx/mdxRuntimeScript.txt",
  "src/documents/html/htmlBridgeScript.ts",
  "src/documents/markdown/MermaidBlock.tsx",
];

function textAt(relativePath) {
  return readShippedSource(relativePath);
}

function assertIncludes(relativePath, expected) {
  const source = textAt(relativePath);
  if (!source.toLowerCase().includes(expected.toLowerCase())) {
    failures.push(`${relativePath} must contain ${expected}`);
  }
}

for (const relativePath of activeTextFiles) {
  const source = textAt(relativePath).toLowerCase();
  for (const retired of RETIRED_ACCENTS) {
    if (source.includes(retired.toLowerCase())) {
      failures.push(`${relativePath} still contains retired ViewRight accent ${retired}`);
    }
  }
}

assertIncludes("src/settings/themes.ts", `dark: "${DARK_ACCENT}"`);
assertIncludes("src/settings/themes.ts", `light: "${LIGHT_ACCENT}"`);
for (const retired of RETIRED_ACCENTS.filter((accent) => accent !== WORDMARK_ACCENT))
  if (sharedTheme().toLowerCase().includes(retired.toLowerCase()))
    failures.push(`the shared theme still contains retired ViewRight accent ${retired}`);
for (const rule of [`--copper: ${INTERFACE_ACCENT}`, `--wordmark-accent: ${WORDMARK_ACCENT}`])
  if (!sharedTheme().toLowerCase().includes(rule.toLowerCase()))
    failures.push(`the shared theme must contain ${rule}`);

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePng(data, label) {
  const signature = Buffer.from("89504e470d0a1a0a", "hex");
  if (!data.subarray(0, 8).equals(signature)) throw new Error(`${label} is not a PNG`);

  let width;
  let height;
  let bitDepth;
  let colorType;
  const idat = [];
  for (let offset = 8; offset + 12 <= data.length; ) {
    const length = data.readUInt32BE(offset);
    const type = data.subarray(offset + 4, offset + 8).toString("ascii");
    const payload = data.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = payload.readUInt32BE(0);
      height = payload.readUInt32BE(4);
      bitDepth = payload[8];
      colorType = payload[9];
    } else if (type === "IDAT") {
      idat.push(payload);
    } else if (type === "IEND") {
      break;
    }
    offset += length + 12;
  }

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!width || !height || bitDepth !== 8 || !channels) {
    throw new Error(`${label} must be an 8-bit RGB/RGBA PNG`);
  }

  const bytesPerRow = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(bytesPerRow * height);
  let inputOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[inputOffset];
    inputOffset += 1;
    const rowOffset = y * bytesPerRow;
    for (let x = 0; x < bytesPerRow; x += 1) {
      const value = raw[inputOffset + x];
      const left = x >= channels ? pixels[rowOffset + x - channels] : 0;
      const up = y > 0 ? pixels[rowOffset + x - bytesPerRow] : 0;
      const upperLeft = y > 0 && x >= channels ? pixels[rowOffset + x - bytesPerRow - channels] : 0;
      const reconstructed =
        filter === 0
          ? value
          : filter === 1
            ? value + left
            : filter === 2
              ? value + up
              : filter === 3
                ? value + Math.floor((left + up) / 2)
                : filter === 4
                  ? value + paeth(left, up, upperLeft)
                  : Number.NaN;
      if (!Number.isFinite(reconstructed))
        throw new Error(`${label} uses unsupported PNG filter ${filter}`);
      pixels[rowOffset + x] = reconstructed & 0xff;
    }
    inputOffset += bytesPerRow;
  }
  return { channels, pixels };
}

function pngFromIco(data, label) {
  const count = data.readUInt16LE(4);
  let selected;
  for (let index = 0; index < count; index += 1) {
    const entry = 6 + index * 16;
    const width = data[entry] || 256;
    const length = data.readUInt32LE(entry + 8);
    const offset = data.readUInt32LE(entry + 12);
    if (!selected || width > selected.width) selected = { width, length, offset };
  }
  if (!selected) throw new Error(`${label} contains no icon frames`);
  return data.subarray(selected.offset, selected.offset + selected.length);
}

function firstPngFromIcns(data, label) {
  const signature = Buffer.from("89504e470d0a1a0a", "hex");
  const start = data.indexOf(signature);
  if (start < 0) throw new Error(`${label} contains no PNG frame`);
  const iend = Buffer.from("49454e44ae426082", "hex");
  const end = data.indexOf(iend, start);
  if (end < 0) throw new Error(`${label} has an incomplete PNG frame`);
  return data.subarray(start, end + iend.length);
}

function rgb(hex) {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function hasRgb(decoded, expected) {
  const [r, g, b] = expected;
  for (let offset = 0; offset < decoded.pixels.length; offset += decoded.channels) {
    if (
      decoded.pixels[offset] === r &&
      decoded.pixels[offset + 1] === g &&
      decoded.pixels[offset + 2] === b
    )
      return true;
  }
  return false;
}

function assertPngColor(relativePath, expectedHex, forbiddenHexes = []) {
  const fullPath = join(ROOT, relativePath);
  if (!existsSync(fullPath)) {
    failures.push(`missing brand asset: ${relativePath}`);
    return;
  }
  try {
    const decoded = decodePng(readFileSync(fullPath), relativePath);
    if (!hasRgb(decoded, rgb(expectedHex)))
      failures.push(`${relativePath} does not contain ${expectedHex}`);
    for (const forbidden of forbiddenHexes) {
      if (hasRgb(decoded, rgb(forbidden)))
        failures.push(`${relativePath} still contains retired ${forbidden}`);
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
}

function readTiffFrames(data, label) {
  const byteOrder = data.subarray(0, 2).toString("ascii");
  const littleEndian = byteOrder === "II";
  if (!littleEndian && byteOrder !== "MM")
    throw new Error(`${label} has an invalid TIFF byte order`);
  const uint16 = (offset) => (littleEndian ? data.readUInt16LE(offset) : data.readUInt16BE(offset));
  const uint32 = (offset) => (littleEndian ? data.readUInt32LE(offset) : data.readUInt32BE(offset));
  if (uint16(2) !== 42) throw new Error(`${label} is not a TIFF`);

  const valueAt = (entryOffset, type, count) => {
    const byteWidth = type === 3 ? 2 : type === 4 ? 4 : type === 5 ? 8 : 0;
    if (!byteWidth) return undefined;
    const valueOffset = byteWidth * count <= 4 ? entryOffset + 8 : uint32(entryOffset + 8);
    if (type === 3) return uint16(valueOffset);
    if (type === 4) return uint32(valueOffset);
    const denominator = uint32(valueOffset + 4);
    return denominator === 0 ? undefined : uint32(valueOffset) / denominator;
  };

  const frames = [];
  let directoryOffset = uint32(4);
  for (let directoryIndex = 0; directoryOffset !== 0 && directoryIndex < 8; directoryIndex += 1) {
    const entryCount = uint16(directoryOffset);
    const tags = new Map();
    for (let index = 0; index < entryCount; index += 1) {
      const entryOffset = directoryOffset + 2 + index * 12;
      const tag = uint16(entryOffset);
      const type = uint16(entryOffset + 2);
      const count = uint32(entryOffset + 4);
      tags.set(tag, valueAt(entryOffset, type, count));
    }
    frames.push({
      width: tags.get(256),
      height: tags.get(257),
      dpiWidth: tags.get(282),
      dpiHeight: tags.get(283),
      resolutionUnit: tags.get(296),
    });
    directoryOffset = uint32(directoryOffset + 2 + entryCount * 12);
  }
  return frames;
}

function assertDmgBackgroundTiff(relativePath) {
  const expected = [
    { width: 660, height: 400 },
    { width: 1320, height: 800 },
  ];
  try {
    const frames = readTiffFrames(readFileSync(join(ROOT, relativePath)), relativePath);
    if (frames.length !== expected.length) {
      failures.push(`${relativePath} must contain 1x and 2x frames; found ${frames.length}`);
      return;
    }
    for (let index = 0; index < expected.length; index += 1) {
      const frame = frames[index];
      const size = expected[index];
      if (frame.width !== size.width || frame.height !== size.height) {
        failures.push(
          `${relativePath} frame ${index + 1} must be ${size.width}x${size.height}; found ${frame.width}x${frame.height}`,
        );
      }
      if (frame.dpiWidth !== 72 || frame.dpiHeight !== 72 || frame.resolutionUnit !== 2) {
        failures.push(
          `${relativePath} frame ${index + 1} must be 72 DPI in inches; found ${frame.dpiWidth}x${frame.dpiHeight}, unit ${frame.resolutionUnit}`,
        );
      }
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
}

function assertContainerColor(relativePath, expectedHex, extractor) {
  const fullPath = join(ROOT, relativePath);
  try {
    const png = extractor(readFileSync(fullPath), relativePath);
    if (!hasRgb(decodePng(png, relativePath), rgb(expectedHex))) {
      failures.push(
        `${relativePath} does not contain ${expectedHex} in its largest/first PNG frame`,
      );
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
}

assertPngColor("src-tauri/icons/_source.png", DARK_ACCENT, RETIRED_ACCENTS);
assertContainerColor("src-tauri/icons/icon.ico", DARK_ACCENT, pngFromIco);
assertContainerColor("src-tauri/icons/icon.icns", DARK_ACCENT, firstPngFromIcns);
assertPngColor("src-tauri/dmg/background.png", LIGHT_ACCENT, RETIRED_ACCENTS);
assertDmgBackgroundTiff("src-tauri/dmg/background.tiff");

for (const stem of ["markdown", "text", "pdf", "docx", "html", "image"]) {
  assertContainerColor(`src-tauri/icons/filetypes/viewright-${stem}.ico`, DARK_ACCENT, pngFromIco);
  assertContainerColor(
    `src-tauri/icons/filetypes/viewright-${stem}.icns`,
    DARK_ACCENT,
    firstPngFromIcns,
  );
}

if (failures.length > 0) {
  console.error(`ViewRight brand contract failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `ViewRight brand contract passed (${DARK_ACCENT} dark/logo, ${LIGHT_ACCENT} light, app + file-type + DMG assets aligned).`,
);
