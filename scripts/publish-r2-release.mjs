#!/usr/bin/env node
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename } from "node:path";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { tmpdir } from "node:os";

const PUBLIC_BUCKET = "rightapps-downloads";
const PRIVATE_BUCKET = "rightapps-updates";
const PUBLIC_BASE = "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev";
const RIGHTAPPS_API = process.env.RIGHTAPPS_API_URL || "https://api.spoares.com";
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || "03ae77ccd7a07bcbb2dcfde47fa7ba3a";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const ALLOWED_COMMANDS = new Set(["curl", "hdiutil", "lipo", "node", "spctl", "xcrun"]);

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const register = args.has("--register");
// Tier routing: `patch` releases use an open (license-free) manifest so free users get
// in-app updates; `update` releases use the gated manifest reserved for paid subscribers.
// Tauri's updater polls both endpoints — see `endpoints` in `tauri.conf.json` — and the
// `tier` field on each manifest entry is forwarded to the toast via `updateLicense.ts`.
let tier = process.env.VR_RELEASE_TIER || "";
for (const a of args) {
  if (a.startsWith("--tier=")) tier = a.slice("--tier=".length);
}
if (tier && tier !== "patch" && tier !== "update") {
  fail(`invalid --tier value: ${tier} (expected 'patch' or 'update')`);
}
if (!tier) tier = "update";
const version = process.env.VR_VERSION || JSON.parse(readFileSync("package.json", "utf8")).version;

if (!dryRun && (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY)) {
  fail("R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required for direct R2 uploads");
}

const files = [
  defaultArtifact(
    "public-mac-installer",
    process.env.VR_MAC_DMG,
    `src-tauri/target/release/bundle/dmg/ViewRight_${version}_universal.dmg`,
    PUBLIC_BUCKET,
    `viewright/installers/mac/${version}/ViewRight_${version}_universal.dmg`,
  ),
  defaultArtifact(
    "public-windows-installer",
    process.env.VR_WINDOWS_EXE,
    firstExisting([
      `ViewRight_${version}_x64-setup.exe`,
      `${homedir()}/Downloads/ViewRight_${version}_x64-setup.exe`,
    ]),
    PUBLIC_BUCKET,
    `viewright/installers/windows/${version}/ViewRight_${version}_x64-setup.exe`,
  ),
  artifact(
    "update-mac",
    process.env.VR_UPDATE_MAC,
    PRIVATE_BUCKET,
    `viewright/updates/mac/${version}/${basename(process.env.VR_UPDATE_MAC || "missing")}`,
    process.env.VR_UPDATE_MAC_SIG,
  ),
  artifact(
    "update-windows",
    process.env.VR_UPDATE_WINDOWS,
    PRIVATE_BUCKET,
    `viewright/updates/windows/${version}/${basename(process.env.VR_UPDATE_WINDOWS || "missing")}`,
    process.env.VR_UPDATE_WINDOWS_SIG,
  ),
].filter((x) => x?.path);

if (!files.length)
  fail("no artifacts found; set VR_MAC_DMG / VR_WINDOWS_EXE / VR_UPDATE_MAC / VR_UPDATE_WINDOWS");

for (const file of files) {
  if (!existsSync(file.path)) fail(`missing ${file.name}: ${file.path}`);
  if (file.sigPath && !existsSync(file.sigPath))
    fail(`missing ${file.name} signature: ${file.sigPath}`);
}

const uploaded = [];
for (const file of files) {
  verifyArtifact(file);
  await put(file.bucket, file.key, file.path);
  verifyUpload(file);
  uploaded.push({
    ...file,
    sha256: sha256(file.path),
    sizeBytes: statSync(file.path).size,
    url:
      file.bucket === PUBLIC_BUCKET
        ? `${PUBLIC_BASE}/${file.key}`
        : `${RIGHTAPPS_API}/v1/apps/viewright/downloads/${encodeURIComponent(file.artifactKey)}`,
  });
}

if (register) registerRelease(uploaded);

console.log(
  JSON.stringify(
    {
      version,
      uploaded: uploaded.map(({ name, key, url, sha256, sizeBytes }) => ({
        name,
        key,
        url,
        sha256,
        sizeBytes,
      })),
    },
    null,
    2,
  ),
);

function artifact(name, path, bucket, key, sigPath) {
  return path ? { name, path, bucket, key, sigPath, artifactKey: key.replaceAll("/", "__") } : null;
}

function defaultArtifact(name, explicitPath, defaultPath, bucket, key) {
  return artifact(
    name,
    explicitPath || (defaultPath && existsSync(defaultPath) ? defaultPath : null),
    bucket,
    key,
  );
}

async function put(bucket, key, file) {
  console.log(`${dryRun ? "[dry-run] " : ""}PUT r2://${bucket}/${key}`);
  if (dryRun) return;

  const body = readFileSync(file);
  const url = r2ObjectUrl(bucket, key);
  const response = await fetch(url, {
    method: "PUT",
    headers: signR2Request("PUT", url, body),
    body,
  });

  if (!response.ok) {
    fail(`R2 upload failed for ${bucket}/${key}: ${response.status} ${await response.text()}`);
  }
}

