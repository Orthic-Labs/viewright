import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.dirname(fileURLToPath(import.meta.url));

export default {
  app: "viewright",
  appRoot,
  windowLabel: "main",
  specs: ["qa/native/**/*.e2e.mjs"],
  binaries: {
    win32: "src-tauri/target/release/viewright.exe",
    darwin: "src-tauri/target/release/viewright",
  },
};
