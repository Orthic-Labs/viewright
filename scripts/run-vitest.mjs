// Run Vitest with NODE_ENV=test even when invoked from `right-release build-app` (which sets
// NODE_ENV=production, stripping React.act from react/cjs/react.production.js).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const vitestBin = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));
const res = spawnSync(process.execPath, [vitestBin, "run", "--root", "src", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NODE_ENV: "test" },
});
process.exit(res.status ?? 1);
