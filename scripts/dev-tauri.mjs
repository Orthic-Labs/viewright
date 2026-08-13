#!/usr/bin/env node
// Cross-platform free-port dev launcher for the Tauri shell.
//
// Why this exists: tauri.conf.json pins devUrl to http://localhost:1422, which collides with
// anything else using that port. This is the single cross-platform launcher (it replaced an older
// Windows-only PowerShell variant): every platform gets the same collision-safe flow — pick a free
// loopback port from 1422, write a tauri config override to .cache/tauri-dev/tauri.dev.<port>.json,
// then invoke tauri dev with it.
//
// The override is necessary because the shell CSP, devUrl, beforeDevCommand, and window title
// all depend on the chosen port. Writing a per-launch config keeps tauri.conf.json committed
// and predictable while letting each dev run pick a free port.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

// Failsafe: reap orphaned builds, yield to a live foreign build, prune build cache.
import "./build-guard.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = join(repoRoot, ".cache", "tauri-dev");
const startPort = 1422;
const portRange = 100;
const appArgs = process.argv.slice(2);

function findFreePort() {
  return new Promise((resolvePort, reject) => {
    let cursor = startPort;
    const tryNext = () => {
      if (cursor >= startPort + portRange) {
        reject(
          new Error(
            `No free loopback port found from ${startPort} to ${startPort + portRange - 1}.`,
          ),
        );
        return;
      }
      const port = cursor++;
      const tester = createServer();
      tester.once("error", () => tryNext());
      tester.once("listening", () => tester.close(() => resolvePort(port)));
      tester.listen(port, "127.0.0.1");
    };
    tryNext();
  });
}

const port = await findFreePort();
const devUrl = `http://127.0.0.1:${port}`;
const beforeDevCommand = `node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${port} --strictPort`;
const devCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' viewright-stream: http://viewright-stream.localhost data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  `connect-src 'self' ipc: http://ipc.localhost viewright-stream: http://viewright-stream.localhost http://127.0.0.1:${port} ws://127.0.0.1:${port}`,
  "worker-src 'self' blob:",
  "frame-src 'self' viewright-stream: http://viewright-stream.localhost blob: http://localhost:* https://localhost:* http://127.0.0.1:* https://127.0.0.1:* http://[::1]:* https://[::1]:*",
].join("; ");

const configOverride = {
  productName: "ViewRight Dev",
  identifier: "app.viewright.dev",
  build: {
    devUrl,
    beforeDevCommand,
  },
  app: {
    security: {
      devCsp,
    },
    windows: [
      {
        label: "main",
        title: "ViewRight Dev",
      },
    ],
  },
};

mkdirSync(cacheDir, { recursive: true });
const configPath = join(cacheDir, `tauri.dev.${port}.json`);
writeFileSync(configPath, JSON.stringify(configOverride, null, 2), "utf8");

console.log(`ViewRight dev URL: ${devUrl}`);
console.log(`Tauri config override: ${configPath}`);

const tauriCli = join(repoRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
if (!existsSync(tauriCli)) {
  console.error(`Tauri CLI not found at ${tauriCli}. Run \`pnpm install\` first.`);
  process.exit(1);
}

const tauriArgs = [tauriCli, "dev", "--config", configPath];
if (appArgs.length > 0) {
  tauriArgs.push("--", "--", ...appArgs);
}

const child = spawn(process.execPath, tauriArgs, {
  stdio: "inherit",
  env: { ...process.env, VIEWRIGHT_TAURI_DEV_PORT: String(port) },
});
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
