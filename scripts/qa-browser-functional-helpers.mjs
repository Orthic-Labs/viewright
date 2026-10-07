import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";

export function fail(message) {
  console.error(message);
  process.exit(1);
}

// Ask the OS for a free loopback port: bind port 0, read back what it assigned, release it. This
// used to shell out to PowerShell for the identical dance, which made every browser-QA harness
// Windows-only — on macOS it failed at the first line with "Unable to find a free loopback port",
// so the HTML acceptance run could not be exercised on the machine that builds the mac release.
// Callers use this at module scope, so it has to stay synchronous; `listen` is async, hence the
// short child process rather than an inline server.
export function getFreePort() {
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port));s.close();});",
    ],
    { encoding: "utf8", windowsHide: true },
  );
  const port = Number.parseInt((result.stdout ?? "").trim(), 10);
  if (result.status !== 0 || !Number.isInteger(port) || port <= 0) {
    fail(result.stderr || "Unable to find a free loopback port.");
  }
  return port;
}

export function findBrowser() {
  if (process.platform === "win32") {
    const candidates = [
      `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
    ];
    const found = candidates.find((candidate) => candidate && existsSync(candidate));
    if (!found) fail("No Chrome/Edge executable found for browser functional QA.");
    return found;
  }
  // macOS keeps the executable inside the .app bundle and nothing is on PATH under the Linux names,
  // so the previous unconditional "google-chrome" fell straight through to ENOENT at spawn time.
  if (process.platform === "darwin") {
    const candidates = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ];
    const found = candidates.find((candidate) => existsSync(candidate));
    if (!found) fail("No Chrome/Edge executable found for browser functional QA.");
    return found;
  }
  // Linux: resolve through PATH so a missing browser fails here with a clear message rather than as
  // an opaque spawn error later.
  const candidates = ["google-chrome", "chromium", "chromium-browser", "microsoft-edge"];
  const found = candidates.find(
    (candidate) => spawnSync("which", [candidate], { encoding: "utf8" }).status === 0,
  );
  if (!found) fail("No Chrome/Edge executable found for browser functional QA.");
  return found;
}

export async function waitForHttp(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const remaining = Math.max(1_000, deadline - Date.now());
      const response = await fetch(url, {
        signal: AbortSignal.timeout(Math.min(30_000, remaining)),
      });
      if (response.ok) return;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

export async function waitForPage(debugPort) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const pages = await response.json();
      const page = pages.find(
        (entry) =>
          entry.type === "page" && entry.webSocketDebuggerUrl && !entry.url.startsWith("chrome://"),
      );
      if (page) return page;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error("Timed out waiting for Chrome DevTools Protocol page.");
}

export function connect(wsUrl) {
  const ws = new WebSocket(wsUrl, { perMessageDeflate: false });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.method && listeners.has(msg.method)) {
      for (const listener of listeners.get(msg.method)) listener(msg.params ?? {});
    }
    if (!msg.id || !pending.has(msg.id)) return;
    const request = pending.get(msg.id);
    pending.delete(msg.id);
    clearTimeout(request.timer);
    if (msg.error) request.reject(new Error(`${request.method}: ${JSON.stringify(msg.error)}`));
    else request.resolve(msg.result);
  });
  return new Promise((resolvePromise, rejectPromise) => {
    ws.on("open", () =>
      resolvePromise({
        send(method, params = {}, sessionId) {
          const callId = ++id;
          ws.send(
            JSON.stringify({ id: callId, method, params, ...(sessionId ? { sessionId } : {}) }),
          );
          return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              pending.delete(callId);
              reject(new Error(`CDP timed out: ${method}`));
            }, 15_000);
            pending.set(callId, { resolve, reject, method, timer });
          });
        },
        on(method, listener) {
          const methodListeners = listeners.get(method) ?? new Set();
          methodListeners.add(listener);
          listeners.set(method, methodListeners);
          return () => methodListeners.delete(listener);
        },
        close() {
          ws.terminate();
        },
      }),
    );
    ws.on("close", () => {
      for (const request of pending.values()) {
        clearTimeout(request.timer);
        request.reject(new Error(`CDP disconnected: ${request.method}`));
      }
      pending.clear();
    });
    ws.on("error", rejectPromise);
  });
}

export async function evaluate(cdp, label, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      `${label}: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`,
    );
  }
  return result.result.value;
}

export async function evaluateJson(cdp, label, expression) {
  return JSON.parse(await evaluate(cdp, label, `JSON.stringify(${expression})`));
}

export async function waitFor(cdp, label, expression, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // A readiness probe may naturally return a DOM node (for example, querySelector(...) ||
    // fallback). CDP cannot serialize complex DOM reference chains with returnByValue enabled, so
    // reduce every probe to the boolean that waitFor actually needs inside the page.
    try {
      if (await evaluate(cdp, label, `Boolean(${expression})`)) return;
    } catch (error) {
      // A probe that lands while the page is navigating or reloading has no context to run in;
      // that is "not ready yet", not a failure. Anything else is a real error.
      if (!/navigated or closed|context was destroyed|Cannot find context/i.test(String(error))) {
        throw error;
      }
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

export async function waitForAnimationFrames(cdp, label, frameCount = 2) {
  await evaluate(
    cdp,
    label,
    `new Promise((resolve) => {
      let remaining = ${Math.max(1, Math.floor(frameCount))};
      const next = () => {
        remaining -= 1;
        if (remaining <= 0) resolve(true);
        else requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    })`,
  );
}

export async function key(cdp, keyName, code, virtualKey, modifiers = 0) {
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

export async function mouseMove(cdp, x, y) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
}

export async function mouseClick(cdp, x, y) {
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "left",
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    clickCount: 1,
  });
}

// A pdf.js AnnotationEditorLayer drawing gesture (Ink) needs several intermediate `mouseMoved`
// events between press and release to accumulate a real multi-point path — a single move (or a
// plain click) never produces a stroke. `buttons: 1` marks the left button as held on every move,
// matching what a real held-down drag reports.
export async function mouseDrag(cdp, points, { moveDelayMs = 20 } = {}) {
  if (points.length < 2) throw new Error("mouseDrag needs at least a start and end point.");
  const [start, ...rest] = points;
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: start.x,
    y: start.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  for (const point of rest) {
    await sleep(moveDelayMs);
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: point.x,
      y: point.y,
      button: "left",
      buttons: 1,
    });
  }
  const last = rest.at(-1);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: last.x,
    y: last.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

export async function mouseDoubleClick(cdp, x, y) {
  await mouseClick(cdp, x, y);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "left",
    clickCount: 2,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    clickCount: 2,
  });
}

export async function screenshot(cdp, outDir, name) {
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  const out = join(outDir, name);
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  return out;
}

/** Bounding-box centre (+ reveal size) of the Nth strip tab's own close control. */
export async function tabCloseRect(cdp, label, index) {
  return evaluateJson(
    cdp,
    label,
    `(() => { const t = [...document.querySelectorAll('[data-vr-tab-path]')][${index}]; const b = t?.querySelector('.vr-tab-x'); if (!b) return { x: 0, y: 0, w: 0, label: null }; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, label: b.getAttribute('aria-label') }; })()`,
  );
}

/** Strip state: open-tab count + the aria-selected tab's path. */
export async function tabStripState(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, activePath: document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath || null }))()`,
  );
}

export function stopProcessTreeByProfile(profileDir) {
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
