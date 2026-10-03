#!/usr/bin/env node
// Rust-side guardrail for "green but weakened" verification. `cargo test`
// can pass after tests are accidentally deleted, so pin the collected test floor too.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { resolveCommand } from "@rightkit/release/development.mjs";

// Guardrail: 51 platform-independent tests run on macOS; 6 more run on Windows (#[cfg(windows)]).
const MIN_RUST_TESTS = 51;
const RUST_SRC = join(process.cwd(), "src-tauri", "src");
// The PDF editor core lives in the `viewright-pdf` workspace member, not in the app crate.
// Walk it too, or its disabled-test markers escape this guard entirely.
const RUST_CRATES = join(process.cwd(), "src-tauri", "crates");
const IGNORED_TEST_RE = /^[ \t]*#\s*\[\s*ignore\s*(?:\([^)]*\))?\s*\]/gm;
const MANUAL_IGNORED_TESTS = new Map([
  [
    "src-tauri/crates/pdf/tests/corpus_qa.rs",
    ["corpus_qa_diagnose_one", "corpus_qa_matrix"],
  ],
]);

const failures = [];

function walkRust(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRust(full, out);
    } else if (extname(entry.name).toLowerCase() === ".rs") {
      out.push(full);
    }
  }
  return out;
}

const rustTestArgs = [
  "cargo",
  "test",
  "--manifest-path",
  "src-tauri/Cargo.toml",
  "--workspace",
  "--",
  "--list",
];
const launch = resolveCommand("rightkit", rustTestArgs, { root: process.cwd(), env: process.env });
const output = execFileSync(launch.command, launch.args, {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
  windowsHide: true,
  shell: false,
});

const collectedTests = output.split(/\r?\n/).filter((line) => line.trimEnd().endsWith(": test"));

if (collectedTests.length < MIN_RUST_TESTS) {
  failures.push(
    `rust regression guard failed: collected Rust test count dropped below ${MIN_RUST_TESTS}: found ${collectedTests.length}`,
  );
}

for (const file of [...walkRust(RUST_SRC), ...walkRust(RUST_CRATES)]) {
  const text = readFileSync(file, "utf8");
  const path = relative(process.cwd(), file);
  const matches = [...text.matchAll(IGNORED_TEST_RE)];
  const allowed = MANUAL_IGNORED_TESTS.get(path) ?? [];
  const hasExactManualTests = allowed.every((name) =>
    new RegExp(`#\\s*\\[\\s*test\\s*\\]\\s*#\\s*\\[\\s*ignore\\s*\\]\\s*fn\\s+${name}\\b`).test(
      text,
    ),
  );
  if (matches.length !== allowed.length || !hasExactManualTests) {
    failures.push(
      `${path} contains ${matches.length} disabled Rust test marker(s); expected ${allowed.length} explicitly manual corpus marker(s)`,
    );
  }
}

const printPreviewSource = readFileSync(join(RUST_SRC, "commands", "print_preview.rs"), "utf8");
for (const required of [
  ".decorations(true)",
  ".skip_taskbar(true)",
  ".inner_size(",
  ".center()",
  ".set_enabled(false)",
  ".set_enabled(true)",
  "WindowEvent::Destroyed",
]) {
  if (!printPreviewSource.includes(required)) {
    failures.push(`Windows modal print preview is missing ${required}`);
  }
}
if (
  printPreviewSource.includes(".maximized(true)") ||
  printPreviewSource.includes(".decorations(false)")
) {
  failures.push(
    "Windows print preview must be a centered decorated modal instead of a maximized or pane overlay",
  );
}

if (failures.length > 0) {
  console.error(`rust regression guard failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `rust regression guard passed (${collectedTests.length} collected Rust tests, only 2 explicitly manual corpus #[ignore] markers).`,
);
