#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import {
  connect,
  evaluate,
  evaluateJson,
  findBrowser,
  getFreePort,
  key,
  screenshot,
  stopProcessTreeByProfile,
  waitFor,
  waitForAnimationFrames,
  waitForHttp,
  waitForPage,
} from "../../../scripts/qa-browser-functional-helpers.mjs";

const root = process.cwd();
const appPort = getFreePort();
const baseUrl = `http://127.0.0.1:${appPort}/?qa=1`;
const appUrl = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}doc=html`;
const outDir = resolve(".gstack/qa-reports/screenshots");
mkdirSync(outDir, { recursive: true });

const source = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>H3 HTML QA</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#25221d;background:#faf7ef}h1{color:#8f4d2e}main{max-width:700px;margin:auto;background:#fff;padding:24px}a{color:#145da0}</style>
</head><body><h1>H3 Visual Entry</h1><p>Editable body text <a href="https://example.com/untouched">original link label</a></p><p><img alt="safe pixel" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="></p><my-widget data-state="locked">Locked island</my-widget></body></html>`;

const debugPort = getFreePort();
const profileDir = resolve(`.cache/qa-html-profile-${debugPort}`);
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });
const build = spawnSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], {
  cwd: root,
  env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
  stdio: "inherit",
  windowsHide: true,
});
if (build.status !== 0) throw new Error(`Vite QA build failed with exit code ${build.status ?? 1}`);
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
    cwd: root,
    env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
    stdio: "ignore",
    windowsHide: true,
  },
);
const browser = spawn(
  findBrowser(),
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-extensions",
    "--disable-sync",
    "--no-default-browser-check",
    "--no-first-run",
    "--force-device-scale-factor=1",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "--window-size=1100,900",
    "about:blank",
  ],
  { stdio: "ignore", windowsHide: true },
);
browser.unref?.();

async function typeText(cdp, text) {
  await cdp.send("Input.insertText", { text });
}

async function waitForPreviewReady(cdp, title, { bridge = false }) {
  await waitFor(
    cdp,
    `${title} bridge marker/session`,
    `(() => {
      const iframe = document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)});
      if (!(iframe instanceof HTMLIFrameElement)) return false;
      if (!${bridge ? "true" : "false"}) return true;
      const srcdoc = iframe.getAttribute("srcdoc") ?? "";
      return Boolean(
        srcdoc.match(/const sessionId = [^;]+;/) &&
        srcdoc.includes("viewright:interactive-html-surface") &&
        srcdoc.includes("viewright:interactive-html-edit-visual"),
      );
    })()`,
  );
  await waitFor(
    cdp,
    `${title} child document payload/geometry`,
    `(() => {
      const iframe = document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)});
      const rect = iframe?.getBoundingClientRect();
      const srcdoc = iframe?.getAttribute("srcdoc") ?? "";
      return Boolean(srcdoc.includes("<body") && rect?.width > 0 && rect?.height > 0);
    })()`,
  );
  await waitForAnimationFrames(cdp, `${title} child document painted`);
}

async function dispatchPreviewDoubleClick(cdp) {
  const tree = await cdp.send("Page.getFrameTree");
  const child = tree.frameTree?.childFrames?.[0]?.frame;
  if (!child) {
    return Boolean(
      await evaluate(
        cdp,
        "parent iframe double-click fallback",
        `(() => {
      const iframe = document.querySelector('iframe[title="Interactive HTML preview"], iframe[title="HTML preview"]');
      return iframe?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })) ?? false;
    })()`,
      ),
    );
  }
  const world = await cdp.send("Page.createIsolatedWorld", {
    frameId: child.id,
    worldName: "viewright-html-qa",
  });
  await cdp.send("Runtime.evaluate", {
    contextId: world.executionContextId,
    awaitPromise: true,
    expression: `(() => { const el = document.querySelector('h1, p, body'); if (!el) return false; const r = el.getBoundingClientRect(); return el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: r.left + Math.max(1, r.width / 2), clientY: r.top + Math.max(1, Math.min(60, r.height / 2)) })); })()`,
  });
  return true;
}

