#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename } from "node:path";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { tmpdir } from "node:os";

const PUBLIC_BUCKET = "rightapps-downloads";
const PRIVATE_BUCKET = "rightapps-updates";
const PUBLIC_BASE = "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev";
const RIGHTAPPS_API = process.env.RIGHTAPPS_API_URL || "https://api.spoares.com";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const register = args.has("--register");
const version = process.env.VR_VERSION || JSON.parse(readFileSync("package.json", "utf8")).version;

if (!dryRun && !process.env.CLOUDFLARE_API_TOKEN) {
  fail("CLOUDFLARE_API_TOKEN is missing; wrangler needs it for remote R2 uploads");
}

const files = [
  defaultArtifact("public-mac-installer", process.env.VR_MAC_DMG, `src-tauri/target/release/bundle/dmg/ViewRight_${version}_universal.dmg`, PUBLIC_BUCKET, `viewright/installers/mac/${version}/ViewRight_${version}_universal.dmg`),
  defaultArtifact("public-windows-installer", process.env.VR_WINDOWS_EXE, firstExisting([`ViewRight_${version}_x64-setup.exe`, `${homedir()}/Downloads/ViewRight_${version}_x64-setup.exe`]), PUBLIC_BUCKET, `viewright/installers/windows/${version}/ViewRight_${version}_x64-setup.exe`),
  artifact("update-mac", process.env.VR_UPDATE_MAC, PRIVATE_BUCKET, `viewright/updates/mac/${version}/${basename(process.env.VR_UPDATE_MAC || "missing")}`, process.env.VR_UPDATE_MAC_SIG),
  artifact("update-windows", process.env.VR_UPDATE_WINDOWS, PRIVATE_BUCKET, `viewright/updates/windows/${version}/${basename(process.env.VR_UPDATE_WINDOWS || "missing")}`, process.env.VR_UPDATE_WINDOWS_SIG),
].filter((x) => x?.path);

if (!files.length) fail("no artifacts found; set VR_MAC_DMG / VR_WINDOWS_EXE / VR_UPDATE_MAC / VR_UPDATE_WINDOWS");

for (const file of files) {
  if (!existsSync(file.path)) fail(`missing ${file.name}: ${file.path}`);
  if (file.sigPath && !existsSync(file.sigPath)) fail(`missing ${file.name} signature: ${file.sigPath}`);
}

const uploaded = [];
for (const file of files) {
  verifyArtifact(file);
  put(file.bucket, file.key, file.path);
  verifyUpload(file);
  uploaded.push({
    ...file,
    sha256: sha256(file.path),
    sizeBytes: statSync(file.path).size,
    url: file.bucket === PUBLIC_BUCKET ? `${PUBLIC_BASE}/${file.key}` : `${RIGHTAPPS_API}/v1/apps/viewright/downloads/${encodeURIComponent(file.artifactKey)}`,
  });
}

if (register) registerRelease(uploaded);

console.log(JSON.stringify({ version, uploaded: uploaded.map(({ name, key, url, sha256, sizeBytes }) => ({ name, key, url, sha256, sizeBytes })) }, null, 2));

function artifact(name, path, bucket, key, sigPath) {
  return path ? { name, path, bucket, key, sigPath, artifactKey: key.replaceAll("/", "__") } : null;
}

function defaultArtifact(name, explicitPath, defaultPath, bucket, key) {
  return artifact(name, explicitPath || (defaultPath && existsSync(defaultPath) ? defaultPath : null), bucket, key);
}

function put(bucket, key, file) {
  run("wrangler", ["r2", "object", "put", `${bucket}/${key}`, "--file", file, "--remote"]);
}

function verifyArtifact(file) {
  if (file.name !== "public-mac-installer") return;
  if (process.platform !== "darwin") fail("Mac R2 uploads must run on macOS so notarization can be verified");
  run("xcrun", ["stapler", "validate", file.path]);

  const mount = mkdtempSync(`${tmpdir()}/viewright-dmg-`);
  try {
    run("hdiutil", ["attach", file.path, "-readonly", "-nobrowse", "-mountpoint", mount]);
    run("spctl", ["--assess", "--type", "execute", "--verbose", `${mount}/ViewRight.app`]);
    run("lipo", [`${mount}/ViewRight.app/Contents/MacOS/viewright`, "-verify_arch", "x86_64", "arm64"]);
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
  if (actual !== expected) fail(`uploaded ${file.name} SHA mismatch: expected ${expected}, got ${actual}`);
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
  const body = {
    appKey: "viewright",
    version,
    channel: process.env.VR_RELEASE_CHANNEL || "stable",
    platform: null,
    manifest: { version, notes: process.env.VR_RELEASE_NOTES || `ViewRight ${version}`, pub_date: new Date().toISOString(), platforms },
    artifacts: updates.map((x) => ({ artifactKey: x.artifactKey, path: x.key, sha256: x.sha256, sizeBytes: x.sizeBytes })),
  };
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

function firstExisting(paths) {
  return paths.find((path) => existsSync(path)) || null;
}

function run(cmd, argv) {
  console.log(`${dryRun ? "[dry-run] " : ""}${cmd} ${argv.join(" ")}`);
  if (dryRun) return;
  const out = spawnSync(cmd, argv, { stdio: "inherit", env: process.env });
  if (out.status !== 0) process.exit(out.status ?? 1);
}

function fail(message) {
  console.error(`[publish-r2-release] ${message}`);
  process.exit(1);
}
