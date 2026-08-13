import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function resolveSharedQaScript(name) {
  const roots = [
    process.env.VIEWRIGHT_QA_SKILL_DIR,
    process.env.CODEX_QA_SKILL_DIR,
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
