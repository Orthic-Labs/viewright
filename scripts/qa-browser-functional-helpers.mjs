import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  QaBrowserSession,
  QaKeyboard,
  QaMouse,
  TimeoutError,
  connectCdp,
} from "@rightkit/qa";

// ViewRight's browser-QA helpers, as a thin adapter over @rightkit/qa 0.7.0 (QaPage, QaMouse, QaKeyboard). What stays
// local: app-specific paths and `fail`, the page-hang diagnostic and the old error texts, `waitForPage`, the helpers
// with no upstream counterpart (clearViewport, pageReload with ignoreCache, a keyTap with editing `commands`,
// getTargets, withFrameContext), and the shapes the importing scripts rely on.

// Leaving a page that holds many heavy tabs can take longer than 15 s on a busy machine (two full
// runs failed on it), so navigation gets 60 s by default.
const DEFAULT_TIMEOUT_MS = 15_000;
const NAVIGATE_TIMEOUT_MS = 60_000;
const HANG_PAUSE_MS = 5_000;
const HANG_PROBE_MS = 2_000;

/**
 * Root for a QA artifact folder. An explicit VIEWRIGHT_QA_ARTIFACT_DIR wins; inside a
 * `rustright storage run` the managed RIGHTKIT_RUN_ROOT holds it (RightKit storage governance);
 * otherwise the legacy repo-local default.
 */
export function qaArtifactDir(name = "qa-functional") {
  if (process.env.VIEWRIGHT_QA_ARTIFACT_DIR) return resolve(process.env.VIEWRIGHT_QA_ARTIFACT_DIR);
  if (process.env.RIGHTKIT_RUN_ROOT) return resolve(process.env.RIGHTKIT_RUN_ROOT, name);
  return resolve(".cache", name);
}

