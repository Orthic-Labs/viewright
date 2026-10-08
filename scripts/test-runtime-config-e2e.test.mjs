import assert from "node:assert/strict";
import { test } from "node:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const validator = join(repoRoot, "scripts", "check-runtime-config.mjs");
const fixtureFiles = [
  "package.json",
  "right-release.config.mjs",
  "src/platform.ts",
  "src-tauri/tauri.conf.json",
  "src-tauri/windows/hooks.nsi",
  "scripts/build-windows-nsis.mjs",
  "scripts/lib/target-root.mjs",
  "scripts/patch-tauri-bundle-type.mjs",
];

function fixture() {
  const root = mkdtempSync(join(process.env.RIGHTKIT_RUN_ROOT ?? join(repoRoot, ".cache"), "runtime-config-e2e-"));
  for (const relative of fixtureFiles) {
    const destination = join(root, relative);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(repoRoot, relative), destination);
  }
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "icon-fixture.ts"), "export const iconFixture = true;\n");
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [validator, "--root", root], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

function expectFailure(name, mutate) {
  test(`runtime config rejects ${name}`, () => {
    const root = fixture();
    try {
      mutate(root);
      const result = run(root);
      assert.notEqual(
        result.status,
        0,
        `${name} unexpectedly passed:\n${result.stdout}${result.stderr}`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("runtime config accepts complete repository fixture", () => {
  const root = fixture();
  try {
    const result = run(root);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

expectFailure("Phosphor barrel value import", (root) => {
  writeFileSync(
    join(root, "src", "icon-fixture.ts"),
    'import { Smiley } from "@phosphor-icons/react";\nexport { Smiley };\n',
  );
});

expectFailure("unguarded platform override", (root) => {
  const path = join(root, "src/platform.ts");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace(
      'import.meta.env.VITE_VIEWRIGHT_BROWSER_QA !== "1"',
      'import.meta.env.VITE_VIEWRIGHT_BROWSER_QA === "never"',
    ),
  );
});

expectFailure("Tauri signCommand boundary", (root) => {
  const path = join(root, "src-tauri/tauri.conf.json");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace('"nsis": {', '"signCommand": "unsafe", "nsis": {'),
  );
});

expectFailure("canonical Windows package route", (root) => {
  const path = join(root, "package.json");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace(
      '"build:exe": "right-release build --platform win"',
      '"build:exe": "tauri build"',
    ),
  );
});

expectFailure("RightRelease post-sign artifact hook", (root) => {
  const path = join(root, "right-release.config.mjs");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace(
      'postSign: { cmd: "node", args: ["scripts/copy-installer.mjs"] }',
      'postSign: { cmd: "node", args: ["scripts/no-copy.mjs"] }',
    ),
  );
});

expectFailure("managed target materialization ordering", (root) => {
  const path = join(root, "scripts/build-windows-nsis.mjs");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replaceAll(
      "materializeManagedArtifact(managedRawExePath, rawExePath)",
      "materializeManagedArtifactRemoved(managedRawExePath, rawExePath)",
    ),
  );
});

expectFailure("NSIS bundle marker contract", (root) => {
  const path = join(root, "scripts/patch-tauri-bundle-type.mjs");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace('{ bundle: "nsis" }', '{ bundle: "msi" }'),
  );
});

expectFailure("NSIS running-app recovery", (root) => {
  const path = join(root, "src-tauri/windows/hooks.nsi");
  writeFileSync(path, readFileSync(path, "utf8").replace("--prepare-setup", "--unsafe-setup"));
});

expectFailure("NSIS executable rollback", (root) => {
  const path = join(root, "src-tauri/windows/hooks.nsi");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replaceAll(
      "viewright.exe.install-backup",
      "viewright.exe.no-backup",
    ),
  );
});
