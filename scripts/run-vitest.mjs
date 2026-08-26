import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const webStorageFlag = "--no-experimental-webstorage";
const inheritedOptions = process.env.NODE_OPTIONS?.trim() ?? "";
const nodeOptions = inheritedOptions.split(/\s+/).includes(webStorageFlag)
  ? inheritedOptions
  : [inheritedOptions, webStorageFlag].filter(Boolean).join(" ");
const vitestPath = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));

const child = spawn(process.execPath, [webStorageFlag, vitestPath, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});

child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
