#!/usr/bin/env node
// The DevTools gate (rightkit-tauri-shell ContentOnly) needs an application ACL manifest, so every
// invoke command must be declared in build.rs and granted to the main window by a capability. A
// command missing from either list is denied at run time, which no compile step catches. This keeps
// the lists equal.
//
// Two groups:
//  - release commands: the `app_handler!` macro body in lib.rs, build.rs APP_COMMANDS and
//    capabilities/default.json must list exactly the same names;
//  - debug `bench-native` commands (pdf_bench_*): the cfg(feature = "bench-native") `app_handler!`
//    call in lib.rs, build.rs BENCH_COMMANDS and the `bench-native` capability added in lib.rs setup
//    must list the same names, and none of them may appear in the release lists.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const entryPattern = /^\s*(?:[\w:]+::)?(\w+),\s*$/gm;
const entries = (text) => new Set([...text.matchAll(entryPattern)].map((m) => m[1]));

const lib = read("src-tauri/src/lib.rs");

// Release handler: the body of `rightkit_tauri_shell::handler![ ... ]` inside `macro_rules! app_handler`.
const macroStart = lib.indexOf("macro_rules! app_handler");
if (macroStart < 0) throw new Error("lib.rs: macro_rules! app_handler not found");
const handlerStart = lib.indexOf("rightkit_tauri_shell::handler![", macroStart);
if (handlerStart < 0) throw new Error("lib.rs: handler![ not found in app_handler!");
const handlerEnd = lib.slice(handlerStart).search(/\n\s*\]\s*\n/);
if (handlerEnd < 0) throw new Error("lib.rs: end of handler![ not found");
const registered = entries(lib.slice(handlerStart, handlerStart + handlerEnd));

// Bench handler: the extra commands passed under cfg(feature = "bench-native").
const benchCfg = lib.indexOf('#[cfg(feature = "bench-native")]\n    let app_handler = app_handler!(');
const benchCfgCrlf = lib.indexOf('#[cfg(feature = "bench-native")]\r\n    let app_handler = app_handler!(');
const benchStart = benchCfg >= 0 ? benchCfg : benchCfgCrlf;
if (benchStart < 0) throw new Error("lib.rs: bench-native app_handler! call not found");
const benchCallStart = lib.indexOf("app_handler!(", benchStart);
const benchRegistered = entries(lib.slice(benchCallStart, lib.indexOf(");", benchCallStart)));

const build = read("src-tauri/build.rs");
const namesIn = (marker) => {
  const at = build.indexOf(marker);
  if (at < 0) throw new Error(`build.rs: ${marker} not found`);
  const block = build.slice(at);
  return new Set(
    [...block.slice(0, block.indexOf("];")).matchAll(/"(\w+)"/g)]
      .map((m) => m[1])
      .filter((name) => !name.startsWith("rk_shell_")),
  );
};
const declared = namesIn("const APP_COMMANDS");
const benchDeclared = namesIn("const BENCH_COMMANDS");

const permissionNames = (list) =>
  new Set(
    list
      .filter((p) => typeof p === "string" && p.startsWith("allow-"))
      .map((p) => p.slice("allow-".length).replaceAll("-", "_")),
  );
const capability = JSON.parse(read("src-tauri/capabilities/default.json"));
const granted = permissionNames(capability.permissions);

// The bench capability is a JSON literal in lib.rs setup (capability files are all auto-loaded, so
// a gated grant cannot live in capabilities/).
const benchGrantAt = lib.indexOf('"identifier":"bench-native"');
if (benchGrantAt < 0) throw new Error("lib.rs: bench-native capability not found");
const benchLiteral = lib.slice(lib.lastIndexOf('r#"', benchGrantAt) + 3, lib.indexOf('"#', benchGrantAt));
const benchGranted = permissionNames(JSON.parse(benchLiteral).permissions);

const failures = [];
for (const name of registered) {
  if (!declared.has(name)) failures.push(`${name}: registered in lib.rs, missing from build.rs APP_COMMANDS`);
  if (!granted.has(name)) failures.push(`${name}: registered in lib.rs, not granted in capabilities/default.json`);
}
for (const name of declared) {
  if (!registered.has(name)) failures.push(`${name}: in build.rs APP_COMMANDS but not registered in lib.rs`);
}
for (const name of benchRegistered) {
  if (!benchDeclared.has(name)) failures.push(`${name}: bench command registered in lib.rs, missing from build.rs BENCH_COMMANDS`);
  if (!benchGranted.has(name)) failures.push(`${name}: bench command registered in lib.rs, not granted by the bench-native capability`);
}
for (const name of benchDeclared) {
  if (!benchRegistered.has(name)) failures.push(`${name}: in build.rs BENCH_COMMANDS but not registered by the bench-native handler`);
}
for (const name of benchGranted) {
  if (!benchRegistered.has(name)) failures.push(`${name}: granted by the bench-native capability but not registered by the bench-native handler`);
}
// A bench command must never reach a release build.
for (const name of new Set([...benchRegistered, ...benchDeclared, ...benchGranted])) {
  if (registered.has(name)) failures.push(`${name}: bench command is in the release handler (app_handler! body)`);
  if (declared.has(name)) failures.push(`${name}: bench command is in build.rs APP_COMMANDS`);
  if (granted.has(name)) failures.push(`${name}: bench command is granted in capabilities/default.json`);
}

if (failures.length) {
  console.error(`command ACL check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `command ACL check passed (${registered.size} app commands, ${benchRegistered.size} bench-native commands)`,
);
