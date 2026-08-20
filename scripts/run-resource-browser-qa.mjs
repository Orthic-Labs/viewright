#!/usr/bin/env node
// Browser-CDP collector for Scenario A plus browser-representable B first-open/close samples.
// DOCX & native process RSS intentionally remain out of this runner: use Computer Use/native app
// records with run-resource-matrix.mjs instead of pretending browser QA measures a native webview.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  connect,
  evaluate,
  evaluateJson,
  findBrowser,
  getFreePort,
  stopProcessTreeByProfile,
  waitFor,
  waitForHttp,
  waitForPage,
} from "./qa-browser-functional-helpers.mjs";

const ROOT = process.cwd();
const FORMATS = ["txt", "md", "html", "image", "pdf"];
const QA_TITLES = {
  txt: "scratch",
  md: "source-notes",
  html: "local-preview",
  image: "sample",
  pdf: "linked",
};
const READY = {
  txt: "document.body?.innerText.includes('Plain text QA')",
  md: "(window.__viewrightResourceCensus?.().byFormat.md?.live ?? 0) > 0",
  html: "(window.__viewrightResourceCensus?.().byFormat.html?.live ?? 0) > 0",
  image: "(window.__viewrightResourceCensus?.().byFormat.image?.live ?? 0) > 0",
  pdf: "(window.__viewrightResourceCensus?.().byKind['pdf-page-canvas'] ?? 0) > 0",
};

function usage() {
  return `Usage: node scripts/run-resource-browser-qa.mjs --output <records.json>

Collects Scenario A & browser-representable Scenario B records. It writes a new artifact only.
Use run-resource-matrix.mjs to add native DOCX, large-file, switch, 10/50 stress, & RSS evidence.`;
}

function argOutput(argv) {
  if (argv.includes("--help") || argv.includes("-h")) return null;
  const index = argv.indexOf("--output");
  if (index === -1 || !argv[index + 1]) throw new Error("--output is required");
  if (argv.length !== 2) throw new Error("Only --output is supported");
  return resolve(argv[index + 1]);
}

function snapshotExpression() {
  return `(() => {
    const census = window.__viewrightResourceCensus?.();
    const memory = performance.memory;
    const resources = performance.getEntriesByType('resource');
    return {
      census,
      runtime: {
        js_heap_used_bytes: memory?.usedJSHeapSize ?? null,
        js_heap_total_bytes: memory?.totalJSHeapSize ?? null,
        js_heap_limit_bytes: memory?.jsHeapSizeLimit ?? null,
      },
      transfer: {
        requests: resources.length,
        transfer_bytes: resources.reduce((total, entry) => total + (entry.transferSize || 0), 0),
        decoded_body_bytes: resources.reduce((total, entry) => total + (entry.decodedBodySize || 0), 0),
      },
      at_ms: performance.now(),
      wall_ms: Date.now(),
    };
  })()`;
}

function record({ scenario, format, sampleId, startedWallMs, before, steady, after }) {
  const elapsed = Math.max(0, steady.wall_ms - startedWallMs);
  return {
    schema_version: 1,
    scenario,
    platform: "browser",
    format,
    sample_id: sampleId,
    method: "browser-cdp",
    useful_paint_ms: elapsed,
    peak_observed_ms: elapsed,
    resources: { before: before.census, steady: steady.census, after_close: after?.census ?? null },
    runtime: steady.runtime,
    process_memory: null,
    transfer: steady.transfer,
    close: { attempted: after !== null },
    tab_count: null,
    dirty_formats: [],
  };
}

