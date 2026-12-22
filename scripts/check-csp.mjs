#!/usr/bin/env node

// Read-only gate for the webview security boundary (Refs #65).
//
//  1. The MAIN window CSP (tauri.conf.json csp + devCsp, and the dev-tauri.mjs devCsp override) must
//     not allow 'unsafe-eval', http:, https:, `*` or data: in script-src, and must allow the
//     viewright-preview protocol in frame-src. Preview documents get their own CSP header from
//     src-tauri/src/preview_protocol.rs instead.
//  3. Main-window code must not render user document HTML directly: `dangerouslySetInnerHTML` and
//     `.innerHTML =` in src/ are allowed only in INNERHTML_ALLOWLIST files (sanitized or app-generated
//     markup). Untrusted document HTML goes through the iframe / viewright-preview protocol.
//  2. Every <iframe> in src/ must declare a sandbox, and none may use allow-same-origin. Named
//     exceptions are exact sandbox strings, not wildcards.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sharedModules } from "./lib/shared-source.mjs";

const FORBIDDEN_SCRIPT_SOURCES = ["'unsafe-eval'", "http:", "https:", "*", "data:"];

/** Files allowed to assign innerHTML / use dangerouslySetInnerHTML, with the reason each is safe. */
const INNERHTML_ALLOWLIST = {
  "src/app/documentPrinting.ts": "print host built from already-sanitized/app-generated print markup",
  "src/app/PrintPreviewWindow.tsx": "renders app-produced print payload (sanitized upstream) in the print window",
  "src/documents/docx/docxSavePdf.ts": "print host built from the same copy of the drawn Word pages that Print uses (docxPrint.ts)",
  "src/documents/markdown/MermaidBlock.tsx": "Mermaid SVG output (securityLevel-sanitized) and its own label DOM",
  "src/documents/markdown/mermaidSvgSanitize.ts": "Mermaid label sanitizer: rebuilds allow-listed label markup inside a detached DOMParser document (moved out of MermaidBlock.tsx)",
  "src/documents/markdown/Math.tsx": "KaTeX-generated markup only",
  "src/documents/markdown/CodeBlock.tsx": "syntax-highlighter generated, escaped token markup",
  "src/documents/markdown/security/sanitizeMarkdownHtml.ts": "inert <template> parse inside the sanitizer itself",
  "src/documents/markdown/safeHtml/MarkdownSafeHtml.tsx": "Markdown inline HTML after sanitizeMarkdownHtml",
  "src/documents/mdx/mdxRuntimeScript.ts": "text of the script that runs inside the sandboxed MDX preview frame, not in the window",
  "src/documents/html/htmlPmParse.ts": "detached div parsing already-sanitized HTML for the editor model",
  "src/documents/html/sourceMap.ts": "detached textarea used only to decode entities",
  "src/documents/html/htmlVisualSanitize.ts": "detached container inside the HTML sanitizer",
  "src/documents/html/HtmlViewer.tsx": "sanitized body written into the scriptless sandboxed Safe viewer iframe document",
  "src/documents/html/htmlPmBlockHelpers.ts": "detached containers cloning/serializing editor-model markup",
};

/** file (repo-relative, posix) -> exact sandbox attribute the file's iframe(s) may carry. */
const IFRAME_EXCEPTIONS = {
  // Scriptless, sanitized, no-network Safe viewer; the parent reads its document (find, inspect), so
  // it needs same-origin. No allow-scripts, strict meta CSP (script-src 'none').
  "src/documents/html/HtmlViewer.tsx": "allow-same-origin",
  // Cross-origin web URL preview (a real site), not user-authored local content.
  "src/documents/web/LivePreviewPane.tsx":
    "allow-scripts allow-same-origin allow-forms allow-popups",
};

function directive(csp, name) {
  const part = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d === name || d.startsWith(`${name} `));
  return part ? part.split(/\s+/).slice(1) : null;
}

function checkMainCsp(label, csp, failures) {
  const scripts = directive(csp, "script-src");
  if (!scripts) {
    failures.push(`${label}: no script-src directive`);
  } else {
    for (const bad of FORBIDDEN_SCRIPT_SOURCES) {
      if (scripts.includes(bad)) failures.push(`${label}: script-src must not allow ${bad}`);
    }
  }
  const connects = directive(csp, "connect-src");
  for (const bad of ["http:", "https:", "ws:", "wss:", "*"]) {
    if (!connects || connects.includes(bad)) failures.push(`${label}: connect-src must not allow ${bad}`);
  }
  const frames = directive(csp, "frame-src");
  if (!frames || !frames.includes("viewright-preview:")) {
    failures.push(`${label}: frame-src must allow viewright-preview:`);
  }
}

