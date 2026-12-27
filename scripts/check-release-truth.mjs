// ViewRight product identity and static CI guardrails. Gate & RightKit own release operations.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  releaseChannelProblems,
  releaseIdentityProblems,
  releaseVersionProblems,
} from "@rightkit/release/release-truth.mjs";
import config from "../right-release.config.mjs";

const rootUrl = new URL("../", import.meta.url);
const pathOf = (rel) => fileURLToPath(new URL(rel, rootUrl));
const text = (file) => readFileSync(new URL(file, rootUrl), "utf8");
const sha256File = (file) =>
  createHash("sha256").update(readFileSync(new URL(file, rootUrl))).digest("hex");

const pkg = JSON.parse(text("package.json"));
const tauri = JSON.parse(text("src-tauri/tauri.conf.json"));
const failures = [];
const version = pkg.version;

failures.push(
  ...releaseVersionProblems({
    product: "ViewRight",
    app: "viewright",
    version,
    releaseConfig: config,
    tauriVersion: tauri.version,
    cargoManifests: Object.fromEntries(
      ["src-tauri/Cargo.toml", "src-tauri/cli/Cargo.toml"].map((file) => [file, text(file)]),
    ),
  }),
);

const channel = (installer, name) => ({
  installer,
  installerPrefix: `viewright/installers/${name}/current/`,
  updatePrefix: `viewright/updates/${name}/current/`,
});
failures.push(
  ...releaseChannelProblems({
    product: "ViewRight",
    targets: config.targets,
    channels: {
      mac: channel(`ViewRight_${version}_aarch64.dmg`, "mac"),
      win: channel(`ViewRight_${version}_x64-setup.exe`, "windows"),
    },
  }),
);

// Written out here, so that a name dropped from the config fails this check.
const FORBIDDEN = [
  "RIGHTKIT-TEST-MODE-COMPILED",
  "RIGHTKIT-QA-CONTROL-SERVER-PRESENT",
  "RIGHTKIT_CONTROL_SERVICE",
  "RIGHTKIT QA CONTROL SERVER ACTIVE",
  "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR",
  "RIGHTKIT_VIEWRIGHT_QA_HOME",
  "RIGHTKIT_VIEWRIGHT_QA_OPEN",
  "RIGHTKIT_QA_NATIVE",
  "RIGHTKIT_QA_HIDDEN",
  "viewright.traffic_lights",
  "viewright.stage_board",
  "viewright.paste_from_board",
  "viewright.read_staged_board",
  "viewright.window_buttons",
  "viewright.window_commands",
  "viewright.drafts",
  "viewright.forget_settings",
  "viewright.reset_workspace",
  "viewright.opened_externals",
  "browserQa",
  "__viewrightQaPerf",
  "__viewrightQaMarkdown",
  "__viewrightResourceCensus",
  "__viewrightResourceMatrixStatus",
];

failures.push(
  ...releaseIdentityProblems({
    product: "ViewRight",
    tauriConfig: tauri,
    releaseConfig: config,
    productName: "ViewRight",
    identifier: "app.viewright",
    provider: "r2-rightapps",
    checkScript: "scripts/check-release-truth.mjs",
    forbidden: FORBIDDEN,
  }),
);

// 1. Every `viewright.*` dev command in viewright-dev must be forbidden in shipped binaries, and
//    the `open` command must be exposed (prevents cfe89356 / 5ef42677 regressions).
const devMain = text("src-tauri/viewright-dev/src/main.rs");
const devCmds = [...devMain.matchAll(/"(viewright\.[a-z0-9_]+)"/g)].map((m) => m[1]);
const configForbid = new Set((config.releaseSwitches?.forbid ?? []).map((entry) => entry.name));
const truthForbid = new Set(FORBIDDEN);
if (!devMain.includes('"open"')) {
  failures.push("viewright-dev/src/main.rs must expose the 'open' product command");
}
for (const cmd of new Set(devCmds)) {
  if (!configForbid.has(cmd)) {
    failures.push(`viewright-dev command ${cmd} is missing from right-release.config.mjs releaseSwitches.forbid`);
  }
  if (!truthForbid.has(cmd)) {
    failures.push(`viewright-dev command ${cmd} is missing from scripts/check-release-truth.mjs FORBIDDEN`);
  }
}

