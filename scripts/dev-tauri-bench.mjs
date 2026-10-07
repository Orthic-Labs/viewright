#!/usr/bin/env node
// Deterministic native benchmark launcher. Unlike `tauri dev`, this owns Vite, the built native
// process, and their process trees explicitly, so a benchmark cannot disappear behind a CLI child.

import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEV_PORT = 1422;
export const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;
export const INTERNAL_TEST_TEMP = process.platform === "darwin" ? "/private/tmp" : tmpdir();

export function parseCargoExecutable(output, packageName = "viewright") {
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    if (
      message.reason === "compiler-artifact" &&
      message.target?.kind?.includes("bin") &&
      message.target?.name === packageName &&
      typeof message.executable === "string"
    ) {
      return message.executable;
    }
  }
  throw new Error(`Cargo did not report executable artifact for package ${packageName}.`);
}

function sleep(milliseconds) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds));
}

export function benchmarkTauriConfig(platform = process.platform, read = readFileSync) {
  const filename = platform === "darwin" ? "tauri.macos.conf.json" : "tauri.conf.json";
  const source = JSON.parse(read(join(ROOT, "src-tauri", filename), "utf8"));
  const windows = source.app?.windows;
  if (!Array.isArray(windows) || !windows.some((window) => window.label === "main")) {
    throw new Error(`Benchmark Tauri config has no main window: ${filename}`);
  }
  return {
    app: {
      windows: windows.map((window) =>
        window.label === "main" ? { ...window, visible: true } : window,
      ),
    },
  };
}

export function printBenchmarkPlan(platform = process.platform) {
  return {
    mode: "plan",
    platform,
    url: DEV_URL,
    config: benchmarkTauriConfig(platform),
    features: ["bench-native"],
    launches: false,
    builds: false,
  };
}

export async function waitForHttpReady(
  url,
  { fetchImpl = globalThis.fetch, timeoutMs = 30_000, pollMs = 100 } = {},
) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(Math.min(2_000, timeoutMs)),
      });
      response.body?.cancel?.();
      return response.status;
    } catch (error) {
      lastError = error;
      await sleep(pollMs);
    }
  }
  throw new Error(`Timed out waiting for ${url}${lastError ? `: ${lastError.message}` : ""}`);
}

export function spawnOwned(command, args, options = {}) {
  return spawn(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    detached: process.platform !== "win32",
    windowsHide: true,
    ...options,
  });
}

export async function stopOwned(child, graceMs = 5_000) {
  if (!child || child.pid == null) return;
  if (process.platform === "win32") {
    spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  const signal = (name) => {
    try {
      process.kill(-child.pid, name);
    } catch (error) {
      // macOS can leave system-owned WebKit descendants in the app process group after the owned
      // executable exits. EPERM means nothing signalable by this launcher remains in that group.
      if (error?.code !== "ESRCH" && error?.code !== "EPERM") throw error;
    }
  };
  const alive = () => {
    try {
      process.kill(-child.pid, 0);
      return true;
    } catch (error) {
      if (error?.code === "ESRCH" || error?.code === "EPERM") return false;
      throw error;
    }
  };
  if (!alive()) return;
  signal("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (alive() && Date.now() < deadline) await sleep(100);
  if (alive()) signal("SIGKILL");
}

function buildNativeBinary(env) {
  const prebuilt = env.VIEWRIGHT_PDF_BENCH_PREBUILT;
  if (prebuilt) {
    const binary = resolve(prebuilt);
    if (!existsSync(binary)) {
      return Promise.reject(new Error(`Prebuilt ViewRight benchmark does not exist: ${binary}`));
    }
    return Promise.resolve(binary);
  }
  return new Promise((resolveBinary, reject) => {
    const buildEnv = { ...env, TAURI_CONFIG: JSON.stringify(benchmarkTauriConfig()) };
    const output = [];
    const cargoArgs = [
      "cargo",
      "build",
      "--manifest-path",
      "src-tauri/Cargo.toml",
      "--no-default-features",
      "--features",
      "bench-native",
      "--message-format=json-render-diagnostics",
    ];
    const command = process.platform === "win32" ? (process.env.ComSpec ?? "cmd.exe") : "rightkit";
    const args =
      process.platform === "win32" ? ["/d", "/s", "/c", "rightkit.cmd", ...cargoArgs] : cargoArgs;
    const build = spawnOwned(command, args, {
      env: buildEnv,
      stdio: ["ignore", "pipe", "inherit"],
    });
    build.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      output.push(text);
    });
    build.once("error", reject);
    build.once("exit", (code, signal) => {
      if (code !== 0) {
        reject(
          new Error(
            `rightkit cargo build failed (code ${code ?? "none"}, signal ${signal ?? "none"})`,
          ),
        );
        return;
      }
      try {
        resolveBinary(parseCargoExecutable(output.join("")));
      } catch (error) {
        reject(error);
      }
    });
  });
}

