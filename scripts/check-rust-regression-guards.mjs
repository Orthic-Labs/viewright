#!/usr/bin/env node
// Rust-side guardrail for source-only test consolidation. Native Rust tests are
// bounded by an explicit exception ledger; this check intentionally runs without Cargo.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";

const RUST_SRC = join(process.cwd(), "src-tauri", "src");
// Walk any local workspace member too, or its disabled-test markers escape this guard entirely.
// The PDF editor core is the published `rightkit-pdf` crate; its save-authority tests run upstream.
const RUST_CRATES = join(process.cwd(), "src-tauri", "crates");
const APPROVED_RUST_TESTS = new Set([
  "src-tauri/src/app_paths.rs:app_root_stays_isolated_and_migration_never_opens_a_store_on_error",
  "src-tauri/src/persistence.rs:open_never_falls_back_to_memory_and_purge_reports_incomplete",
  "src-tauri/src/native_license_adapter.rs:legacy_device_id_codec_preserves_identity",
  "src-tauri/src/path_broker/tests.rs:known_token_does_not_grant_until_exchanged",
  "src-tauri/src/path_broker/tests.rs:stored_known_paths_are_canonicalized_before_granting",
  "src-tauri/src/path_broker/tests.rs:stream_token_is_revoked_with_path_and_not_revived_by_reopen",
  "src-tauri/src/path_broker/tests.rs:site_root_token_resolves_until_revoked",
  "src-tauri/src/path_broker/tests.rs:site_root_grant_is_not_a_file_grant",
  "src-tauri/src/path_broker/tests.rs:two_tabs_on_one_root_get_independent_tokens",
  "src-tauri/src/binary_stream.rs:revoked_token_is_denied_even_if_path_reopens",
  "src-tauri/src/site_root.rs:rejects_symlink_pointing_outside_root",
  "src-tauri/src/site_root.rs:revoked_root_stops_serving_immediately",
  "src-tauri/src/commands/markdown_resources.rs:rollback_refuses_a_changed_file_and_consumes_authority",
  "src-tauri/src/commands/markdown_resources.rs:symlink_asset_folder_escape_is_rejected",
  "src-tauri/src/documents_tests.rs:concurrent_same_target_writes_are_serialized_and_complete",
  "src-tauri/src/commands/explorer_tests.rs:symlinked_entries_escaping_dir_are_dropped_without_grants",
  "src-tauri/src/preview_protocol.rs:preview_protocol_serves_only_live_exact_tokens_with_kind_csp",
  "src-tauri/src/site_root.rs:site_root_inference_and_choice_boundaries",
  "src-tauri/src/documents_tests.rs:format_classification_matches_shared_cases",
  "src-tauri/src/commands/dialogs.rs:linked_document_is_confined_to_site_root_and_prompts_for_null_origin",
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

function rustTestNames(text, path) {
  const lines = text.split(/\r?\n/);
  const tests = [];
  let waitingForFunction = false;
  for (const line of lines) {
    if (/^\s*#\[\s*test\s*\]\s*$/.test(line)) {
      waitingForFunction = true;
      continue;
    }
    if (!waitingForFunction) continue;
    if (/^\s*(?:#\[[^\]]+\]|\/\/|\s*$)/.test(line)) continue;
    const match = line.match(/\bfn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
    if (match) tests.push(`${path}:${match[1]}`);
    waitingForFunction = false;
  }
  return tests;
}

const collectedTests = [];

for (const file of [...walkRust(RUST_SRC), ...walkRust(RUST_CRATES)]) {
  const text = readFileSync(file, "utf8");
  const path = relative(process.cwd(), file).replaceAll("\\", "/");
  collectedTests.push(...rustTestNames(text, path));
  if (/^[ \t]*#\s*\[\s*ignore\s*(?:\([^)]*\))?\s*\]/m.test(text)) {
    failures.push(`${path} contains a disabled Rust test marker; ignored tests are not permitted`);
  }
}

const collectedSet = new Set(collectedTests);
const unexpected = collectedTests.filter((name) => !APPROVED_RUST_TESTS.has(name));
const missing = [...APPROVED_RUST_TESTS].filter((name) => !collectedSet.has(name));
if (collectedTests.length !== APPROVED_RUST_TESTS.size || unexpected.length > 0 || missing.length > 0) {
  if (collectedTests.length !== APPROVED_RUST_TESTS.size) {
    failures.push(
      `rust regression guard failed: expected exactly ${APPROVED_RUST_TESTS.size} approved Rust tests; found ${collectedTests.length}`,
    );
  }
  for (const name of unexpected) failures.push(`unexpected Rust test: ${name}`);
  for (const name of missing) failures.push(`missing approved Rust test: ${name}`);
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
  `rust regression guard passed (${collectedTests.length} approved Rust tests; source-only static inventory).`,
);