// 2. Exact RightKit pins across npm and Cargo manifests; no path/git overrides except documented
//    tauri-runtime-wry tag (prevents #102 / 8d128a14 regressions).
const exactSemver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
for (const pkgFile of ["package.json", "workers/waitlist/package.json"]) {
  const manifest = JSON.parse(text(pkgFile));
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const deps = manifest[section] ?? {};
    for (const [name, spec] of Object.entries(deps)) {
      if (name.startsWith("@rightkit/") && !exactSemver.test(String(spec))) {
        failures.push(`${pkgFile} ${section}.${name} must be an exact version pin, got ${JSON.stringify(spec)}`);
      }
    }
  }
}
for (const cargoFile of [
  "src-tauri/Cargo.toml",
  "src-tauri/cli/Cargo.toml",
  "src-tauri/viewright-dev/Cargo.toml",
  "src-tauri/env/Cargo.toml",
]) {
  const cargo = text(cargoFile);
  for (const line of cargo.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = trimmed.match(/^(rightkit-[a-z0-9-]+)\s*=\s*(.+)$/);
    if (!m) continue;
    const [, crate, rhs] = m;
    if (/\b(path|git)\s*=/.test(rhs)) {
      failures.push(`${cargoFile}: ${crate} uses a path/git override (${rhs})`);
    }
    const verMatch = rhs.match(/(?:version\s*=\s*)?"([^"]+)"/);
    if (!verMatch?.[1].startsWith("=")) {
      failures.push(`${cargoFile}: ${crate} must use an exact '=x.y.z' pin, got ${rhs}`);
    }
  }
  const patchSection = cargo.match(/\[patch\.crates-io\]([\s\S]*?)(?:\n\[|$)/);
  if (patchSection) {
    for (const line of patchSection[1].split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (!trimmed.startsWith("tauri-runtime-wry")) {
        failures.push(`${cargoFile}: unexpected [patch.crates-io] override: ${trimmed}`);
      }
    }
  }
}

// 3. Tauri npm <-> Cargo major.minor parity (prevents a8e9989e plugin mismatch breaks).
const rootCargo = text("src-tauri/Cargo.toml");
const majorMinor = (spec) => {
  const m = String(spec).match(/(\d+\.\d+)/);
  return m ? m[1] : null;
};
const cargoDepVersion = (name) => {
  const re = new RegExp(`^${name}\\s*=\\s*(?:"([^"]+)"|\\{[^}]*version\\s*=\\s*"([^"]+)")`, "m");
  const m = rootCargo.match(re);
  return m ? (m[1] ?? m[2]) : null;
};
const allNpmDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
for (const [name, npmSpec] of Object.entries(allNpmDeps)) {
  if (!name.startsWith("@tauri-apps/plugin-")) continue;
  const crateName = `tauri-plugin-${name.slice("@tauri-apps/plugin-".length)}`;
  const cargoSpec = cargoDepVersion(crateName);
  if (!cargoSpec) {
    failures.push(`${name} in package.json has no matching ${crateName} in src-tauri/Cargo.toml`);
  } else if (majorMinor(npmSpec) !== majorMinor(cargoSpec)) {
    failures.push(`Tauri plugin mismatch: ${name}@${npmSpec} vs ${crateName}@${cargoSpec}`);
  }
}
const cliNpm = allNpmDeps["@tauri-apps/cli"];
const tauriCrate = cargoDepVersion("tauri");
if (cliNpm && tauriCrate && majorMinor(cliNpm) !== majorMinor(tauriCrate)) {
  failures.push(`Tauri CLI/crate mismatch: @tauri-apps/cli@${cliNpm} vs tauri@${tauriCrate}`);
}

