#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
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

function mouseEvent(cdp, type, x, y, clickCount = 1) {
  return cdp.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons: type === "mousePressed" ? 1 : 0,
    clickCount,
  });
}

async function doubleClick(cdp, x, y) {
  await mouseEvent(cdp, "mouseMoved", x, y);
  await mouseEvent(cdp, "mousePressed", x, y, 1);
  await mouseEvent(cdp, "mouseReleased", x, y, 1);
  await sleep(60);
  await mouseEvent(cdp, "mousePressed", x, y, 2);
  await mouseEvent(cdp, "mouseReleased", x, y, 2);
}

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
  await waitForAnimationFrames(cdp, `${title} child document painted`);
}

async function dispatchPreviewDoubleClick(cdp, title) {
  const iframe = await evaluateJson(
    cdp,
    "HTML preview iframe bounds",
    `document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)})?.getBoundingClientRect().toJSON()`,
  );
  if (!iframe || iframe.width <= 0 || iframe.height <= 0)
    throw new Error(`Cannot double-click HTML preview: ${JSON.stringify(iframe)}`);
  await doubleClick(cdp, iframe.left + Math.min(100, iframe.width / 2), iframe.top + 50);
}

async function openInlineEditor(cdp, title) {
  await evaluate(
    cdp,
    "capture HTML inline edit bridge evidence",
    `(() => {
      if (window.__vrQaEditCaptureInstalled) return;
      window.__vrQaEditCaptureInstalled = true;
      window.addEventListener('message', (event) => {
        if (event.data?.type === 'viewright:interactive-html-edit-visual') window.__vrQaEditMessage = event.data;
      });
    })()`,
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    await dispatchPreviewDoubleClick(cdp, title);
    try {
      await waitFor(
        cdp,
        `${title} inline editor attempt ${attempt + 1}`,
        `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
        2_000,
      );
      return;
    } catch {
      await sleep(300);
    }
  }
  await screenshot(cdp, outDir, "viewright-h3-html-inline-failed.png");
  const message = await evaluateJson(
    cdp,
    "failed HTML inline bridge evidence",
    "window.__vrQaEditMessage ?? null",
  );
  throw new Error(
    `${title} inline editor did not appear after three native double-click attempts: ${JSON.stringify(message)}`,
  );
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
    interactiveBlock: {},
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
    `(() => {
      const iframe = document.querySelector('iframe[title="Interactive HTML preview"]');
      return !document.querySelector('.cm-editor') &&
        (iframe?.getAttribute('srcdoc') ?? '').includes('H3 Visual Entry');
    })()`,
  );
  await waitForPreviewReady(cdp, "Interactive HTML preview", { bridge: true });
  // `srcdoc` changes before Chromium commits its opaque child document.
  await sleep(1_500);
  await openInlineEditor(cdp, "Interactive HTML preview");
  const interactiveEditorStyle = await evaluateJson(
    cdp,
    "Interactive editor inherited surface",
    `(() => {
      const editor = document.querySelector('[data-testid="html-safe-block-editor"]');
      const prose = editor?.querySelector('.ProseMirror');
      return {
        backgroundColor: editor ? getComputedStyle(editor).backgroundColor : '',
        color: prose ? getComputedStyle(prose).color : '',
      };
    })()`,
  );
  if (
    interactiveEditorStyle.backgroundColor !== "rgb(250, 247, 239)" ||
    interactiveEditorStyle.color !== "rgb(143, 77, 46)"
  ) {
    throw new Error(
      `Interactive editor lost author contrast: ${JSON.stringify(interactiveEditorStyle)}`,
    );
  }
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-interactive-inline-editor.png"),
  );
  await evaluate(
    cdp,
    "focus Interactive block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Cancelled Interactive body");
  await evaluate(
    cdp,
    "cancel Interactive block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  await waitFor(
    cdp,
    "Interactive Cancel leaves rendered source untouched",
    `!document.querySelector('[data-testid="html-safe-block-editor"]') && !(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Cancelled Interactive body')`,
  );
  await openInlineEditor(cdp, "Interactive HTML preview");
  await evaluate(
    cdp,
    "focus reopened Interactive block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Committed Interactive body");
  await evaluate(
    cdp,
    "commit Interactive block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "Interactive Done source applied",
    `(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Interactive body') && !document.querySelector('[data-testid="html-safe-block-editor"]')`,
  );
  // A committed rendered-pane edit must SURVIVE a re-render that still carries the pre-edit prop.
  // `onChange` writes through a ref without re-rendering App, so the pane's `text` prop stays stale;
  // the snapshot effect used to read those stale bytes and revert the edit. Toggling the source
  // drawer re-runs that effect (drawerOpen is one of its dependencies), so open-then-close is the
  // cheapest faithful reproduction of "edited, clicked away, came back and the edit was gone".
  await evaluate(
    cdp,
    "reopen source drawer after commit",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "source drawer reopened", "!!document.querySelector('.cm-editor')");
  await evaluate(
    cdp,
    "close source drawer after commit",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "committed Interactive edit survives a stale-prop rebuild",
    `(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Interactive body')`,
  );
  evidence.interactiveBlock = {
    cancelPreservedSource: true,
    doneApplied: true,
    doneSurvivedRebuild: true,
    editorStyle: interactiveEditorStyle,
    refusalAbsent: true,
  };
  await evaluate(
    cdp,
    "switch to Safe",
    `document.querySelector('button[role="switch"][aria-label*="Switch to Safe"]')?.click()`,
  );
  await waitFor(cdp, "Safe preview", `!!document.querySelector('iframe[title="HTML preview"]')`);
  await waitForPreviewReady(cdp, "HTML preview", {});
  await openInlineEditor(cdp, "HTML preview");
  await evaluate(
    cdp,
    "focus Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Cancelled Safe body");
  await waitFor(
    cdp,
    "Safe Cancel draft updated",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent.includes("Cancelled Safe body")`,
  );
  await evaluate(
    cdp,
    "cancel Safe block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  await waitFor(
    cdp,
    "Safe block editor closed after Cancel",
    `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
  );
  evidence.safeBlock = await evaluateJson(
    cdp,
    "Safe Cancel result",
    `({ editorGoneAfterCancel: !document.querySelector('[data-testid="html-safe-block-editor"]'), visualAbsent: !document.querySelector('[data-testid="html-visual-editor"]'), cancelDidNotRefresh: !(document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Cancelled Safe body') })`,
  );
  await openInlineEditor(cdp, "HTML preview");
  await evaluate(
    cdp,
    "focus reopened Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Committed Safe body");
  await waitFor(
    cdp,
    "Safe block draft updated",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent.includes("Committed Safe body")`,
  );
  await evaluate(
    cdp,
    "commit Safe block",
    `([...document.querySelectorAll('[data-testid="html-safe-block-editor"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "Safe Done source applied",
    `(document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Safe body')`,
  );
  try {
    await waitFor(
      cdp,
      "Safe block editor closed after Done",
      `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
    );
  } catch (error) {
    const state = await evaluateJson(
      cdp,
      "Safe Done editor state",
      `({ text: document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent ?? null, alert: document.querySelector('[data-testid="html-safe-block-editor"] [role="alert"]')?.textContent ?? null })`,
    );
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  }
  evidence.safeBlock.doneApplied = true;
  console.log(JSON.stringify({ status: "ok", ...evidence }, null, 2));
} finally {
  cdp?.close();
  if (!browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
  // Chromium can retain its profile lock briefly after forced shutdown on Windows.
  await sleep(1_000);
  try {
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 250 });
  } catch (error) {
    // This is test-runner residue, never an HTML acceptance failure; each run gets its own profile.
    console.warn(`Could not remove browser QA profile: ${error.code ?? error}`);
  }
}
