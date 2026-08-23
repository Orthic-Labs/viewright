import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

const ROOT = process.cwd();
const CHECKER = join(ROOT, "scripts", "check-mac-file-associations.mjs");
const SOURCE_PLIST = join(ROOT, "src-tauri", "Info.plist");

function runCheckerWithPlist(plist) {
  const tempRoot = mkdtempSync(join(tmpdir(), "viewright-assoc-plist-"));
  const plistPath = join(tempRoot, "Info.plist");
  writeFileSync(plistPath, plist, "utf8");
  try {
    return spawnSync(process.execPath, [CHECKER], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, VIEWRIGHT_BUILT_APP: plistPath },
    });
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

test.each(["CFBundleDisplayName", "CFBundleName"])(
  "verify:mac-assoc rejects %s containing Native QA",
  (key) => {
    const source = readFileSync(SOURCE_PLIST, "utf8");
    const malformed = source.replace(
      new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*`),
      "$1ViewRight Native QA",
    );
    const result = runCheckerWithPlist(malformed);
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain(`${key} must be exactly ViewRight`);
  },
);

test("verify:mac-assoc rejects a supported extension missing from bundle declarations", () => {
  const source = readFileSync(SOURCE_PLIST, "utf8");
  const malformed = source.replace(/\s*<string>ps1<\/string>/, "");
  const result = runCheckerWithPlist(malformed);
  expect(result.status).not.toBe(0);
  expect(`${result.stdout}\n${result.stderr}`).toContain(
    "supported extensions missing from CFBundleDocumentTypes: ps1",
  );
});
