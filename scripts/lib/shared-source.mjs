// The document workspace ships from RightKit packages. Checks name a file by its path under src/;
// this finds the app's own file, or the built file of the shared package that now carries it.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PACKAGES = ["document-core", "document-workspace", "html-editor", "markdown-editor", "docx-editor"];
const distOf = (name) => join(ROOT, "node_modules", "@rightkit", name, "dist");

export function readShippedSource(srcPath) {
  const own = join(ROOT, srcPath);
  if (existsSync(own)) return readFileSync(own, "utf8");
  const built = srcPath.replace(/^src\//, "").replace(/(?<!\.d)\.tsx?$/, ".js");
  for (const name of PACKAGES) {
    const file = join(distOf(name), built);
    if (existsSync(file)) return readFileSync(file, "utf8");
  }
  throw new Error(`${srcPath} is neither in the app nor in the shared document packages`);
}

export const sharedFile = (name, path) => readFileSync(join(distOf(name), path), "utf8");

export const sharedFileUrl = (name, path) => pathToFileURL(join(distOf(name), path)).href;

/** The look the app imports as `@rightkit/document-workspace/theme.css`. */
export const sharedTheme = () =>
  readFileSync(join(distOf("document-workspace"), "styles", "index.css"), "utf8");

/** Every built module of the shared packages, named by the src/ path it was built from. */
export function sharedModules() {
  const out = [];
  const walk = (base, dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(base, file);
      else if (name.endsWith(".js"))
        out.push({ rel: `src/${relative(base, file).split("\\").join("/")}`, file });
    }
  };
  for (const name of PACKAGES) walk(distOf(name), distOf(name));
  return out;
}
