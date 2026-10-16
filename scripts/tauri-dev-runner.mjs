#!/usr/bin/env node

import { spawn } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

export function devInfoPlist(version = "0.1.101") {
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

const signingModule = join(
  repoRoot,
  "node_modules",
  "@rightkit",
  "release",
  "development-signing.mjs",
);

// Reuses RightKit's dev signing (Developer ID Application, team from the Tauri config / Keychain).
// Never falls back to ad hoc: a missing identity is a hard failure so TCC grants stay stable.
async function signStagedApp(appPath) {
  let signing;
  try {
    signing = await import(pathToFileURL(signingModule).href);
  } catch (error) {
    throw new Error(
      `ViewRight dev signing unavailable (${signingModule}): ${error instanceof Error ? error.message : error}. Run pnpm install.`,
    );
  }
  const result = signing.signMacosDevelopmentBundle({ root: repoRoot, bundle: appPath });
  process.stdout.write(
    `ViewRight dev runtime signed: ${result.identity} (team ${result.teamIdentifier}, ${result.verified})\n`,
  );
}

function writeIfChanged(file, contents) {
  try {
    if (readFileSync(file, "utf8") === contents) return;
  } catch {
    // missing: write below
  }
  writeFileSync(file, contents, "utf8");
}

// Fixed path and id: the bundle is kept and only the binary is replaced in place.
async function stageInternalApp(executable) {
  const appPath = join(runtimeRoot, "ViewRight Dev.app");
  const macosDir = join(appPath, "Contents", "MacOS");
  const resourcesDir = join(appPath, "Contents", "Resources");
  mkdirSync(macosDir, { recursive: true });
  mkdirSync(resourcesDir, { recursive: true });
  const target = join(macosDir, "viewright");
  const tmp = join(macosDir, `.viewright.next-${process.pid}`);
  copyFileSync(executable, tmp);
  chmodSync(tmp, 0o755);
  renameSync(tmp, target);
  copyFileSync(join(repoRoot, "src-tauri", "icons", "icon.icns"), join(resourcesDir, "icon.icns"));
  const manifest = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  writeIfChanged(join(appPath, "Contents", "Info.plist"), devInfoPlist(manifest.version));
  await signStagedApp(appPath);
  return { appPath, executable: target };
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
  const staged = await stageInternalApp(executable);
  process.stdout.write(`ViewRight dev runtime: ${staged.appPath}\n`);
  runApp(staged.executable, parsed.appArgs);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