function verifyArtifact(file) {
  if (file.name !== "public-mac-installer") return;
  if (process.platform !== "darwin")
    fail("Mac R2 uploads must run on macOS so notarization can be verified");
  run("xcrun", ["stapler", "validate", file.path]);

  const mount = mkdtempSync(`${tmpdir()}/viewright-dmg-`);
  try {
    run("hdiutil", ["attach", file.path, "-readonly", "-nobrowse", "-mountpoint", mount]);
    run("spctl", ["--assess", "--type", "execute", "--verbose", `${mount}/ViewRight.app`]);
    run("lipo", [
      `${mount}/ViewRight.app/Contents/MacOS/viewright`,
      "-verify_arch",
      "x86_64",
      "arm64",
    ]);
  } finally {
    run("hdiutil", ["detach", mount]);
    rmSync(mount, { force: true, recursive: true });
  }
}

function verifyUpload(file) {
  if (dryRun || file.bucket !== PUBLIC_BUCKET) return;
  const url = `${PUBLIC_BASE}/${file.key}`;
  const dir = mkdtempSync(`${tmpdir()}/viewright-r2-`);
  const downloaded = `${dir}/${basename(file.path)}`;
  run("curl", ["--fail", "--location", "--silent", "--show-error", url, "--output", downloaded]);
  const expected = sha256(file.path);
  const actual = sha256(downloaded);
  rmSync(dir, { force: true, recursive: true });
  if (actual !== expected)
    fail(`uploaded ${file.name} SHA mismatch: expected ${expected}, got ${actual}`);
}

function registerRelease(uploaded) {
  const updates = uploaded.filter((x) => x.bucket === PRIVATE_BUCKET);
  if (!updates.length) fail("--register needs at least one VR_UPDATE_* artifact");
  const platforms = Object.fromEntries(
    updates.map((x) => [
      x.name === "update-mac" ? "darwin-aarch64" : "windows-x86_64",
      { signature: readFileSync(x.sigPath, "utf8").trim(), url: x.url },
    ]),
  );
  // The `tier` field rides along on the manifest entry. Tauri's Rust updater ignores unknown
  // manifest fields, so it doesn't break the signature/validation pipeline — only `updateLicense.ts`
  // in the webview reads `tier` to label the toast. The two manifests share the schema; the only
  // difference is which RightApps endpoint mints them (`latest.json` is gated, `patches.json` is open).
  const body = {
    appKey: "viewright",
    version,
    channel: process.env.VR_RELEASE_CHANNEL || "stable",
    platform: null,
    manifest: {
      version,
      tier,
      notes: process.env.VR_RELEASE_NOTES || `ViewRight ${version}`,
      pub_date: new Date().toISOString(),
      platforms,
    },
    artifacts: updates.map((x) => ({
      artifactKey: x.artifactKey,
      path: x.key,
      sha256: x.sha256,
      sizeBytes: x.sizeBytes,
    })),
  };
  // Patch releases land on a separate (open) manifest endpoint — `patches.json` — that
  // RightApps mints from a separate admin route. Until that's wired, --tier=patch runs upload +
  // skip registration so the artifacts are in place for that endpoint to reference later.
  if (tier === "patch") {
    console.warn(
      `[publish-r2] tier=patch: artifacts uploaded to ${PRIVATE_BUCKET}; manifest registration deferred to the RightApps patches endpoint (--tier=patch registration is not yet wired in this script).`,
    );
    return;
  }
  const token = process.env.RIGHTAPPS_ADMIN_TOKEN;
  if (!token) fail("--register requires RIGHTAPPS_ADMIN_TOKEN");
  run("node", [
    "-e",
    "fetch(process.argv[1],{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.RIGHTAPPS_ADMIN_TOKEN}`,'x-store-slug':'rightapps'},body:process.argv[2]}).then(async r=>{console.log(r.status,await r.text()); if(!r.ok) process.exit(1)})",
    `${RIGHTAPPS_API}/v1/admin/apps/releases`,
    JSON.stringify(body),
  ]);
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function r2ObjectUrl(bucket, key) {
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return new URL(`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}/${encodedKey}`);
}

function signR2Request(method, url, body) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash("sha256").update(body).digest("hex");
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalHeaders = [
    `host:${url.host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
    "",
  ].join("\n");
  const canonicalRequest = [
    method,
    url.pathname,
    url.search,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${R2_SECRET_ACCESS_KEY}`, dateStamp), "auto"), "s3"),
    "aws4_request",
  );
  const signature = hmac(signingKey, stringToSign, "hex");

  return {
    Authorization: `AWS4-HMAC-SHA256 Credential=${R2_ACCESS_KEY_ID}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
}

function hmac(key, value, encoding) {
  const digest = createHmac("sha256", key).update(value, "utf8").digest();
  return encoding ? digest.toString(encoding) : digest;
}

function firstExisting(paths) {
  return paths.find((path) => existsSync(path)) || null;
}

function run(cmd, argv) {
  if (!ALLOWED_COMMANDS.has(cmd)) fail(`refusing to spawn unexpected command: ${cmd}`);
  console.log(`${dryRun ? "[dry-run] " : ""}${cmd} ${argv.join(" ")}`);
  if (dryRun) return;
  // `cmd` is checked against ALLOWED_COMMANDS and arguments are passed without a shell.
  const out = spawnSync(cmd, argv, { stdio: "inherit", env: process.env }); // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  if (out.status !== 0) process.exit(out.status ?? 1);
}

function fail(message) {
  console.error(`[publish-r2-release] ${message}`);
  process.exit(1);
}
