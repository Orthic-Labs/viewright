import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A managed build owns the target root, so `src-tauri/target` is not where the
// output lands. `cargo metadata`'s target_directory is the sole source of
// truth for locating it — a broker-managed CARGO_TARGET_DIR can be set but
// stale, so it must never be used to locate output. Fail closed if metadata
// cannot be resolved, naming the manifest path.
export function cargoTargetRoot(appRoot) {
  const manifestPath = path.join(appRoot, "src-tauri", "Cargo.toml");
  let raw;
  try {
    raw = execFileSync(
      "cargo",
      ["metadata", "--manifest-path", "Cargo.toml", "--no-deps", "--offline", "--format-version", "1"],
      { cwd: path.join(appRoot, "src-tauri"), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (err) {
    throw new Error(`cargo metadata failed for ${manifestPath}: ${err.message}`);
  }
  const directory = JSON.parse(raw).target_directory;
  if (typeof directory !== "string" || !directory || !path.isAbsolute(directory))
    throw new Error(`cargo metadata for ${manifestPath} did not report an absolute target_directory`);
  return path.resolve(directory);
}

export function parseRustHostTriple(output) {
  const host = String(output).match(/^host:\s*(\S+)$/m)?.[1];
  if (!host) throw new Error("rustc -vV did not report host triple");
  return host;
}

export function rustHostTriple() {
  return parseRustHostTriple(execFileSync("rustc", ["-vV"], { encoding: "utf8" }));
}

export function materializeManagedArtifact(source, destination) {
  if (existsSync(source)) {
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(source, destination);
    return { source, destination, copied: true };
  }
  if (existsSync(destination)) return { source: destination, destination, copied: false };
  throw new Error(`managed build did not produce ${source}`);
}

// CLI mode: `node scripts/lib/target-root.mjs <appRoot>` prints the resolved
// root so shell scripts (which cannot `import` ESM) can consume it.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const appRoot = process.argv[2] || process.cwd();
  process.stdout.write(cargoTargetRoot(appRoot));
}
