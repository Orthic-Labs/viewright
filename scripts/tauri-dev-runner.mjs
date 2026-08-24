#!/usr/bin/env node

import { spawn } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeRoot = join(homedir(), "Library", "Caches", "ViewRightDev", "runtime");

export function splitCargoRunArgs(args) {
  const separator = args.indexOf("--");
  const cargoArgs = separator === -1 ? [...args] : args.slice(0, separator);
  const appArgs = separator === -1 ? [] : args.slice(separator + 1);
  if (cargoArgs[0] !== "run") {
    return { cargoArgs, appArgs, buildsExecutable: false };
  }
  const buildArgs = ["build", ...cargoArgs.slice(1)];
  if (!buildArgs.some((arg) => arg.startsWith("--message-format"))) {
    buildArgs.push("--message-format=json-render-diagnostics");
  }
  return { cargoArgs: buildArgs, appArgs, buildsExecutable: true };
}

export function devInfoPlist(version = "0.1.100") {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>ViewRight Dev</string>
  <key>CFBundleExecutable</key><string>viewright</string>
  <key>CFBundleIconFile</key><string>icon.icns</string>
  <key>CFBundleIdentifier</key><string>app.viewright.dev</string>
  <key>CFBundleName</key><string>ViewRight Dev</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>LSMinimumSystemVersion</key><string>10.15</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`;
}

function runCargo(args) {
  return new Promise((resolveRun, reject) => {
    let executable = null;
    let pending = "";
    const child = spawn("rightkit", ["cargo", ...args], {
      cwd: join(repoRoot, "src-tauri"),
      env: process.env,
      stdio: ["inherit", "pipe", "inherit"],
    });
    child.once("error", reject);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          process.stdout.write(`${line}\n`);
          continue;
        }
        if (
          message.reason === "compiler-artifact" &&
          message.executable &&
          message.target?.name === "viewright" &&
          message.target?.kind?.includes("bin")
        ) {
          executable = message.executable;
        }
        if (message.reason === "compiler-message" && message.message?.rendered) {
          process.stderr.write(message.message.rendered);
        }
        if (message.reason === "build-finished") {
          process.stdout.write(`ViewRight dev build ${message.success ? "finished" : "failed"}.\n`);
        }
      }
    });
    child.once("close", (code, signal) => {
      if (pending) process.stdout.write(`${pending}\n`);
      if (code !== 0) {
        reject(new Error(`RightKit Cargo exited with ${code ?? signal ?? "unknown"}.`));
        return;
      }
      if (!executable) {
        reject(new Error("RightKit Cargo did not report ViewRight executable."));
        return;
      }
      resolveRun(executable);
    });
  });
}

function stageInternalApp(executable) {
  const appPath = join(runtimeRoot, "ViewRight Dev.app");
  const nextPath = join(runtimeRoot, `ViewRight Dev.app.next-${process.pid}`);
  rmSync(nextPath, { recursive: true, force: true });
  mkdirSync(join(nextPath, "Contents", "MacOS"), { recursive: true });
  mkdirSync(join(nextPath, "Contents", "Resources"), { recursive: true });
  const stagedExecutable = join(nextPath, "Contents", "MacOS", "viewright");
  copyFileSync(executable, stagedExecutable);
  chmodSync(stagedExecutable, 0o755);
  copyFileSync(
    join(repoRoot, "src-tauri", "icons", "icon.icns"),
    join(nextPath, "Contents", "Resources", "icon.icns"),
  );
  const manifest = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  writeFileSync(join(nextPath, "Contents", "Info.plist"), devInfoPlist(manifest.version), "utf8");
  rmSync(appPath, { recursive: true, force: true });
  renameSync(nextPath, appPath);
  return { appPath, executable: join(appPath, "Contents", "MacOS", "viewright") };
}

function runApp(executable, appArgs) {
  const child = spawn(executable, appArgs, {
    cwd: runtimeRoot,
    env: process.env,
    stdio: "inherit",
  });
  const forward = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.once("SIGINT", () => forward("SIGINT"));
  process.once("SIGTERM", () => forward("SIGTERM"));
  child.once("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

async function main() {
  const parsed = splitCargoRunArgs(process.argv.slice(2));
  if (!parsed.buildsExecutable || process.platform !== "darwin") {
    const child = spawn("rightkit", ["cargo", ...process.argv.slice(2)], {
      stdio: "inherit",
      env: process.env,
    });
    child.once("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
    return;
  }
  const executable = await runCargo(parsed.cargoArgs);
  const staged = stageInternalApp(executable);
  process.stdout.write(`ViewRight dev runtime: ${staged.appPath}\n`);
  runApp(staged.executable, parsed.appArgs);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
