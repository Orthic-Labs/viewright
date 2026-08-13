#!/usr/bin/env node
import { readFileSync } from "node:fs";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [path, expectedWidthRaw, expectedHeightRaw] = process.argv.slice(2);
const expectedWidth = Number.parseInt(expectedWidthRaw ?? "", 10);
const expectedHeight = Number.parseInt(expectedHeightRaw ?? "", 10);

if (!path || !Number.isFinite(expectedWidth) || !Number.isFinite(expectedHeight)) {
  fail("Usage: qa-assert-png.mjs <path> <expectedWidth> <expectedHeight>");
}

const bytes = readFileSync(path);
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

if (bytes.length < 33) {
  fail("Headless browser screenshot is too small to be a valid PNG.");
}
if (!bytes.subarray(0, signature.length).equals(signature)) {
  fail("Headless browser screenshot is not a valid PNG.");
}
if (bytes.readUInt32BE(8) !== 13 || bytes.subarray(12, 16).toString("ascii") !== "IHDR") {
  fail("Headless browser screenshot is missing a valid PNG IHDR chunk.");
}

const actualWidth = bytes.readUInt32BE(16);
const actualHeight = bytes.readUInt32BE(20);
if (actualWidth !== expectedWidth || actualHeight !== expectedHeight) {
  fail(
    `Headless browser screenshot dimensions mismatch: expected ${expectedWidth}x${expectedHeight}, got ${actualWidth}x${actualHeight}.`,
  );
}
