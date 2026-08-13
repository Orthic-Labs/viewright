// Copy the freshly-built NSIS installer to the project root for easy access.
// Tauri has no after-build hook, so this runs as the second half of `pnpm build:exe`
// (see package.json). Run standalone any time to re-copy the latest installer:
//   node scripts/copy-installer.mjs
import { readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const nsisDir = join(root, "src-tauri", "target", "release", "bundle", "nsis");
const SUFFIX = "-setup.exe";

let entries;
try {
  entries = readdirSync(nsisDir).filter((f) => f.endsWith(SUFFIX));
} catch {
  console.error(
    `[copy-installer] no NSIS bundle dir at ${nsisDir} — run a release build first (pnpm build:exe).`,
  );
  process.exit(1);
}
if (entries.length === 0) {
  console.error(`[copy-installer] no *${SUFFIX} found in ${nsisDir} — did the bundle step run?`);
  process.exit(1);
}

// Newest installer by mtime (handles multiple versions sitting in the bundle dir).
const latest = entries
  .map((f) => ({ f, mtime: statSync(join(nsisDir, f)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime)[0].f;

// Clear any stale installer(s) already at root so it always holds exactly the current one.
for (const f of readdirSync(root).filter((f) => f.endsWith(SUFFIX))) {
  rmSync(join(root, f));
}

copyFileSync(join(nsisDir, latest), join(root, latest));
console.log(`[copy-installer] ${latest} -> ${join(root, latest)}`);
