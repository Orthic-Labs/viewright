#!/usr/bin/env node
// Pre-build guard. Three jobs, in order:
//
//   1. REAP orphans. An interrupted wrapper (timeout kill, closed session)
//      leaves cargo/rustc/vite children running. They hold the cargo target-dir
//      flock and starve the next build silently. Orphans have re-parented to
//      PID 1, so a live session's build is never in this set.
//   2. YIELD to a live foreign build. If another session is legitimately
//      building this target dir, wait for the lock instead of starting a second
//      compile (and never redirect into an alternate target dir — that stacks
//      two full dependency trees and is what melted the machine).
//   3. PRUNE the build cache so target dirs stay bounded as new artifacts land.
//
// Safe to run manually. Never filter cargo's "Blocking waiting for file lock"
// line downstream — that message is the starvation signal.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WAIT_SECS = Number(process.env.BUILD_GUARD_WAIT_SECS ?? 900);
const MAX_GB = Number(process.env.BUILD_CACHE_MAX_GB ?? 12);
const FREE_FLOOR_GB = Number(process.env.BUILD_CACHE_FREE_FLOOR_GB ?? 20);
const SKIP_PRUNE = process.env.BUILD_GUARD_SKIP_PRUNE === "1";
const isWindows = process.platform === "win32";

const log = (msg) => console.log(`build-guard: ${msg}`);

const targetDirs = ["target", "src-tauri/target"]
  .map((rel) => path.join(repoRoot, rel))
  .filter((dir) => fs.existsSync(dir));

// cargo-sweep takes the PROJECT dir (the one with Cargo.toml) and resolves the
// target dir itself. The outermost manifest wins: when src-tauri is a member of
// a root workspace they share one target dir, so sweeping the root covers both.
const projectDir = ["", "src-tauri"]
  .map((rel) => path.join(repoRoot, rel))
  .find((dir) => fs.existsSync(path.join(dir, "Cargo.toml")));

// ---------------------------------------------------------------- process list

function listUnix() {
  const out = execFileSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" });
  return out
    .split("\n")
    .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
    .filter(Boolean)
    .map(([, pid, ppid, command]) => ({ pid: Number(pid), ppid: Number(ppid), command }));
}

function listWindows() {
  const out = execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress",
    ],
    { encoding: "utf8" },
  );
  const rows = JSON.parse(out);
  return (Array.isArray(rows) ? rows : [rows]).map((row) => ({
    pid: row.ProcessId,
    ppid: row.ParentProcessId,
    command: row.CommandLine ?? "",
  }));
}

// A bare `cargo build` command line carries no repo path — the repo only shows
// up in the process cwd (and in the rustc children's --out-dir). Check both, or
// the lock-holding parent is invisible to us.
function cwdOf(pid) {
  if (isWindows) return "";
  const res = spawnSync("lsof", ["-a", "-d", "cwd", "-p", String(pid), "-Fn"], {
    encoding: "utf8",
  });
  const line = (res.stdout ?? "").split("\n").find((l) => l.startsWith("n"));
  return line ? line.slice(1) : "";
}

// Vite's dev server is intentionally long-lived & does not lock Cargo's target dir. Treating it as
// a competing build prevents `dev:tauri` from attaching to an already-running browser server.
const BUILD_RE = /(^|[/\\\s])(cargo|rustc)([\s/\\]|$)/;

function repoBuildProcesses() {
  const procs = isWindows ? listWindows() : listUnix();
  const alive = new Set(procs.map((p) => p.pid));
  const mine = new Set([process.pid, process.ppid]);
  return procs
    .filter((p) => BUILD_RE.test(p.command) && !mine.has(p.pid))
    .map((p) => ({ ...p, cwd: p.command.includes(repoRoot) ? repoRoot : cwdOf(p.pid) }))
    .filter((p) => p.command.includes(repoRoot) || p.cwd.startsWith(repoRoot))
    .map((p) => ({ ...p, orphaned: p.ppid === 1 || !alive.has(p.ppid) }));
}

// ------------------------------------------------------------------- 1. reap

const found = repoBuildProcesses();
const orphans = found.filter((p) => p.orphaned);

for (const p of orphans) {
  log(`killing orphan ${p.pid} :: ${p.command.slice(0, 120)}`);
  try {
    process.kill(p.pid, "SIGKILL");
  } catch {
    // Already exited between listing and kill.
  }
}
log(
  orphans.length
    ? `reaped ${orphans.length} orphaned build process(es).`
    : "no orphaned build processes for this repo.",
);

