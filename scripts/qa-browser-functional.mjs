#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";

const ROOT = process.cwd();
const OUT_DIR = resolve(".gstack/qa-reports/screenshots");
const LOG_DIR = resolve(".cache/qa-functional");
const WIDTH = 900;
const HEIGHT = 900;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function getFreePort() {
  const result = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "$l=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Parse('127.0.0.1'),0);$l.Start();$p=([System.Net.IPEndPoint]$l.LocalEndpoint).Port;$l.Stop();$p",
    ],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.status !== 0) fail(result.stderr || "Unable to find a free loopback port.");
  return Number.parseInt(result.stdout.trim(), 10);
}

function findBrowser() {
  const candidates =
    process.platform === "win32"
      ? [
          `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ]
      : ["google-chrome", "chromium", "microsoft-edge"];
  const found = candidates.find((candidate) => candidate && (process.platform !== "win32" || existsSync(candidate)));
  if (!found) fail("No Chrome/Edge executable found for browser functional QA.");
  return found;
}

async function waitForHttp(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const remaining = Math.max(1_000, deadline - Date.now());
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(30_000, remaining)) });
      if (response.ok) return;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForPage(debugPort) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const pages = await response.json();
      const page = pages.find((entry) => entry.type === "page" && entry.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error("Timed out waiting for Chrome DevTools Protocol page.");
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl, { perMessageDeflate: false });
  let id = 0;
  const pending = new Map();
  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString());
    if (!msg.id || !pending.has(msg.id)) return;
    const request = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) request.reject(new Error(`${request.method}: ${JSON.stringify(msg.error)}`));
    else request.resolve(msg.result);
  });
  return new Promise((resolvePromise, rejectPromise) => {
    ws.on("open", () =>
      resolvePromise({
        send(method, params = {}) {
          const callId = ++id;
          ws.send(JSON.stringify({ id: callId, method, params }));
          return new Promise((resolve, reject) => pending.set(callId, { resolve, reject, method }));
        },
        close() {
          ws.terminate();
        },
      }),
    );
    ws.on("error", rejectPromise);
  });
}

async function evaluate(cdp, label, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(`${label}: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`);
  }
  return result.result.value;
}

async function evaluateJson(cdp, label, expression) {
  return JSON.parse(await evaluate(cdp, label, `JSON.stringify(${expression})`));
}

async function waitFor(cdp, label, expression, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(cdp, label, expression)) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function key(cdp, keyName, code, virtualKey, modifiers = 0) {
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: keyName,
    code,
    windowsVirtualKeyCode: virtualKey,
    nativeVirtualKeyCode: virtualKey,
    modifiers,
  });
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: keyName,
    code,
    windowsVirtualKeyCode: virtualKey,
    nativeVirtualKeyCode: virtualKey,
    modifiers,
  });
}

async function mouseMove(cdp, x, y) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
}

async function mouseClick(cdp, x, y) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

async function screenshot(cdp, name) {
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const out = join(OUT_DIR, name);
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  return out;
}

async function collapsedCloseRect(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => { const b = document.querySelector('.vr-collapsed-tab-close'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: b.getAttribute('aria-label') }; })()`,
  );
}

async function collapsedTabState(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, closeLabel: document.querySelector('.vr-collapsed-tab-close')?.getAttribute('aria-label') || null }))()`,
  );
}

function stopProcessTreeByProfile(profileDir) {
  if (process.platform !== "win32") return;
  const escaped = profileDir.replace(/'/g, "''");
  spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `$needle='${escaped}'; Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { ($_.Name -like 'chrome*' -or $_.Name -like 'msedge*') -and $_.CommandLine -like "*$needle*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ],
    { windowsHide: true },
  );
}

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

const appPort = getFreePort();
const debugPort = getFreePort();
const profileDir = resolve(`.cache/qa-cdp-profile-${debugPort}`);
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });

const build = spawnSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], {
  cwd: ROOT,
  env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
  stdio: "inherit",
  windowsHide: true,
});
if (build.status !== 0) fail(`Vite QA build failed with exit code ${build.status ?? 1}.`);

