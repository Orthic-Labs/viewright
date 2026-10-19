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
//
// macOS does not use `tauri dev`: `pnpm dev:tauri` delegates to `right-release dev --platform mac`
// (development.targets.mac.install kind "tauri-devid"), which builds, Developer-ID-signs and
// installs in place at /Applications/ViewRight.app under the production bundle id app.viewright
// (no .previous backup); this launcher then opens the installed app. Dev builds use the same
// path, identity and app data as production so macOS privacy grants survive every rebuild.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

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
    // Same identity as production: dev builds never use a separate .dev id.
    productName: "ViewRight",
    identifier: "app.viewright",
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
          title: "ViewRight",
          backgroundThrottling: "throttle",
        },
      ],
    },
  };
}

export const MAC_INSTALLED_APP = "/Applications/ViewRight.app";

/** The macOS dev flow: right-release builds, signs and installs; the installed app is then opened. */
export function createMacDevCommands(appArgs = []) {
  return {
    install: ["pnpm", "exec", "right-release", "dev", "--platform", "mac"],
    launch: [
      "open",
      "-a",
      MAC_INSTALLED_APP,
      ...(appArgs.length > 0 ? ["--args", ...appArgs] : []),
    ],
  };
}

export function createTauriArgs(tauriCli, configPath, appArgs = []) {
  const tauriArgs = [tauriCli, "dev"];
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
    macCommands: process.platform === "darwin" ? createMacDevCommands(resolvedArgs) : null,
    launches: false,
    builds: false,
  };
}

function runMacDev(appArgs) {
  const { install, launch } = createMacDevCommands(appArgs);
  for (const [cmd, ...args] of [install, launch]) {
    const result = spawnSync(cmd, args, { cwd: repoRoot, stdio: "inherit" });
    if (result.error || result.status !== 0) {
      console.error(
        `${cmd} ${args.join(" ")} failed: ${result.error?.message ?? `exit ${result.status}`}`,
      );
      process.exit(result.status ?? 1);
    }
  }
}

async function main() {
  if (process.platform === "darwin") {
    runMacDev(resolveAppArgs(process.argv.slice(2)));
    return;
  }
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