export function prepareMacAppBundle(
  binary,
  processId = process.pid,
  internalRoot = join(INTERNAL_TEST_TEMP, "viewright-pdf-bench-apps"),
) {
  if (process.platform !== "darwin") {
    return { bundle: null, executable: binary, cleanupRoot: null };
  }
  const cleanupRoot = join(internalRoot, String(processId));
  const contents = join(cleanupRoot, "ViewRight Bench.app", "Contents");
  const macos = join(contents, "MacOS");
  mkdirSync(macos, { recursive: true });
  const executable = join(macos, "viewright-bench");
  copyFileSync(binary, executable);
  chmodSync(executable, 0o755);
  writeFileSync(
    join(contents, "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDisplayName</key><string>ViewRight Bench</string>
<key>CFBundleExecutable</key><string>viewright-bench</string>
<key>CFBundleIdentifier</key><string>app.viewright.bench.${processId}</string>
<key>CFBundleName</key><string>ViewRight Bench</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSBackgroundOnly</key><false/>
<key>LSUIElement</key><false/>
<key>NSHighResolutionCapable</key><true/>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
`,
    "utf8",
  );
  return { bundle: dirname(contents), executable, cleanupRoot };
}

function macBundleAppPids(executable) {
  const rows = spawnSync("ps", ["-axo", "pid=,command="], {
    encoding: "utf8",
    windowsHide: true,
  }).stdout;
  const pids = [];
  for (const line of String(rows).split(/\r?\n/)) {
    const match = line.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const command = match[2];
    if (command !== executable && !command.startsWith(`${executable} `)) continue;
    pids.push(pid);
  }
  return pids;
}

async function stopMacBundleApp(executable, graceMs = 1_000) {
  const pids = macBundleAppPids(executable);
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
    } catch (error) {
      // A launched macOS app can exit while its final process-table row is still visible. In that
      // window kill(2) may report EPERM; no owned benchmark process remains signalable.
      if (error?.code !== "ESRCH" && error?.code !== "EPERM") throw error;
    }
  }
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline) {
    if (pids.every((pid) => !macBundleAppPids(executable).includes(pid))) return;
    await sleep(100);
  }
  // `open -W` does not own the launched NSApplication process group. A benchmark app can ignore
  // SIGTERM while WebKit is wedged, so force only this exact copied executable after the grace.
  for (const pid of pids) {
    if (!macBundleAppPids(executable).includes(pid)) continue;
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      if (error?.code !== "ESRCH" && error?.code !== "EPERM") throw error;
    }
  }
}

export async function runBenchLauncher({
  fixtureArgs = process.argv.slice(2),
  env = process.env,
  spawnImpl = spawnOwned,
  buildImpl = buildNativeBinary,
  readyImpl = waitForHttpReady,
} = {}) {
  const childEnv = { ...env, VIEWRIGHT_TAURI_DEV_PORT: String(DEV_PORT) };
  let vite;
  let app;
  let macExecutable = null;
  let cleanupRoot = null;
  let stopping = false;
  const stopAll = async () => {
    if (stopping) return;
    stopping = true;
    if (macExecutable) await stopMacBundleApp(macExecutable);
    await Promise.all([stopOwned(app), stopOwned(vite)]);
    if (cleanupRoot) {
      rmSync(cleanupRoot, { recursive: true, force: true });
      cleanupRoot = null;
    }
  };
  const forwardSignal = async (signal) => {
    await stopAll();
    process.exit(128 + (signal === "SIGINT" ? 2 : 15));
  };
  process.once("SIGINT", () => void forwardSignal("SIGINT"));
  process.once("SIGTERM", () => void forwardSignal("SIGTERM"));
  try {
    vite = spawnImpl(
      process.execPath,
      [
        join(ROOT, "node_modules", "vite", "bin", "vite.js"),
        "--host",
        "127.0.0.1",
        "--port",
        String(DEV_PORT),
        "--strictPort",
      ],
      // Keep stdin open under non-interactive SSH. Inheriting an already-closed remote stdin makes
      // Vite interpret EOF as an instruction to exit before native app can connect.
      { env: childEnv, stdio: ["pipe", "inherit", "inherit"] },
    );
    await Promise.race([
      readyImpl(DEV_URL),
      new Promise((_, reject) => {
        vite.once("error", reject);
        vite.once("exit", (code, signal) =>
          reject(
            new Error(
              `Vite exited before readiness (code ${code ?? "none"}, signal ${signal ?? "none"})`,
            ),
          ),
        );
      }),
    ]);
    const binary = await buildImpl(childEnv);
    if (!existsSync(binary))
      throw new Error(`Built ViewRight executable does not exist: ${binary}`);
    const prepared = prepareMacAppBundle(binary);
    macExecutable = prepared.bundle ? prepared.executable : null;
    cleanupRoot = prepared.cleanupRoot;
    console.log(`ViewRight benchmark executable: ${prepared.executable}`);
    app = prepared.bundle
      ? spawnImpl("/usr/bin/open", ["-n", "-W", prepared.bundle, "--args", ...fixtureArgs], {
          env: childEnv,
        })
      : spawnImpl(prepared.executable, fixtureArgs, { env: childEnv });
    const exit = await new Promise((resolveExit, rejectExit) => {
      app.once("error", rejectExit);
      app.once("exit", (code, signal) => resolveExit({ code, signal }));
    });
    if (exit.signal) return 128;
    return exit.code ?? 0;
  } finally {
    await stopAll();
    process.removeAllListeners("SIGINT");
    process.removeAllListeners("SIGTERM");
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  if (process.argv.includes("--print-plan")) {
    console.log(JSON.stringify(printBenchmarkPlan()));
  } else {
    process.exitCode = await runBenchLauncher();
  }
}
