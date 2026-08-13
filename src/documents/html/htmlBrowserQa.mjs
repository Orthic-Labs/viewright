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

async function doubleClick(cdp, rect) {
  if (
    !rect ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    throw new Error(`Cannot double-click preview with invalid rect: ${JSON.stringify(rect)}`);
  }
  const x = rect.left + rect.width / 2;
  const y = rect.top + Math.min(120, Math.max(24, rect.height / 3));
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

async function enterVisualFromPreview(cdp, title) {
  await waitForPreviewReady(cdp, title, { bridge: title === "Interactive HTML preview" });
  const rect = await evaluateJson(
    cdp,
    `${title} iframe rect`,
    `document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)})?.getBoundingClientRect().toJSON()`,
  );
  await doubleClick(cdp, rect);
  try {
    await waitFor(
      cdp,
      `${title} coordinate double-click`,
      `!!document.querySelector('[data-testid="html-visual-editor"]')`,
      2_000,
    );
  } catch {
    if (!(await dispatchPreviewDoubleClick(cdp)))
      throw new Error(`No child frame available for ${title} double-click fallback`);
  }
  await waitFor(
    cdp,
    `${title} Visual entry`,
    `!!document.querySelector('[data-testid="html-visual-editor"]')`,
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

async function selectText(cdp, selector, text) {
  const bounds = await evaluateJson(
    cdp,
    `locate ${text}`,
    `(() => {
    const root = document.querySelector(${JSON.stringify(selector)});
    if (!root) return { ok: false, reason: "missing target" };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node; while ((node = walker.nextNode())) { const i = node.data.indexOf(${JSON.stringify(text)}); if (i >= 0) {
      (root.closest('[contenteditable="true"]') ?? root).focus();
      const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + ${JSON.stringify(text)}.length);
      const rect = range.getBoundingClientRect();
      return { ok: rect.width > 0 && rect.height > 0, left: rect.left + 1, right: rect.right - 1, y: rect.top + rect.height / 2 };
    }} return { ok: false, reason: "missing text" };
  })()`,
  );
  if (!bounds.ok) return bounds;
  await mouseEvent(cdp, "mouseMoved", bounds.left, bounds.y);
  await mouseEvent(cdp, "mousePressed", bounds.left, bounds.y);
  await sleep(40);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: bounds.right,
    y: bounds.y,
    button: "left",
    buttons: 1,
  });
  await sleep(40);
  await mouseEvent(cdp, "mouseReleased", bounds.right, bounds.y);
  await waitForAnimationFrames(cdp, `${text} selection synchronized`);
  return { ok: true };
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
  const evidence = {
    appUrl,
    sourceInjected: false,
    interactiveEntry: false,
    rawIsland: {},
    textLink: {},
    clipboard: {},
    safeMode: {},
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
  await enterVisualFromPreview(cdp, "Interactive HTML preview");
  evidence.interactiveEntry = true;
  evidence.screenshots.push(await screenshot(cdp, outDir, "viewright-h3-html-visual-entered.png"));

  await waitFor(
    cdp,
    "raw island placeholder",
    `!!document.querySelector('.html-visual-editor [data-vr-raw-island]')`,
  );
  const rawIslandRect = await evaluateJson(
    cdp,
    "raw island rect",
    `document.querySelector('.html-visual-editor [data-vr-raw-island]')?.getBoundingClientRect().toJSON()`,
  );
  if (!rawIslandRect || rawIslandRect.width <= 0 || rawIslandRect.height <= 0)
    throw new Error(`Invalid raw island rect: ${JSON.stringify(rawIslandRect)}`);
  const rawIslandX = rawIslandRect.left + rawIslandRect.width / 2;
  const rawIslandY = rawIslandRect.top + rawIslandRect.height / 2;
  await mouseEvent(cdp, "mouseMoved", rawIslandX, rawIslandY);
  await mouseEvent(cdp, "mousePressed", rawIslandX, rawIslandY, 1);
  await mouseEvent(cdp, "mouseReleased", rawIslandX, rawIslandY, 1);
  await sleep(60);
  await mouseEvent(cdp, "mousePressed", rawIslandX, rawIslandY, 2);
  await mouseEvent(cdp, "mouseReleased", rawIslandX, rawIslandY, 2);
  await waitFor(
    cdp,
    "raw island editor",
    `!!document.querySelector('[data-vr-raw-island] textarea')`,
  );
  await evaluate(
    cdp,
    "focus raw island editor",
    `document.querySelector('[data-vr-raw-island] textarea')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await cdp.send("Input.insertText", {
    text: '<my-widget data-state="updated">Updated island</my-widget>',
  });
  await evaluate(
    cdp,
    "apply raw island",
    `([...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Apply'))?.click()`,
  );
  await waitFor(
    cdp,
    "raw island applied",
    `!document.querySelector('[data-vr-raw-island] textarea')`,
  );
  evidence.rawIsland = await evaluateJson(
    cdp,
    "raw island result",
    `({ placeholder: !!document.querySelector('.html-visual-editor [data-vr-raw-island]'), text: document.querySelector('.html-visual-editor')?.textContent?.includes('Locked: locked my-widget') })`,
  );

  const textSelection = await selectText(
    cdp,
    ".html-visual-editor .ProseMirror",
    "Editable body text",
  );
  if (!textSelection.ok) throw new Error(`Text selection failed: ${JSON.stringify(textSelection)}`);
  await typeText(cdp, "Edited body text");
  await waitFor(
    cdp,
    "plain text visual edit",
    `document.querySelector('.html-visual-editor .ProseMirror')?.textContent.includes('Edited body text')`,
  );
  const linkSelection = await selectText(
    cdp,
    ".html-visual-editor .ProseMirror a",
    "original link label",
  );
  if (!linkSelection.ok) throw new Error(`Link selection failed: ${JSON.stringify(linkSelection)}`);
  await typeText(cdp, "Edited link label");
  await waitFor(
    cdp,
    "link visual edit",
    `document.querySelector('.html-visual-editor .ProseMirror a')?.textContent === 'Edited link label'`,
  );
  evidence.textLink = await evaluateJson(
    cdp,
    "visual text/link result",
    `({ body: document.querySelector('.html-visual-editor .ProseMirror')?.textContent?.includes('Edited body text'), link: document.querySelector('.html-visual-editor .ProseMirror a')?.textContent, href: document.querySelector('.html-visual-editor .ProseMirror a')?.getAttribute('href') })`,
  );

  const safePaste = await evaluateJson(
    cdp,
    "safe image clipboard paste",
    `(() => { const pm = document.querySelector('.html-visual-editor .ProseMirror'); if (!pm) return { ok: false, reason: 'missing editor' }; pm.focus(); const dt = new DataTransfer(); dt.setData('text/html', '<img alt="pasted safe" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=">'); const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); pm.dispatchEvent(event); return { ok: true, defaultPrevented: event.defaultPrevented }; })()`,
  );
  await waitFor(
    cdp,
    "safe image paste inserted",
    `!!document.querySelector('.html-visual-editor .ProseMirror img[alt="pasted safe"]')`,
  );
  const beforeUnsafe = await evaluate(
    cdp,
    "unsafe clipboard baseline",
    `document.querySelector('.html-visual-editor .ProseMirror')?.textContent ?? ''`,
  );
  const unsafePaste = await evaluateJson(
    cdp,
    "unsafe clipboard paste",
    `(() => { const pm = document.querySelector('.html-visual-editor .ProseMirror'); const dt = new DataTransfer(); dt.setData('text/html', '<script>alert(1)</script><iframe src="javascript:alert(2)"></iframe>'); const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); pm?.dispatchEvent(event); return { defaultPrevented: event.defaultPrevented, text: pm?.textContent ?? '', scripts: pm?.querySelectorAll('script,iframe').length ?? 0 }; })()`,
  );
  await sleep(150);
  evidence.clipboard = { safePaste, unsafePaste, unchangedText: beforeUnsafe === unsafePaste.text };
  evidence.screenshots.push(await screenshot(cdp, outDir, "viewright-h3-html-visual-edited.png"));

  await evaluate(
    cdp,
    "open source for fidelity",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "source fidelity editor", "!!document.querySelector('.cm-editor')");
  const sourceText = await evaluate(
    cdp,
    "read source fidelity",
    "document.querySelector('.cm-content')?.textContent ?? ''",
  );
  evidence.textLink.source = {
    body: sourceText.includes("Edited body text"),
    link: sourceText.includes("Edited link label"),
    href: sourceText.includes("https://example.com/untouched"),
    raw: sourceText.includes('data-state="updated"'),
    safeImage: sourceText.includes('alt="pasted safe"'),
  };
  evidence.screenshots.push(await screenshot(cdp, outDir, "viewright-h3-html-source-fidelity.png"));
  await evaluate(
    cdp,
    "close source before safe mode",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "visual restored",
    `!!document.querySelector('[data-testid="html-visual-editor"]')`,
  );

  await evaluate(
    cdp,
    "exit visual to Safe",
    `document.querySelector('button[role="switch"][aria-label*="Scripts on"]')?.click()`,
  );
  await waitFor(
    cdp,
    "Safe preview after Visual exit",
    `!!document.querySelector('iframe[title="HTML preview"]') && !document.querySelector('[data-testid="html-visual-editor"]')`,
  );
  evidence.safeMode.exit = true;
  evidence.screenshots.push(await screenshot(cdp, outDir, "viewright-h3-html-safe-after-exit.png"));
  await enterVisualFromPreview(cdp, "HTML preview");
  evidence.safeMode.doubleClickEntry = true;
  await evaluate(
    cdp,
    "exit Visual to Interactive",
    `document.querySelector('button[role="switch"][aria-label*="Scripts off"]')?.click()`,
  );
  await waitFor(
    cdp,
    "Interactive after Visual exit",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]') && !document.querySelector('[data-testid="html-visual-editor"]')`,
  );
  evidence.safeMode.interactiveExit = true;
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-interactive-after-exit.png"),
  );
  console.log(JSON.stringify({ status: "ok", ...evidence }, null, 2));
} finally {
  cdp?.close();
  if (!browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
  rmSync(profileDir, { recursive: true, force: true });
}
