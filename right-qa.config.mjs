import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.dirname(fileURLToPath(import.meta.url));

const targetBase = process.env.CARGO_TARGET_DIR || path.join(appRoot, "src-tauri", "target");

export default {
  app: "viewright",
  appRoot,
  windowLabel: "main",
  specs: ["qa/native/**/*.e2e.mjs"],
  binaries: {
    win32: path.join(targetBase, "release", "viewright.exe"),
    darwin: path.join(targetBase, "release", "viewright"),
  },
};