// 4. Tauri OWN_COMMANDS <-> generate_handler![] <-> capabilities/default.json <-> autogenerated TOMLs
//    (prevents 0e480899 / dd5c11e7 ACL & permission drift).
const buildRs = text("src-tauri/build.rs");
const libRs = text("src-tauri/src/lib.rs");
const defaultCap = JSON.parse(text("src-tauri/capabilities/default.json"));
const defaultPerms = new Set(defaultCap.permissions ?? []);
const ownBlock = buildRs.match(/const\s+OWN_COMMANDS\s*:\s*&\[&str\]\s*=\s*&\[([\s\S]*?)\];/);
if (!ownBlock) {
  failures.push("src-tauri/build.rs: could not locate OWN_COMMANDS");
} else {
  const ownCommands = [...ownBlock[1].matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]);
  const handlerBlock = libRs.match(/\.invoke_handler\([\w:]+!\[([\s\S]*?)\n\s*\]\)/);
  const handlerBody = handlerBlock ? handlerBlock[1] : "";
  for (const cmd of ownCommands) {
    if (!new RegExp(`\\b${cmd}\\b`).test(handlerBody)) {
      failures.push(`OWN_COMMANDS entry '${cmd}' is not registered in src-tauri/src/lib.rs generate_handler![]`);
    }
    const allowPerm = `allow-${cmd.replaceAll("_", "-")}`;
    if (!defaultPerms.has(allowPerm)) {
      failures.push(`OWN_COMMANDS entry '${cmd}' is missing '${allowPerm}' in src-tauri/capabilities/default.json`);
    }
    const permFile = `src-tauri/permissions/autogenerated/${cmd}.toml`;
    if (!existsSync(pathOf(permFile))) {
      failures.push(`OWN_COMMANDS entry '${cmd}' is missing autogenerated permission file ${permFile}`);
    }
  }
}

// 4b & 9. Every allow-* permission in capabilities/*.json must have a backing autogenerated TOML
//         (prevents dd5c11e7 stale permission drift), and no capability may name `html-content` or
//         wildcard `*` webviews (prevents d7bfd787 / #109 content-webview isolation breach).
const autoPermFiles = new Set(
  readdirSync(pathOf("src-tauri/permissions/autogenerated"))
    .filter((n) => n.endsWith(".toml"))
    .map((n) => n.slice(0, -".toml".length)),
);
for (const capFile of readdirSync(pathOf("src-tauri/capabilities")).filter((n) => n.endsWith(".json")).sort()) {
  const cap = JSON.parse(text(`src-tauri/capabilities/${capFile}`));
  for (const wv of cap.webviews ?? []) {
    if (wv === "*" || wv === "html-content") {
      failures.push(`src-tauri/capabilities/${capFile}: forbidden webview grant '${wv}' breaks content isolation`);
    }
  }
  for (const perm of cap.permissions ?? []) {
    if (typeof perm === "string" && perm.startsWith("allow-")) {
      const snake = perm.slice("allow-".length).replaceAll("-", "_");
      if (!autoPermFiles.has(snake)) {
        failures.push(`src-tauri/capabilities/${capFile}: permission '${perm}' has no backing permissions/autogenerated/${snake}.toml`);
      }
    }
  }
}