async function setSource(cdp) {
  await evaluate(cdp, "focus HTML source editor", "document.querySelector('.cm-content')?.focus()");
  await key(cdp, "a", "KeyA", 65, 2);
  await cdp.send("Input.insertText", { text: source });
  await waitFor(
    cdp,
    "HTML QA source inserted",
    `document.querySelector('.cm-content')?.textContent.includes("H3 Visual Entry")`,
  );
}

let cdp;
try {
  await waitForHttp(appUrl);
  const page = await waitForPage(debugPort);
  cdp = await connect(page.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: appUrl });
  await waitFor(
    cdp,
    "app or first-run license",
    `document.querySelector('[data-vr-content-plane]') || document.body?.innerText.includes('Agree & continue')`,
  );
  if (
    await evaluate(
      cdp,
      "license state",
      "document.body?.innerText.includes('Agree & continue') ?? false",
    )
  ) {
    await evaluate(
      cdp,
      "accept license choices",
      `(() => { document.querySelector('input[value="individual"]')?.click(); document.querySelector('input[type="checkbox"]')?.click(); })()`,
    );
    await evaluate(
      cdp,
      "accept license",
      `([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Agree & continue')))?.click()`,
    );
    await waitFor(cdp, "app after license", "!!document.querySelector('[data-vr-content-plane]')");
  }
  await waitFor(
    cdp,
    "interactive HTML preview",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
  );
  await waitForPreviewReady(cdp, "Interactive HTML preview", { bridge: true });
  const evidence = {
    appUrl,
    sourceInjected: false,
    interactiveRefusal: false,
    safeBlock: {},
    screenshots: [],
  };
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-interactive-before.png"),
  );

  await evaluate(
    cdp,
    "open HTML source",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "HTML source drawer", "!!document.querySelector('.cm-editor')");
  await setSource(cdp);
  evidence.sourceInjected = true;
  await evaluate(
    cdp,
    "close HTML source",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "interactive preview after source edit",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]') && !document.querySelector('.cm-editor')`,
  );
  await dispatchPreviewDoubleClick(cdp);
  await waitFor(
    cdp,
    "Interactive refusal",
    `!!document.querySelector('[role="dialog"][aria-label="Interactive HTML editing"]')`,
  );
  evidence.interactiveRefusal = true;
  await evaluate(
    cdp,
    "switch to Safe",
    `document.querySelector('[role="dialog"] button:last-child')?.click()`,
  );
  await waitFor(cdp, "Safe preview", `!!document.querySelector('iframe[title="HTML preview"]')`);
  await waitForPreviewReady(cdp, "HTML preview", {});
  await dispatchPreviewDoubleClick(cdp);
  await waitFor(
    cdp,
    "Safe block editor",
    `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
  );
  await evaluate(
    cdp,
    "focus Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Cancelled Safe body");
  await evaluate(
    cdp,
    "cancel Safe block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  evidence.safeBlock = await evaluateJson(
    cdp,
    "Safe Cancel result",
    `({ editorGoneAfterCancel: !document.querySelector('[data-testid="html-safe-block-editor"]'), visualAbsent: !document.querySelector('[data-testid="html-visual-editor"]'), cancelDidNotRefresh: !(document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Cancelled Safe body') })`,
  );
  await dispatchPreviewDoubleClick(cdp);
  await waitFor(
    cdp,
    "Safe block editor reopened",
    `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
  );
  await evaluate(
    cdp,
    "focus reopened Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Committed Safe body");
  await evaluate(
    cdp,
    "commit Safe block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "Safe Done applied",
    `!document.querySelector('[data-testid="html-safe-block-editor"]') && (document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Safe body')`,
  );
  evidence.safeBlock.doneApplied = true;
  console.log(JSON.stringify({ status: "ok", ...evidence }, null, 2));
} finally {
  cdp?.close();
  if (!browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
  rmSync(profileDir, { recursive: true, force: true });
}
