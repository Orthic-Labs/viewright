import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

// Browser journeys change often; app bundles only need rebuilding when build inputs change.
export function qaBuildFingerprint(root) {
  const hash = createHash("sha256");
  const visit = (path) => {
    if (!existsSync(path)) return;
    const entries = readdirSync(path, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (["node_modules", ".git", ".cache"].includes(entry.name)) continue;
      const file = join(path, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (!/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) {
        hash.update(relative(root, file));
        hash.update(readFileSync(file));
      }
    }
  };
  for (const directory of ["src", "public", "vendor/docx-editor/packages"]) {
    visit(join(root, directory));
  }
  for (const file of [
    "index.html",
    "vite.config.ts",
    "package.json",
    "pnpm-lock.yaml",
    "scripts/lib/formatModuleGraphPlugin.mjs",
  ]) {
    hash.update(file);
    hash.update(readFileSync(join(root, file)));
  }
  hash.update(process.version);
  hash.update("VITE_VIEWRIGHT_BROWSER_QA=1");
  return hash.digest("hex");
}

export function qaBuildMatches(directory, fingerprint) {
  const path = join(directory, "qa-build-receipt.json");
  if (!existsSync(path) || !existsSync(join(directory, "index.html"))) return false;
  try {
    const receipt = JSON.parse(readFileSync(path, "utf8"));
    return (
      receipt.fingerprint === fingerprint &&
      receipt.indexSha256 ===
        createHash("sha256")
          .update(readFileSync(join(directory, "index.html")))
          .digest("hex")
    );
  } catch {
    return false;
  }
}

export function recordQaBuild(directory, fingerprint) {
  writeFileSync(
    join(directory, "qa-build-receipt.json"),
    `${JSON.stringify({
      fingerprint,
      indexSha256: createHash("sha256")
        .update(readFileSync(join(directory, "index.html")))
        .digest("hex"),
      builtAt: new Date().toISOString(),
    })}\n`,
  );
}