// 5. Every cargo:rerun-if-changed path in src-tauri/build.rs must exist (prevents 66f07c9c).
for (const m of buildRs.matchAll(/cargo:rerun-if-changed=([^"\s]+)/g)) {
  const rel = `src-tauri/${m[1]}`;
  if (!existsSync(pathOf(rel))) {
    failures.push(`src-tauri/build.rs watches missing path: ${m[1]} (${rel})`);
  }
}

// 6. Legal manifest & third-party notices SHA-256 integrity (prevents #242 / 188f4c45 drift).
const legalManifest = JSON.parse(text("legal/legal-manifest.json"));
for (const entry of [...(legalManifest.documents ?? []), ...(legalManifest.appendices ?? [])]) {
  const rel = `legal/${entry.path}`;
  if (!existsSync(pathOf(rel))) {
    failures.push(`legal/legal-manifest.json references missing file: ${rel}`);
    continue;
  }
  const actual = sha256File(rel);
  if (actual !== entry.sha256) {
    failures.push(`legal/legal-manifest.json digest mismatch for ${rel}: manifest=${entry.sha256} actual=${actual}`);
  }
}
const noticesMd = text("legal/THIRD_PARTY_NOTICES.md");
for (const lockFile of ["pnpm-lock.yaml", "src-tauri/Cargo.lock"]) {
  const escaped = lockFile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = noticesMd.match(new RegExp(`\`${escaped}\`\\s+sha256=\`([a-f0-9]{64})\``));
  if (!m) {
    failures.push(`legal/THIRD_PARTY_NOTICES.md is missing sha256 entry for ${lockFile}`);
  } else {
    const actual = sha256File(lockFile);
    if (actual !== m[1]) {
      failures.push(`legal/THIRD_PARTY_NOTICES.md ${lockFile} digest mismatch: notice=${m[1]} actual=${actual}`);
    }
  }
}

// 7. .gitattributes LF enforcement for Windows lockfile & legal hash stability (prevents cc1eea4d).
const gitattributes = text(".gitattributes");
for (const rule of ["*.toml text eol=lf", "Cargo.lock text eol=lf", "pnpm-lock.yaml text eol=lf", "legal/** -text"]) {
  if (!gitattributes.includes(rule)) {
    failures.push(`.gitattributes is missing required line-ending rule: ${rule}`);
  }
}

// 8. Stylesheet contracts across all src/styles/*.css including index.css which Biome ignores
//    (prevents d14391c1 duplicate CSS rules and #356 / 14142e96 missing copper :focus-visible rings).
const stripCssComments = (css) =>
  css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "));
for (const file of readdirSync(pathOf("src/styles")).filter((n) => n.endsWith(".css")).sort()) {
  const clean = stripCssComments(text(`src/styles/${file}`));
  const stack = [];
  let token = "";
  let line = 1;
  let declLine = 1;
  const flushDecl = () => {
    const trimmed = token.trim();
    token = "";
    if (!trimmed || trimmed.startsWith("@") || stack.length === 0) return;
    const colon = trimmed.indexOf(":");
    if (colon <= 0) return;
    const prop = trimmed.slice(0, colon).trim().toLowerCase();
    if (!prop || prop.startsWith("-webkit-") || prop.startsWith("-moz-")) return;
    const current = stack[stack.length - 1];
    const prevLine = current.get(prop);
    if (prevLine !== undefined) {
      failures.push(`src/styles/${file}:${declLine} duplicates CSS property '${prop}' (first on line ${prevLine})`);
    } else {
      current.set(prop, declLine);
    }
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "\n") line++;
    if (ch === "{") {
      token = "";
      stack.push(new Map());
    } else if (ch === "}") {
      flushDecl();
      stack.pop();
    } else if (ch === ";") {
      flushDecl();
    } else {
      if (token.trim() === "" && ch.trim() !== "") declLine = line;
      token += ch;
    }
  }
}
const indexCss = stripCssComments(text("src/styles/index.css"));
for (const [label, pattern] of [
  ["global interactive controls", /:where\([^)]*button[^)]*select[^)]*\):focus-visible\s*\{[^}]*box-shadow:\s*[^;]*var\(--copper\)/s],
  ["image stage (.rk-iv-stage)", /\[data-vr-image-host\]\s+\.rk-iv-stage:focus-visible\s*\{[^}]*box-shadow:\s*[^;]*var\(--copper\)/s],
  ["image buttons (.rk-iv-btn)", /:is\(\[data-vr-image-host\],\s*\.vr-image-capsule\)\s+\.rk-iv-btn:focus-visible\s*\{[^}]*box-shadow:\s*[^;]*var\(--copper\)/s],
  ["crop selection (.ReactCrop__crop-selection)", /\.rk-iv-crop\s+\.ReactCrop__crop-selection:focus-visible\s*\{[^}]*box-shadow:\s*[^;]*var\(--copper\)/s],
]) {
  if (!pattern.test(indexCss)) {
    failures.push(`src/styles/index.css is missing copper :focus-visible box-shadow rule for ${label}`);
  }
}
if (!/\.rk-legal-gate\s*\{[^}]*color-scheme:\s*light\s*;/s.test(indexCss)) {
  failures.push("src/styles/index.css must set .rk-legal-gate { color-scheme: light; } to match its fixed light palette");
}

if (failures.length) throw new Error(failures.join("\n"));
console.log(`Verified ViewRight ${version} product identity, pins, ACLs, legal hashes & CI guardrails`);