async function navigate(cdp, url) {
  await cdp.send("Page.navigate", { url });
  await waitFor(
    cdp,
    "resource census hook",
    "typeof window.__viewrightResourceCensus === 'function'",
  );
  await waitFor(
    cdp,
    "app content or license",
    "!!document.querySelector('[data-vr-content-plane]') || document.body?.innerText.includes('Agree & continue')",
  );
  const licenseVisible = await evaluate(
    cdp,
    "license visibility",
    "document.body?.innerText.includes('Agree & continue') ?? false",
  );
  if (licenseVisible) {
    await evaluate(
      cdp,
      "accept license inputs",
      "document.querySelector('input[value=individual]')?.click(); document.querySelector('input[type=checkbox]')?.click()",
    );
    await evaluate(
      cdp,
      "accept license",
      "[...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Agree & continue'))?.click()",
    );
  }
  await waitFor(cdp, "app content", "!!document.querySelector('[data-vr-content-plane]')");
}

export async function main(argv = process.argv.slice(2)) {
  const output = argOutput(argv);
  if (output === null) return usage();
  if (existsSync(output)) throw new Error(`Refusing to overwrite existing evidence: ${output}`);
  const build = spawnSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], {
    cwd: ROOT,
    env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
    stdio: "inherit",
  });
  if (build.status !== 0) throw new Error("Browser resource QA build failed");
  const appPort = getFreePort();
  const debugPort = getFreePort();
  const profileDir = resolve(`.cache/resource-matrix-cdp-${debugPort}`);
  rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true });
  const vite = spawn(
    process.execPath,
    [
      resolve("node_modules/vite/bin/vite.js"),
      "preview",
      "--host",
      "127.0.0.1",
      "--port",
      String(appPort),
      "--strictPort",
    ],
    {
      cwd: ROOT,
      env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
      stdio: "ignore",
    },
  );
  let browser;
  let cdp;
  try {
    await waitForHttp(`http://127.0.0.1:${appPort}/?qa=1&doc=txt`);
    browser = spawn(
      findBrowser(),
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--remote-allow-origins=*",
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${profileDir}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    const page = await waitForPage(debugPort);
    cdp = await connect(page.webSocketDebuggerUrl);
    await cdp.send("Runtime.enable");
    const startA = Date.now();
    await navigate(cdp, `http://127.0.0.1:${appPort}/?qa=1`);
    const first = await evaluateJson(cdp, "Scenario A census", snapshotExpression());
    const records = [
      record({
        scenario: "A",
        format: null,
        sampleId: "browser-cold-shell",
        startedWallMs: startA,
        before: first,
        steady: first,
        after: null,
      }),
    ];
    for (const format of FORMATS) {
      const before = await evaluateJson(cdp, `${format} before`, snapshotExpression());
      const start = Date.now();
      await navigate(cdp, `http://127.0.0.1:${appPort}/?qa=1&doc=${format}`);
      await waitFor(
        cdp,
        `${format} tab`,
        `document.body?.innerText.includes(${JSON.stringify(QA_TITLES[format])})`,
      );
      await waitFor(
        cdp,
        `${format} first render`,
        "document.querySelector('[data-vr-content-plane]')?.getBoundingClientRect().height > 0",
      );
      await waitFor(cdp, `${format} useful paint`, READY[format]);
      const steady = await evaluateJson(cdp, `${format} steady`, snapshotExpression());
      const closeClicked = await evaluate(
        cdp,
        `${format} close`,
        "(() => { const close = document.querySelector('[data-vr-tab-path] button[title=Close]'); if (!close) return false; close.click(); return true; })()",
      );
      if (!closeClicked) throw new Error(`${format} close control was not found`);
      await waitFor(cdp, `${format} release`, "window.__viewrightResourceCensus?.().live === 0");
      const after = await evaluateJson(cdp, `${format} after close`, snapshotExpression());
      records.push(
        record({
          scenario: "B",
          format,
          sampleId: `browser-${format}-first-open`,
          startedWallMs: start,
          before,
          steady,
          after,
        }),
      );
    }
    writeFileSync(output, `${JSON.stringify(records, null, 2)}\n`, { flag: "wx" });
    return `${records.length} browser resource records → ${output}`;
  } finally {
    cdp?.close();
    browser?.kill("SIGTERM");
    vite.kill("SIGTERM");
    await stopProcessTreeByProfile(profileDir);
  }
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  main()
    .then(console.log)
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