// ------------------------------------------------- 2. yield to a live build

function lockHolders() {
  if (isWindows) return [];
  const locks = targetDirs
    .map((dir) => path.join(dir, ".cargo-lock"))
    .filter((f) => fs.existsSync(f));
  if (locks.length === 0) return [];
  const res = spawnSync("lsof", ["-t", ...locks], { encoding: "utf8" });
  return (res.stdout ?? "")
    .split("\n")
    .map((s) => Number(s.trim()))
    .filter((pid) => pid && pid !== process.pid);
}

function liveForeignBuild() {
  const live = repoBuildProcesses().filter((p) => !p.orphaned);
  const holders = lockHolders();
  return { live, holders, busy: live.length > 0 || holders.length > 0 };
}

const first = liveForeignBuild();
if (first.busy) {
  for (const p of first.live.slice(0, 5))
    log(`live foreign build: pid ${p.pid} :: ${p.command.slice(0, 120)}`);
  if (first.holders.length) log(`target-dir lock held by pid(s): ${first.holders.join(", ")}`);
  log(
    `another session is building this repo. Waiting up to ${WAIT_SECS}s rather than starting a second compile.`,
  );

  const deadline = Date.now() + WAIT_SECS * 1000;
  let clear = false;
  while (Date.now() < deadline) {
    const nap = Math.min(10_000, deadline - Date.now());
    if (nap <= 0) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, nap); // portable sleep
    const now = liveForeignBuild();
    // Anything that died mid-wait and left orphans behind is reaped next run;
    // here we only care whether the repo is quiet.
    if (!now.busy) {
      clear = true;
      break;
    }
    const remaining = Math.round((deadline - Date.now()) / 1000);
    log(
      `still busy (${now.live.length} proc, ${now.holders.length} lock holder) — ${remaining}s left`,
    );
  }

  if (!clear) {
    log("ABORT: foreign build still running after the wait window.");
    log("Do NOT retry into an alternate target dir — that stacks a second dependency compile.");
    log("Finish or stop the other session's build, then re-run this one.");
    process.exit(1);
  }
  log("foreign build finished; proceeding.");
}

// ------------------------------------------------------------------ 3. prune

function freeSpaceGb() {
  if (isWindows) return null;
  const res = spawnSync("df", ["-k", os.homedir()], { encoding: "utf8" });
  const cols = (res.stdout ?? "").trim().split("\n").at(-1)?.split(/\s+/) ?? [];
  const availKb = Number(cols[3]);
  return Number.isFinite(availKb) ? Math.round(availKb / 1024 / 1024) : null;
}

if (process.env.RIGHT_RELEASE_CACHE_OWNER === "rightkit-v2") {
  log("shared prune delegated to RightKit");
} else if (SKIP_PRUNE || !projectDir || targetDirs.length === 0) {
  log("prune skipped.");
} else if (spawnSync("cargo", ["sweep", "--version"], { stdio: "ignore" }).status !== 0) {
  log("cargo-sweep not installed — skipping prune (install: cargo install cargo-sweep).");
} else {
  // Artifacts from toolchains rustup no longer has are dead weight, always.
  // Then evict oldest-first until the dir is back under the cap, so each build's
  // new cache displaces stale cache instead of accumulating on top of it.
  const failed = [["--installed"], ["--maxsize", `${MAX_GB}GB`]]
    .map((args) => spawnSync("cargo", ["sweep", ...args, projectDir], { stdio: "inherit" }).status)
    .filter((status) => status !== 0).length;
  log(
    failed
      ? `prune finished with ${failed} cargo-sweep failure(s) — build continues.`
      : `prune complete (cap ${MAX_GB}GB).`,
  );

  // Registry extractions are pure cache: cargo re-expands them from the .crate
  // files it keeps alongside. Only worth the re-extraction cost when the disk is
  // actually tight, so this stays off until free space drops below the floor.
  const freeGb = freeSpaceGb();
  const src = path.join(os.homedir(), ".cargo", "registry", "src");
  if (freeGb !== null && freeGb < FREE_FLOOR_GB && fs.existsSync(src)) {
    log(
      `free space ${freeGb}GB < ${FREE_FLOOR_GB}GB floor — clearing ~/.cargo/registry/src (cargo re-extracts on demand).`,
    );
    fs.rmSync(src, { recursive: true, force: true });
  }
}
