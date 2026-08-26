import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// This file lives at <repo>/scripts/qa-shared.mjs; the shared QA skill lives beside the repo in the
// workspace at <workspace>/legion/skills/qa. Resolve that relative to our own location so browser QA
// works out of the box without anyone having to export VIEWRIGHT_QA_SKILL_DIR by hand.
const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const workspaceRoot = dirname(repoRoot);

export function resolveSharedQaScript(name) {
  const roots = [
    process.env.VIEWRIGHT_QA_SKILL_DIR,
    process.env.CODEX_QA_SKILL_DIR,
    join(workspaceRoot, "legion", "skills", "qa"),
    "D:\\Claude\\tools\\skills\\qa",
    join(homedir(), "Claude", "tools", "skills", "qa"),
    join(homedir(), "claude", "tools", "skills", "qa"),
  ].filter(Boolean);
  for (const root of roots) {
    const candidate = join(root, "scripts", name);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Unable to find shared QA skill script ${name}. Set VIEWRIGHT_QA_SKILL_DIR to the qa skill root.`,
  );
}
