#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

function runNodeScript(scriptPath, args = []) {
  const result = spawnSync(
    process.execPath,
    ["--disable-warning=DEP0205", resolve(scriptPath), ...args],
    {
      cwd: process.cwd(),
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    },
  );
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

runNodeScript("node_modules/typescript/bin/tsc");
runNodeScript("node_modules/vite/bin/vite.js", ["build"]);
