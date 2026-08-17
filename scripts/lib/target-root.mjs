import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A managed build owns the target root, so `src-tauri/target` is not where the
// output lands. Honour the injected directory and otherwise ask Cargo, which is
// the same resolution HeardRight's mac-dmg.mjs uses for release bundles.
export function cargoTargetRoot(appRoot) {
  if (process.env.CARGO_TARGET_DIR) return path.resolve(appRoot, process.env.CARGO_TARGET_DIR);
  const raw = execFileSync(
    "cargo",
    ["metadata", "--manifest-path", "Cargo.toml", "--no-deps", "--format-version", "1"],
    { cwd: path.join(appRoot, "src-tauri"), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const directory = JSON.parse(raw).target_directory;
  if (typeof directory !== "string" || !directory)
    throw new Error("cargo metadata did not report target_directory");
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
