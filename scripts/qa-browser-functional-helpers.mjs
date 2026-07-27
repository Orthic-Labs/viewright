import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";

export function fail(message) {
  console.error(message);
  process.exit(1);
}

export function getFreePort() {
  if (process.platform !== "win32") {
    const result = spawnSync(
      process.execPath,
      [
        "-e",
        "const server=require('node:net').createServer();server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>console.log(port))})",
      ],
      { encoding: "utf8", windowsHide: true },
    );
    if (result.status !== 0) fail(result.stderr || "Unable to find a free loopback port.");
    return Number.parseInt(result.stdout.trim(), 10);
  }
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

export function findBrowser() {
  const candidates =
    process.platform === "win32"
      ? [
          `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ]
      : process.platform === "darwin"
        ? [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
          ]
        : ["google-chrome", "chromium", "microsoft-edge"];
  const found = candidates.find((candidate) => {
    if (!candidate) return false;
    if (candidate.includes("/")) return existsSync(candidate);
    return spawnSync("which", [candidate], { stdio: "ignore" }).status === 0;
  });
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
      const page = pages.find((entry) => entry.type === "page" && entry.webSocketDebuggerUrl);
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
          return new Promise((resolve, reject) =>
            pending.set(callId, { resolve, reject, method }),
          );
        },
        close() {
          ws.terminate();
        },
      }),
    );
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
    if (await evaluate(cdp, label, expression)) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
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

export async function screenshot(cdp, outDir, name) {
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  const out = join(outDir, name);
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  return out;
}

export async function collapsedCloseRect(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => { const b = document.querySelector('.vr-collapsed-tab-close'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: b.getAttribute('aria-label') }; })()`,
  );
}

export async function collapsedTabState(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, closeLabel: document.querySelector('.vr-collapsed-tab-close')?.getAttribute('aria-label') || null }))()`,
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
