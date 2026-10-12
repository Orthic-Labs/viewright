#!/usr/bin/env node
// Fails if a built binary still contains the test-control surface: the rightkit-control server marker,
// the QA data-directory keys, or the QA-only control commands. Those exist only in DEV builds (Cargo
// feature `dev-control`); this check proves their absence from the release artifact itself rather than
// from the source. Usage:
//   check-release-test-switches.mjs <binary-or-.app>...           release scan: any hit fails
//   check-release-test-switches.mjs --expect-present <binary>...  dev self-check: every name must be seen
// Exit codes: 0 clean, 1 forbidden name found (or, with --expect-present, one is missing) or a path
// that cannot be scanned (never a pass), 2 usage.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// `macosOnly`: the command is registered under cfg(target_os = "macos"), so a Windows dev binary lacks it.
// `optional`: forbidden in release, but a dev build is not required to carry it (qa-native-only reads).
const FORBIDDEN = [
  // rk-snapshot/crates/rightkit-control/src/embedded/mod.rs:205 QA_CONTROL_MARKER
  { name: "RIGHTKIT-QA-CONTROL-SERVER-PRESENT" },
  // mod.rs:232 ENV_SERVICE
  { name: "RIGHTKIT_CONTROL_SERVICE" },
  // mod.rs:~382 startup line printed by the server
  { name: "RIGHTKIT QA CONTROL SERVER ACTIVE" },
  // src-tauri/src/app_paths.rs:26,78,92 and src-tauri/src/commands/dialogs.rs:25
  { name: "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR" },
  { name: "RIGHTKIT_VIEWRIGHT_QA_HOME" },
  { name: "RIGHTKIT_VIEWRIGHT_QA_OPEN" },
  // src-tauri/src/lib.rs:49,56
  { name: "RIGHTKIT_QA_NATIVE", optional: true },
  { name: "RIGHTKIT_QA_HIDDEN", optional: true },
  // src-tauri/src/lib.rs:264,271,274 (macOS-only control commands)
  { name: "viewright.traffic_lights", macosOnly: true },
  { name: "viewright.stage_board", macosOnly: true },
  { name: "viewright.paste_from_board", macosOnly: true },
];

const args = process.argv.slice(2);
const expectPresent = args[0] === "--expect-present";
const inputs = expectPresent ? args.slice(1) : args;
if (inputs.length === 0 || inputs.some((a) => a.startsWith("--"))) {
  console.error("usage: check-release-test-switches.mjs [--expect-present] <binary-or-.app>...");
  process.exit(2);
}

/** Expand a macOS .app bundle to its Contents/MacOS executables; other paths pass through. */
function resolveTargets(input) {
  if (!existsSync(input)) throw new Error(`no such file: ${input}`);
  const stat = statSync(input);
  if (stat.isFile()) return [input];
  const macosDir = join(input, "Contents", "MacOS");
  if (!stat.isDirectory() || !existsSync(macosDir)) {
    throw new Error(`${input} is neither a file nor a .app bundle with Contents/MacOS`);
  }
  const files = readdirSync(macosDir)
    .map((f) => join(macosDir, f))
    .filter((f) => statSync(f).isFile());
  if (files.length === 0) throw new Error(`${macosDir} holds no executable`);
  return files;
}

function isMachO(bytes) {
  if (bytes.length < 4) return false;
  const magic = bytes.readUInt32BE(0);
  return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca].includes(magic);
}

function seenIn(bytes, name) {
  return bytes.includes(Buffer.from(name, "utf8")) || bytes.includes(Buffer.from(name, "utf16le"));
}

let failed = false;
for (const input of inputs) {
  let targets;
  try {
    targets = resolveTargets(input);
  } catch (error) {
    console.log(`FAIL ${input}: ${error.message}`);
    failed = true;
    continue;
  }
  for (const binary of targets) {
    const bytes = readFileSync(binary);
    const macho = isMachO(bytes);
    const found = FORBIDDEN.filter((entry) => seenIn(bytes, entry.name)).map((e) => e.name);
    if (expectPresent) {
      // Self-check on a dev build: the scan must be able to see every name that build is required to hold.
      const required = FORBIDDEN.filter((e) => !e.optional && (!e.macosOnly || macho));
      const missing = required.filter((e) => !found.includes(e.name)).map((e) => e.name);
      const ok = missing.length === 0;
      console.log(
        `${ok ? "ok" : "FAIL"} ${binary}: ${required.length - missing.length}/${required.length} required names present` +
          (ok ? "" : `; missing ${missing.join(", ")}`),
      );
      if (!ok) failed = true;
    } else {
      const ok = found.length === 0;
      console.log(
        `${ok ? "ok" : "FAIL"} ${binary}: ${ok ? "no test-control names" : `contains ${found.join(", ")}`}`,
      );
      if (!ok) failed = true;
    }
  }
}
process.exit(failed ? 1 : 0);
