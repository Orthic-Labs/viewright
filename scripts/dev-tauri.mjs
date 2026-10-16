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

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = join(repoRoot, ".cache", "tauri-dev");
const activeConfigPath = join(cacheDir, "tauri.dev.active.json");
const startPort = 1422;
const portRange = 100;
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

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

export function createDevConfigOverride(port, root = repoRoot) {
  const devUrl = `http://127.0.0.1:${port}`;
  const beforeDevCommand = `node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${port} --strictPort`;
  const devCsp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' viewright-stream: http://viewright-stream.localhost data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    `connect-src 'self' ipc: http://ipc.localhost viewright-stream: http://viewright-stream.localhost http://127.0.0.1:${port} ws://127.0.0.1:${port}`,
    "worker-src 'self' blob:",
    "frame-src 'self' viewright-stream: http://viewright-stream.localhost viewright-preview: http://viewright-preview.localhost blob: http://localhost:* https://localhost:* http://127.0.0.1:* https://127.0.0.1:* http://[::1]:* https://[::1]:*",
  ].join("; ");

  return {
    productName: "ViewRight Dev",
    identifier: "app.viewright.dev",
    build: {
      devUrl,
      // Tauri runs this hook from its application directory (src-tauri). Keep Vite rooted at the
      // repository so its node_modules and frontend-relative paths resolve exactly as `pnpm dev`.
      beforeDevCommand: { script: beforeDevCommand, cwd: root, wait: false },
    },
    app: {
      security: {
        devCsp,
      },
      windows: [
        {
          label: "main",
          title: "ViewRight Dev",
          backgroundThrottling: "throttle",
        },
      ],
    },
  };
}

export function createTauriArgs(
  tauriCli,
  configPath,
  appArgs = [],
  platform = process.platform,
  runnerPath = join(repoRoot, "scripts", "tauri-dev-runner.mjs"),
) {
  const tauriArgs = [tauriCli, "dev"];
  if (platform === "darwin") tauriArgs.push("--runner", runnerPath);
  tauriArgs.push("--config", configPath, "--features", "dev-native");
  if (appArgs.length > 0) {
    tauriArgs.push("--", "--", ...appArgs);
  }
  return tauriArgs;
}

export function resolveAppArgs(appArgs, root = repoRoot) {
  return appArgs.map((arg) => {
    if (arg.startsWith("-") || !existsSync(resolve(root, arg))) return arg;
    return resolve(root, arg);
  });
}

export function writeFileIfChanged(path, contents) {
  if (existsSync(path) && readFileSync(path, "utf8") === contents) return false;
  writeFileSync(path, contents, "utf8");
  return true;
}

export function printDevPlan(appArgs = []) {
  const port = Number(process.env.VIEWRIGHT_TAURI_DEV_PORT ?? startPort);
  const configPath = join(cacheDir, "tauri.dev.active.json");
  const config = createDevConfigOverride(port);
  const tauriCli = join(repoRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
  const resolvedArgs = resolveAppArgs(appArgs);
  return {
    mode: "plan",
    port,
    configPath,
    config,
    appArgs: resolvedArgs,
    tauriArgs: createTauriArgs(tauriCli, configPath, resolvedArgs),
    launches: false,
    builds: false,
  };
}

async function main() {
  const port = await findFreePort();
  const devUrl = `http://127.0.0.1:${port}`;
  const configOverride = createDevConfigOverride(port);

  mkdirSync(cacheDir, { recursive: true });
  const configPath = join(cacheDir, `tauri.dev.${port}.json`);
  const serializedConfig = JSON.stringify(configOverride, null, 2);
  writeFileIfChanged(configPath, serializedConfig);
  // RightKit brokers Cargo outside this process tree, so Cargo cannot inherit Tauri CLI's
  // TAURI_CONFIG environment variable. Keep a stable, watched copy for build.rs to merge.
  writeFileIfChanged(activeConfigPath, serializedConfig);

  console.log(`ViewRight dev URL: ${devUrl}`);
  console.log(`Tauri config override: ${configPath}`);

  const tauriCli = join(repoRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
  if (!existsSync(tauriCli)) {
    console.error(`Tauri CLI not found at ${tauriCli}. Run \`pnpm install\` first.`);
    process.exit(1);
  }

  const appArgs = resolveAppArgs(process.argv.slice(2));
  const tauriArgs = createTauriArgs(tauriCli, configPath, appArgs);

  const child = spawn(process.execPath, tauriArgs, {
    // Cargo must discover src-tauri/Cargo.toml without a root-level locate-project failure. The
    // Vite hook above has its own repository cwd, so frontend paths stay rooted correctly.
    cwd: join(repoRoot, "src-tauri"),
    stdio: "inherit",
    env: { ...process.env, VIEWRIGHT_TAURI_DEV_PORT: String(port) },
  });
  child.on("exit", (code) => process.exit(code ?? 0));
  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
}

if (isMain) {
  const cliArgs = process.argv.slice(2);
  if (cliArgs.includes("--print-plan")) {
    console.log(JSON.stringify(printDevPlan(cliArgs.filter((arg) => arg !== "--print-plan"))));
  } else {
    await main();
  }
}