/** Screenshot folder: inside the artifact dir when managed/overridden, else the legacy report dir. */
export function qaScreenshotDir() {
  const dir =
    process.env.VIEWRIGHT_QA_ARTIFACT_DIR || process.env.RIGHTKIT_RUN_ROOT
      ? join(qaArtifactDir(), "screenshots")
      : resolve(".gstack/qa-reports/screenshots");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function fail(message) {
  console.error(message);
  process.exit(1);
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

// Per-connection state, keyed by the object `connect` returns: the raw CdpClient, the endpoint, the
// once-per-connection hang flag, and the lazily created page / mouse / keyboard.
const connections = new WeakMap();

function stateOf(cdp) {
  const state = connections.get(cdp);
  if (!state) throw new Error("Not a connection returned by connect().");
  return state;
}

// A call that never answers usually means the page's main thread is stuck. Ask the debugger where
// (it can pause a busy page), print the stack, resume. The caller then fails as before.
async function reportHang(client, method) {
  const callFrames = await new Promise((done) => {
    const off = setTimeout(() => {
      stop();
      done(null);
    }, HANG_PAUSE_MS);
    const stop = client.on("Debugger.paused", (params) => {
      clearTimeout(off);
      stop();
      done(params.callFrames ?? []);
    });
    // A stuck page may never answer these; the pause event is what matters.
    client.send("Debugger.enable", {}, undefined, HANG_PAUSE_MS).catch(() => {});
    client.send("Debugger.pause", {}, undefined, HANG_PAUSE_MS).catch(() => {});
  });
  console.log(
    JSON.stringify({
      event: "page_hang_stack",
      method,
      frames: callFrames
        ? callFrames.slice(0, 25).map((f) => ({
            fn: f.functionName,
            url: String(f.url ?? "")
              .split("/")
              .pop(),
            line: f.location?.lineNumber,
            col: f.location?.columnNumber,
          }))
        : "debugger did not pause within 5 s (page idle, or stuck in native code)",
    }),
  );
  client.send("Debugger.resume", {}, undefined, HANG_PAUSE_MS).catch(() => {});
}

// RightKit's CdpClient words its errors differently ("CDP: <message>", TimeoutError, "CDP socket
// closed"); callers and the docx corpus regexes know the old texts, so map them back.
async function sendCommand(
  state,
  method,
  params = {},
  sessionId,
  timeoutMs = method === "Page.navigate" ? NAVIGATE_TIMEOUT_MS : DEFAULT_TIMEOUT_MS,
) {
  try {
    return await state.client.send(method, params, sessionId, timeoutMs);
  } catch (error) {
    if (error instanceof TimeoutError) {
      if (!sessionId && !method.startsWith("Debugger.") && !state.hangReported) {
        state.hangReported = true;
        await reportHang(state.client, method);
      }
      throw new Error(`CDP timed out: ${method}`);
    }
    const text = error instanceof Error ? error.message : String(error);
    if (text.startsWith("CDP: ")) {
      throw new Error(`${method}: ${JSON.stringify({ message: text.slice(5) })}`);
    }
    if (/^CDP socket (closed|error)/.test(text)) throw new Error(`CDP disconnected: ${method}`);
    throw error;
  }
}

export function connect(wsUrl) {
  return connectCdp(wsUrl, { timeout: DEFAULT_TIMEOUT_MS }).then((client) => {
    const state = { client, wsUrl, hangReported: false, closed: false };
    const cdp = {
      send: (method, params, sessionId, timeoutMs) =>
        sendCommand(state, method, params, sessionId, timeoutMs),
      // Fires for the root and every flattened child session, as the old listener map did.
      on: (method, listener) => client.onAny(method, (params) => listener(params)),
      close() {
        state.closed = true;
        client.close();
        state.page?.then((page) => page.close()).catch(() => {});
      },
    };
    connections.set(cdp, state);
    return cdp;
  });
}

// evaluate / waitFor / screenshot live on RightKit's QaPage, which owns its own socket
// (connectPage). It is opened on first use, so scripts that only send raw commands (browserControl,
// the Fetch and Target flows) keep a single connection.
function pageOf(state) {
  if (state.closed) return Promise.reject(new Error("CDP disconnected: connection closed"));
  if (!/\/devtools\/page\//.test(state.wsUrl)) {
    return Promise.reject(new Error("This helper needs a page endpoint, not a browser endpoint."));
  }
  state.page ??= QaBrowserSession.connectPage(state.wsUrl, { timeout: DEFAULT_TIMEOUT_MS }).catch(
    (error) => {
      state.page = undefined;
      throw error;
    },
  );
  return state.page;
}

// A timeout out of the package no longer carries the hang stack. Probe once with a short raw
// command: a stuck page times out there, which prints the stack and fails with the old
// `CDP timed out` text; a healthy page answers and the original timeout is rethrown.
async function viaPage(cdp, run) {
  const state = stateOf(cdp);
  try {
    return await run(await pageOf(state));
  } catch (error) {
    if (!(error instanceof TimeoutError)) throw error;
    try {
      await sendCommand(state, "Runtime.evaluate", { expression: "1" }, undefined, HANG_PROBE_MS);
    } catch (probeError) {
      probeError.cause = error;
      throw probeError;
    }
    throw error;
  }
}

// The package prefixes a label only on evaluate; waits and frame waits keep the old "<label>: ..."
// text on page errors (timeouts already name the label).
function withLabel(label, promise) {
  return promise.catch((error) => {
    if (error instanceof Error && !(error instanceof TimeoutError)) {
      error.message = `${label}: ${error.message}`;
    }
    throw error;
  });
}

export function evaluate(cdp, label, expression) {
  return viaPage(cdp, (page) => page.evaluate(expression, { label }));
}

export async function evaluateJson(cdp, label, expression) {
  return JSON.parse(await evaluate(cdp, label, `JSON.stringify(${expression})`));
}

// Describes a node found a moment ago. A preview frame that reloads between the lookup and this
// call takes its node id with it; that is "not there yet", so the caller's own polling retries.
async function describeLiveNode(cdp, nodeId) {
  try {
    return await cdp.send("DOM.describeNode", { nodeId });
  } catch (error) {
    if (/Could not find node with given id/.test(String(error))) return { node: {} };
    throw error;
  }
}

// A labelled wait reduces every probe to a boolean inside the page, retries a probe that lands
// while the page navigates or reloads, and times out with `Timed out waiting for <label>`.
export function waitFor(cdp, label, expression, timeoutMs = 45_000) {
  return viaPage(cdp, (page) =>
    withLabel(label, page.waitForFunction(expression, { label, timeout: timeoutMs, pollMs: 250 })),
  );
}

export function waitForAnimationFrames(cdp, label, frameCount = 2) {
  return viaPage(cdp, (page) =>
    withLabel(label, page.waitForAnimationFrames(Math.max(1, Math.floor(frameCount)))),
  );
}

function keyboardOf(cdp) {
  const state = stateOf(cdp);
  state.keyboard ??= new QaKeyboard((method, params) => sendCommand(state, method, params));
  return state.keyboard;
}

function mouseOf(cdp) {
  const state = stateOf(cdp);
  state.mouse ??= new QaMouse((method, params) => sendCommand(state, method, params));
  return state.mouse;
}

export async function key(cdp, keyName, code, virtualKey, modifiers = 0) {
  await keyboardOf(cdp).tap({
    key: keyName,
    code,
    windowsVirtualKeyCode: virtualKey,
    modifiers,
  });
}

export async function mouseMove(cdp, x, y) {
  await mouseOf(cdp).move(x, y);
}

// `options` is QaMouse's: { button, clickCount, modifiers }. A right click here sends the same
// mousePressed/mouseReleased pair (with the buttons mask) the journeys used to dispatch by hand.
export async function mouseClick(cdp, x, y, options = {}) {
  await mouseOf(cdp).click(x, y, options);
}

// One mouseWheel event (QaMouse.wheel): at (x, y) when given, else at the tracked pointer position. `modifiers`
// is the CDP mask (Alt 1, Ctrl 2, Meta 4, Shift 8). Needs a non-zero delta. The pointer is tracked at (x, y)
// afterwards (QaMouse.wheel does that; the old raw event did not move it).
export async function mouseWheel(cdp, { deltaX = 0, deltaY = 0, x, y, modifiers = 0 } = {}) {
  await mouseOf(cdp).wheel({ deltaX, deltaY, x, y, modifiers });
}

// One Input.insertText command (QaKeyboard.insertText): no key events, a single `input` event in the page.
export async function insertText(cdp, text) {
  await keyboardOf(cdp).insertText(text);
}

// A pdf.js AnnotationEditorLayer drawing gesture (Ink) needs several intermediate `mouseMoved`
// events between press and release to accumulate a real multi-point path — a single move (or a
// plain click) never produces a stroke. The package holds the left button on every move.
export async function mouseDrag(cdp, points, { moveDelayMs = 20 } = {}) {
  await mouseOf(cdp).drag(points, { moveDelayMs });
}

export async function mouseDoubleClick(cdp, x, y) {
  await mouseOf(cdp).doubleClick(x, y);
}

// One key press with no text (keyDown then keyUp, same key/code/virtual key/modifiers). `commands`
// are Blink editing commands (for example ["selectAll"]) sent with the keyDown only.
// `options` is QaKeyboard.tap's: { key, code, windowsVirtualKeyCode, modifiers, commands }.
// QaKeyboard.tap (0.7.0) takes no `commands`, so only a call with editing commands is sent as raw
// Input.dispatchKeyEvent; a commandless tap goes through the owner's QaKeyboard.
export async function keyTap(cdp, { key, code, windowsVirtualKeyCode, modifiers = 0, commands } = {}) {
  if (!commands?.length) {
    await keyboardOf(cdp).tap({ key, code, windowsVirtualKeyCode, modifiers });
    return;
  }
  const state = stateOf(cdp);
  const event = { key, code, windowsVirtualKeyCode, modifiers };
  await sendCommand(state, "Input.dispatchKeyEvent", {
    type: "keyDown",
    ...event,
    ...(commands?.length ? { commands } : {}),
  });
  await sendCommand(state, "Input.dispatchKeyEvent", { type: "keyUp", ...event });
}

// Answers every JavaScript dialog the page opens (QaPage.onDialog). `handler({ type, message, defaultPrompt, url })`
// returns true/false (accept/dismiss), { accept, promptText }, or nothing (accept). QaPage.onDialog itself takes
// only the object form, so a boolean is mapped here. A handler that throws dismisses the dialog and is recorded in
// the page's console buffer. Resolves the unsubscribe function.
export async function onDialog(cdp, handler) {
  return viaPage(cdp, async (page) =>
    page.onDialog(async (dialog) => {
      const answer = await handler(dialog);
      return typeof answer === "boolean" ? { accept: answer } : answer;
    }),
  );
}

// Pauses requests whose URL matches `urlPattern` (QaPage.interceptRequests; one pattern per registration, since
// each registration enables the Fetch domain with its own pattern). `handler(request)` gets
// { requestId, url, method, headers, postData, resourceType } and returns (or resolves)
// { action: "fulfill", status, headers, body (string | Buffer) } | { action: "fail", reason } |
// { action: "continue", headers, postData } or nothing to continue. QaPage fails a request whose handler threw;
// here a handler error continues the request, as these journeys always did, and is logged. Resolves the async
// remover that stops the interception.
export function interceptRequests(cdp, handler, options = {}) {
  return viaPage(cdp, (page) =>
    page.interceptRequests(async (request) => {
      try {
        return await handler(request);
      } catch (error) {
        console.log(
          JSON.stringify({ event: "qa_intercept_handler_failed", url: request.url, message: String(error) }),
        );
        return { action: "continue" };
      }
    }, options),
  );
}

// Runs a script source in every new document (QaPage.evaluateOnNewDocument). Resolves an async remover.
export function evaluateOnNewDocument(cdp, source) {
  return viaPage(cdp, (page) => page.evaluateOnNewDocument(source));
}

// Heap and DOM-counter sample: { usedHeapBytes, totalHeapBytes, domNodes }; domNodes is null when the Memory
// domain does not answer. Pass { collectGarbage: true } to force a collection first. QaPage.heapUsage reads the
// heap; the collection and the DOM counters have no typed call and go through QaPage.send.
export async function sampleMemory(cdp, { collectGarbage = false } = {}) {
  return viaPage(cdp, async (page) => {
    if (collectGarbage) {
      await page.send("HeapProfiler.enable");
      await page.send("HeapProfiler.collectGarbage");
    }
    const { usedSize, totalSize } = await page.heapUsage();
    let domNodes = null;
    try {
      const { nodes } = await page.send("Memory.getDOMCounters");
      if (typeof nodes === "number") domNodes = nodes;
    } catch {
      // the Memory domain is optional evidence
    }
    return { usedHeapBytes: usedSize, totalHeapBytes: totalSize, domNodes };
  });
}

/**
 * Screenshots are audit-visual evidence only: captured solely with --visual or
 * VIEWRIGHT_QA_VISUAL=1 (`pnpm qa:visual:browser`). Default runs write no PNGs.
 */
const VISUAL_QA = process.argv.includes("--visual") || process.env.VIEWRIGHT_QA_VISUAL === "1";

/** Visual-gated screenshot: resolves to null (no file written) unless VISUAL_QA. */
export function shot(cdp, outDir, name) {
  return VISUAL_QA ? screenshot(cdp, outDir, name) : Promise.resolve(null);
}

export function screenshot(cdp, outDir, name) {
  const out = join(outDir, name);
  return viaPage(cdp, (page) => page.screenshot({ path: out, returnPath: true }));
}

// Navigation. The journeys fire Page.navigate / Page.reload and then wait on their own page
// conditions, so these keep that timing: they return when the command is accepted. Pass
// `waitUntil` ("load" | "domcontentloaded" | "networkidle0") to use QaPage.navigate, which also
// waits for the load. `ignoreCache` is a Page.reload parameter QaPage.reload does not take, so
// reload stays a command here.
export async function pageNavigate(cdp, url, options = {}) {
  if (options.waitUntil) {
    await viaPage(cdp, (page) => page.goto(url, options));
    return;
  }
  await sendCommand(stateOf(cdp), "Page.navigate", { url });
}

export async function pageReload(cdp, { ignoreCache = false } = {}) {
  await sendCommand(stateOf(cdp), "Page.reload", ignoreCache ? { ignoreCache: true } : {});
}

// Emulation and browser permissions, through QaPage.
export async function emulateViewport(cdp, width, height) {
  await viaPage(cdp, (page) => page.setViewport({ width, height }));
}

export async function clearViewport(cdp) {
  await sendCommand(stateOf(cdp), "Emulation.clearDeviceMetricsOverride");
}

// QaPage.grantPermissions: scoped to the page's browser context, optionally to `options.origin`.
export async function grantPermissions(cdp, permissions, options = {}) {
  await viaPage(cdp, (page) => page.grantPermissions(permissions, options));
}

/** Every CDP target (Target.getTargets), for evidence that a click opened no new target. */
export function getTargets(cdp) {
  return cdp.send("Target.getTargets");
}

// Runs `run` against the execution context of the iframe that `iframeSelector` matches right now.
// An out-of-process frame (a CDP iframe target whose id is the frame id) is attached for the call
// and detached after it; a same-process frame gets an isolated world named `worldName`. The frame
// is resolved on every call, so a rebuilt iframe never leaves a stale observer.
//
//   contextMissing: what to do when an attached target reports no default context:
//     "isolated"  fall back to an isolated world (default)
//     "skip"      return { found: false }
//     string | (frameId) => string   throw an Error with that message
//   contextWaitAttempts: 25 ms polls for that context after Runtime.enable (default none)
//
// Resolves { found: false } when the iframe or its frame id is not there yet, else
// { found: true, value } where value is what `run` returned. `run` receives
// { frameId, targetId, contextId, send(method, params) }; `send` targets that context and session.
export async function withFrameContext(cdp, iframeSelector, options, run) {
  const { worldName, contextMissing = "isolated", contextWaitAttempts = 0 } = options;
  const state = stateOf(cdp);
  const { root } = await sendCommand(state, "DOM.getDocument");
  const { nodeId } = await sendCommand(state, "DOM.querySelector", {
    nodeId: root.nodeId,
    selector: iframeSelector,
  });
  if (!nodeId) return { found: false };
  const { node } = await describeLiveNode(cdp, nodeId);
  const frameId = node.frameId;
  if (!frameId) return { found: false };
  const targets = await sendCommand(state, "Target.getTargets");
  const target = targets.targetInfos.find((t) => t.type === "iframe" && t.targetId === frameId);
  let contextId;
  let sessionId;
  try {
    if (target) {
      sessionId = (
        await sendCommand(state, "Target.attachToTarget", {
          targetId: target.targetId,
          flatten: true,
        })
      ).sessionId;
      const contexts = [];
      const stop = cdp.on("Runtime.executionContextCreated", ({ context }) => {
        if (context.auxData?.frameId === frameId && context.auxData?.isDefault)
          contexts.push(context);
      });
      try {
        await sendCommand(state, "Runtime.enable", {}, sessionId);
        for (let attempt = 0; attempt < contextWaitAttempts && !contexts.length; attempt += 1)
          await sleep(25);
        contextId = contexts.at(-1)?.id;
      } finally {
        stop();
      }
      if (!contextId && contextMissing === "skip") return { found: false };
      if (!contextId && contextMissing !== "isolated") {
        throw new Error(typeof contextMissing === "function" ? contextMissing(frameId) : contextMissing);
      }
    }
    if (!contextId) {
      contextId = (
        await sendCommand(state, "Page.createIsolatedWorld", { frameId, worldName })
      ).executionContextId;
    }
    const value = await run({
      frameId,
      targetId: target?.targetId,
      contextId,
      send: (method, params) => sendCommand(state, method, { ...params, contextId }, sessionId),
    });
    return { found: true, value };
  } finally {
    if (sessionId) await sendCommand(state, "Target.detachFromTarget", { sessionId });
  }
}
