#!/usr/bin/env node
// Verifies the current installer evidence recorded in state.md against the local root artifact.
// This is intentionally not part of `pnpm verify`: CI runs verify before packaging, while this
// check is for local release handoff after `pnpm build:exe` has produced the installer.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const STATE_PATH = join(ROOT, "state.md");
const INSTALLER_SUFFIX = "-setup.exe";

function fail(message) {
  console.error(`installer evidence check failed: ${message}`);
  process.exit(1);
}

function sha256(path) {
  const hash = createHash("sha256");
  hash.update(readFileSync(path));
  return hash.digest("hex").toUpperCase();
}

function parseStateEvidence(text) {
  const match = text.match(
    /Current root installer:\s+`([^`]+)`, SHA-256\s*\r?\n\s*`([A-Fa-f0-9]{64})`, size `([\d,]+)` bytes,[\s\S]*?Authenticode `([^`]+)`\./,
  );
  if (!match) {
    fail(
      "state.md is missing the current root installer path/hash/size/Authenticode evidence block",
    );
  }
  return {
    artifactPath: match[1],
    expectedHash: match[2].toUpperCase(),
    expectedSize: Number(match[3].replaceAll(",", "")),
    expectedSignature: match[4],
  };
}

function authenticodeStatus(path) {
  if (process.platform !== "win32") return null;
  const literal = path.replaceAll("'", "''");
  const command = `(Get-AuthenticodeSignature -LiteralPath '${literal}').Status`;
  for (const shell of ["pwsh", "powershell"]) {
    try {
      return execFileSync(shell, ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
    } catch {
      // Try the next shell; Windows PowerShell can fail to autoload the security module in child
      // processes even when PowerShell 7 works in the same environment.
    }
  }
  fail("could not read Authenticode status with pwsh or powershell");
}

if (!existsSync(STATE_PATH)) fail("state.md is missing");

const rootInstallers = readdirSync(ROOT).filter((entry) => entry.endsWith(INSTALLER_SUFFIX));
if (rootInstallers.length !== 1) {
  fail(`expected exactly one root *${INSTALLER_SUFFIX} artifact, found ${rootInstallers.length}`);
}

const evidence = parseStateEvidence(readFileSync(STATE_PATH, "utf8"));
const artifactPath = isAbsolute(evidence.artifactPath)
  ? evidence.artifactPath
  : resolve(ROOT, evidence.artifactPath);
const rootArtifactPath = join(ROOT, rootInstallers[0]);

if (resolve(artifactPath) !== resolve(rootArtifactPath)) {
  fail(`state.md points to ${artifactPath}, but the only root installer is ${rootArtifactPath}`);
}
if (!existsSync(artifactPath)) fail(`installer does not exist: ${artifactPath}`);

const stat = statSync(artifactPath);
const actualHash = sha256(artifactPath);
if (actualHash !== evidence.expectedHash) {
  fail(
    `SHA-256 mismatch for ${artifactPath}: state.md=${evidence.expectedHash}, actual=${actualHash}`,
  );
}
if (stat.size !== evidence.expectedSize) {
  fail(`size mismatch for ${artifactPath}: state.md=${evidence.expectedSize}, actual=${stat.size}`);
}

const actualSignature = authenticodeStatus(artifactPath);
if (actualSignature && actualSignature !== evidence.expectedSignature) {
  fail(
    `Authenticode mismatch for ${artifactPath}: state.md=${evidence.expectedSignature}, actual=${actualSignature}`,
  );
}

const signatureText = actualSignature ? `, Authenticode ${actualSignature}` : "";
console.log(
  `installer evidence check passed (${rootInstallers[0]}, ${stat.size} bytes, SHA-256 ${actualHash}${signatureText}).`,
);
