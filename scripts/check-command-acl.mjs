#!/usr/bin/env node
// The DevTools gate (rightkit-tauri-shell ContentOnly) needs an application ACL manifest, so every
// invoke command must be declared in build.rs APP_COMMANDS and granted to the main window in
// capabilities/default.json. A command missing from either list is denied at run time, which no
// compile step catches. This keeps the three lists equal.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const lib = read("src-tauri/src/lib.rs");
const start = lib.indexOf("rightkit_tauri_shell::handler![");
if (start < 0) throw new Error("lib.rs: handler![ not found");
const body = lib.slice(start, lib.indexOf("])", start));
const registered = new Set(
  [...body.matchAll(/^\s*(?:[\w:]+::)?(\w+),\s*$/gm)].map((m) => m[1]),
);

const build = read("src-tauri/build.rs");
const appBlock = build.slice(build.indexOf("const APP_COMMANDS"));
const declared = new Set(
  [...appBlock.slice(0, appBlock.indexOf("];")).matchAll(/"(\w+)"/g)]
    .map((m) => m[1])
    .filter((name) => !name.startsWith("rk_shell_")),
);

const capability = JSON.parse(read("src-tauri/capabilities/default.json"));
const granted = new Set(
  capability.permissions
    .filter((p) => typeof p === "string" && p.startsWith("allow-"))
    .map((p) => p.slice("allow-".length).replaceAll("-", "_")),
);

const failures = [];
for (const name of registered) {
  if (!declared.has(name)) failures.push(`${name}: registered in lib.rs, missing from build.rs APP_COMMANDS`);
  if (!granted.has(name)) failures.push(`${name}: registered in lib.rs, not granted in capabilities/default.json`);
}
for (const name of declared) {
  if (!registered.has(name)) failures.push(`${name}: in build.rs APP_COMMANDS but not registered in lib.rs`);
}
if (failures.length) {
  console.error(`command ACL check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`command ACL check passed (${registered.size} app commands)`);