function walkSources(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walkSources(full, out);
    else if (/\.(tsx?|jsx?|mjs)$/.test(name) && !/\.test\.[tj]sx?$/.test(name)) out.push(full);
  }
  return out;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

/** Return the text of each `<iframe ...>` opening tag, honoring braces and quotes. */
export function iframeTags(source) {
  const tags = [];
  let from = 0;
  for (;;) {
    const start = source.indexOf("<iframe", from);
    if (start < 0) return tags;
    let i = start + 7;
    let depth = 0;
    let quote = null;
    for (; i < source.length; i += 1) {
      const c = source[i];
      if (quote) {
        if (c === quote && source[i - 1] !== "\\") quote = null;
      } else if (depth === 0 && (c === '"' || c === "'")) quote = c;
      else if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (depth === 0 && c === ">") break;
    }
    tags.push(source.slice(start, i));
    from = i;
  }
}

export function sandboxOf(tag) {
  const literal = tag.match(/\ssandbox=(?:"([^"]*)"|\{\s*"([^"]*)"\s*\})/);
  return literal ? (literal[1] ?? literal[2]) : null;
}

export function checkCsp(root) {
  const failures = [];
  const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
  const security = conf.app?.security ?? {};
  checkMainCsp("tauri.conf.json csp", security.csp ?? "", failures);
  checkMainCsp("tauri.conf.json devCsp", security.devCsp ?? "", failures);

  const devTauri = join(root, "scripts/dev-tauri.mjs");
  if (existsSync(devTauri)) {
    const text = readFileSync(devTauri, "utf8");
    const script = text.match(/"(script-src [^"]*)"/);
    const frame = text.match(/"(frame-src [^"]*)"/);
    if (!script) failures.push("scripts/dev-tauri.mjs: devCsp script-src not found");
    else
      checkMainCsp(
        "scripts/dev-tauri.mjs devCsp",
        `${script[1]}; ${frame ? frame[1] : ""}`,
        failures,
      );
  }

  for (const file of walkSources(join(root, "src"))) {
    const rel = relative(root, file).split("\\").join("/");
    if (rel in INNERHTML_ALLOWLIST) continue;
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/dangerouslySetInnerHTML|\.innerHTML\s*=(?!=)/.test(line)) {
          failures.push(
            `${rel}:${i + 1}: direct HTML rendering outside the allow-list; untrusted document HTML must use the iframe/preview protocol`,
          );
        }
      });
  }

  // The shared packages carry most of the window's code, already compiled: same two rules.
  const named = (list) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k.replace(/\.tsx?$/, ".js"), v]));
  const htmlAllowed = named(INNERHTML_ALLOWLIST);
  const frameAllowed = named(IFRAME_EXCEPTIONS);
  for (const { rel, file } of sharedModules()) {
    const text = readFileSync(file, "utf8");
    if (!(rel in htmlAllowed) && /dangerouslySetInnerHTML:|\.innerHTML\s*=(?!=)/.test(text)) {
      failures.push(`shared ${rel}: direct HTML rendering outside the allow-list`);
    }
    for (const match of text.matchAll(/_jsxs?\("iframe", \{([\s\S]*?)\}\s*(?:,[^)]*)?\)/g)) {
      const sandbox = match[1].match(/\bsandbox: "([^"]*)"/)?.[1];
      if (sandbox === undefined) failures.push(`shared ${rel}: <iframe> without a literal sandbox attribute`);
      else if (rel in frameAllowed ? sandbox !== frameAllowed[rel] : sandbox.split(/\s+/).includes("allow-same-origin"))
        failures.push(`shared ${rel}: iframe sandbox "${sandbox}" is not allowed`);
    }
  }

  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split("\\").join("/");
    for (const tag of iframeTags(readFileSync(file, "utf8"))) {
      const sandbox = sandboxOf(tag);
      if (sandbox === null) {
        failures.push(`${rel}: <iframe> without a literal sandbox attribute`);
        continue;
      }
      const exception = IFRAME_EXCEPTIONS[rel];
      if (exception !== undefined) {
        if (sandbox !== exception) {
          failures.push(
            `${rel}: sandbox "${sandbox}" differs from its named exception "${exception}"`,
          );
        }
        continue;
      }
      if (sandbox.split(/\s+/).includes("allow-same-origin")) {
        failures.push(`${rel}: user-content iframe must not use allow-same-origin`);
      }
    }
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const rootArg = process.argv.indexOf("--root");
  const root = resolve(
    rootArg >= 0 ? process.argv[rootArg + 1] : fileURLToPath(new URL("..", import.meta.url)),
  );
  const failures = checkCsp(root);
  if (failures.length > 0) {
    console.error(`CSP guard failed (${failures.length}):`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log("CSP guard passed.");
}