const vite = spawn(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(appPort), "--strictPort"], {
  cwd: ROOT,
  env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
const viteOut = [];
const viteErr = [];
vite.stdout.on("data", (chunk) => viteOut.push(chunk));
vite.stderr.on("data", (chunk) => viteErr.push(chunk));

let browser = null;
try {
  const appUrl = `http://127.0.0.1:${appPort}/?qa=1&doc=md`;
  await waitForHttp(appUrl);

  browser = spawn(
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
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true },
  );
  browser.unref?.();

  const page = await waitForPage(debugPort);
  const cdp = await connect(page.webSocketDebuggerUrl);
  try {
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const routeChecks = [
      ["md", "source-notes", "viewright-functional-md.png"],
      ["txt", "scratch", "viewright-functional-txt.png"],
      ["html", "local-preview", "viewright-functional-html.png"],
      ["image", "sample", "viewright-functional-image.png"],
    ];
    const routeResults = [];
    for (const [doc, expectedTitle, shotName] of routeChecks) {
      await cdp.send("Page.navigate", { url: `http://127.0.0.1:${appPort}/?qa=1&doc=${doc}` });
      await waitFor(cdp, `${doc} app mounted`, "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5");
      await waitFor(cdp, `${doc} tab opened`, `document.body.innerText.includes(${JSON.stringify(expectedTitle)})`);
      const frame = await evaluateJson(
        cdp,
        `${doc} frame`,
        `(() => {
          const plane = document.querySelector('[data-vr-content-plane]');
          const before = plane ? getComputedStyle(plane, '::before') : null;
          return {
            planeClass: String(plane?.getAttribute('class') ?? ''),
            cornerBackground: before ? before.backgroundImage : '',
            bootVisible: !!document.querySelector('#vr-boot'),
          };
        })()`,
      );
      // The curved corner is a painted ::before overlay, not a border-radius clip.
      if (!frame.planeClass.includes("overflow-hidden") || !frame.cornerBackground.includes("radial-gradient")) {
        throw new Error(`${doc} route lost the curved content frame: class=${frame.planeClass} background=${frame.cornerBackground}`);
      }
      if (frame.bootVisible) throw new Error(`${doc} route still shows boot screen after app readiness.`);
      if (doc === "md") {
        await waitFor(
          cdp,
          "md hybrid prose visible",
          `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            return !!editor && editor.textContent.includes("Source editor QA") && editor.textContent.includes("This markdown file exists only in browser QA mode.");
          })()`,
        );
        const mdVisual = await evaluateJson(
          cdp,
          "md hybrid visual style",
          `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const heading = editor?.querySelector("h1");
            const style = heading ? getComputedStyle(heading) : null;
            return {
              text: heading?.textContent || "",
              color: style?.color || "",
              display: style?.display || "",
            };
          })()`,
        );
        if (mdVisual.text !== "Source editor QA" || mdVisual.color === "rgba(0, 0, 0, 0)" || mdVisual.display === "none") {
          throw new Error(`Markdown Hybrid prose is not visibly styled: ${JSON.stringify(mdVisual)}`);
        }
      }
      routeResults.push({ doc, expectedTitle, screenshot: await screenshot(cdp, shotName) });
    }

    await cdp.send("Page.navigate", { url: appUrl });
    await waitFor(cdp, "md app mounted for close-X", "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5");
    for (let i = 0; i < 4; i++) {
      await key(cdp, "n", "KeyN", 78, 2);
      await sleep(350);
    }
    await waitFor(cdp, "five tabs created", "document.querySelectorAll('[data-vr-tab-path]').length >= 5");
    await key(cdp, "e", "KeyE", 69, 2);
    await waitFor(cdp, "sidebar collapsed", "!!(document.querySelector('aside.w-10') || document.querySelector('[title=\"Show sidebar\"]'))");
    await sleep(500);

    const beforeClose = await evaluateJson(
      cdp,
      "close-X before",
      `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, activePath: document.querySelector('[data-vr-tab-path].vr-collapsed-tab-fuse')?.dataset.vrTabPath || null }))()`,
    );
    const focusRoute = await evaluateJson(
      cdp,
      "close-X focus target",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        if (!(el instanceof HTMLButtonElement)) return { ok: false, reason: "missing tab" };
        el.focus();
        return { ok: true, label: el.getAttribute("aria-label") || el.getAttribute("title") || null };
      })()`,
    );
    if (!focusRoute.ok) throw new Error(`Collapsed close-X focus setup failed: ${JSON.stringify(focusRoute)}`);
    await waitFor(cdp, "focus close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await key(cdp, "Tab", "Tab", 9);
    const focusCloseState = await evaluateJson(
      cdp,
      "close-X focus state",
      `(() => {
        const close = document.querySelector('.vr-collapsed-tab-close');
        const active = document.activeElement;
        return {
          closeFocused: !!close && active === close,
          activeLabel: active?.getAttribute?.("aria-label") || active?.getAttribute?.("title") || active?.textContent || null,
          closeLabel: close?.getAttribute("aria-label") || null
        };
      })()`,
    );
    if (!focusCloseState.closeFocused) {
      throw new Error(`Collapsed close-X did not receive keyboard focus: ${JSON.stringify(focusCloseState)}`);
    }
    await screenshot(cdp, "viewright-functional-close-x-focus.png");
    await key(cdp, "Tab", "Tab", 9, 8);
    const focusReturnState = await evaluateJson(
      cdp,
      "close-X focus return",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        return {
          returnedToTab: !!el && document.activeElement === el,
          activeLabel: document.activeElement?.getAttribute?.("aria-label") || document.activeElement?.getAttribute?.("title") || document.activeElement?.textContent || null
        };
      })()`,
    );
    if (!focusReturnState.returnedToTab) {
      throw new Error(`Collapsed close-X Shift+Tab did not return focus to the tab: ${JSON.stringify(focusReturnState)}`);
    }

    const target = await evaluateJson(
      cdp,
      "close-X target",
      `(() => { const tabs = [...document.querySelectorAll('[data-vr-tab-path]')]; const el = tabs[1]; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseMove(cdp, target.x, target.y);
    await waitFor(cdp, "close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await screenshot(cdp, "viewright-functional-close-x-before.png");
    const close1 = await collapsedCloseRect(cdp, "close-X first rect");
    await mouseClick(cdp, close1.x, close1.y);
    await sleep(800);
    const afterFirst = await collapsedTabState(cdp, "close-X after first");
    const afterFirstActive = await evaluateJson(
      cdp,
      "active path after inactive close",
      `(() => ({ activePath: document.querySelector('[data-vr-tab-path].vr-collapsed-tab-fuse')?.dataset.vrTabPath || null }))()`,
    );
    if (afterFirst.count !== beforeClose.count - 1 || afterFirst.closeLabel || afterFirstActive.activePath !== beforeClose.activePath) {
      throw new Error(`Collapsed inactive close did not leave the active document alone: ${JSON.stringify({ beforeClose, afterFirst, afterFirstActive })}`);
    }
    await screenshot(cdp, "viewright-functional-close-x-after-first.png");
    const target2 = await evaluateJson(
      cdp,
      "close-X second target",
      `(() => { const tabs = [...document.querySelectorAll('[data-vr-tab-path]')]; const el = tabs[1]; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseMove(cdp, target2.x, target2.y);
    await waitFor(cdp, "second close-X appears after fresh hover", "!!document.querySelector('.vr-collapsed-tab-close')");
    const close2 = await collapsedCloseRect(cdp, "close-X second rect");
    await mouseClick(cdp, close2.x, close2.y);
    await sleep(800);
    const afterSecond = await collapsedTabState(cdp, "close-X after second");
    if (afterSecond.count !== beforeClose.count - 2 || afterSecond.closeLabel) {
      throw new Error(`Collapsed close-X second fresh hover did not close the next inactive tab cleanly: ${JSON.stringify({ beforeClose, afterFirst, afterSecond })}`);
    }
    await screenshot(cdp, "viewright-functional-close-x-after-second.png");

    const activeTarget = await evaluateJson(
      cdp,
      "active close-X target",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs.find((tab) => tab.classList.contains('vr-collapsed-tab-fuse')) || tabs.at(-1);
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`,
    );
    await mouseMove(cdp, activeTarget.x, activeTarget.y);
    await waitFor(cdp, "active tab close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await screenshot(cdp, "viewright-functional-close-x-active-before.png");
    const activeClose = await collapsedCloseRect(cdp, "active close-X rect");
    await mouseClick(cdp, activeClose.x, activeClose.y);
    await sleep(800);
    const afterActive = await collapsedTabState(cdp, "close-X after active tab");
    const emptyVisible = await evaluate(cdp, "empty state after active close", "document.body.innerText.includes('Open a document to read.')");
    if (afterActive.count !== afterSecond.count - 1 || afterActive.closeLabel || !emptyVisible) {
      throw new Error(`Collapsed close-X did not close the active tab: ${JSON.stringify({ afterSecond, activeTarget, afterActive })}`);
    }
    await screenshot(cdp, "viewright-functional-close-x-active-after.png");

    console.log(
      JSON.stringify(
        {
          status: "ok",
          routes: routeResults,
          collapsedClose: {
            beforeClose,
            focusRoute,
            focusCloseState,
            focusReturnState,
            afterFirst,
            afterSecond,
            afterActive,
            firstLabel: close1.label,
            secondLabel: close2.label,
            activeLabel: activeClose.label,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    cdp.close();
  }
} finally {
  writeFileSync(join(LOG_DIR, `vite-${appPort}.out.log`), Buffer.concat(viteOut));
  writeFileSync(join(LOG_DIR, `vite-${appPort}.err.log`), Buffer.concat(viteErr));
  if (browser && !browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
}
