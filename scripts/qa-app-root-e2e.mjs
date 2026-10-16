import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import JSZip from "jszip";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate,
  evaluateJson,
  key,
  mouseClick,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// App-root / app-shell E2E journeys (lane L1-app-root).
//
// Two environments are used, both running the real shipped bundle in headless Chrome:
//  * Browser-QA fixtures (`?qa=1`) for everything the QA bridge already models.
//  * A fake native runtime (`installNative`): a tiny in-page implementation of the Tauri IPC
//    boundary (`window.__TAURI_INTERNALS__`) so native-only app lifecycle (OS-open, setup
//    replacement, session restore, watcher events, window reveal/sizing, broker release) can be
//    driven through the real application code. Assertions are made on what the user sees, what
//    reaches "disk" through the fake native layer, and window commands the app issues.

const ACTIVE = '[data-vr-pane-state="active"]';
const SETTINGS_KEY = "vr.settings.v1";
const TAB_SELECTED = '[data-vr-tab-path][aria-selected="true"]';
const DIRTY = `!!document.querySelector('${TAB_SELECTED} [data-vr-tab-dirty-indicator]')`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL_CONTRACT = JSON.parse(
  readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"),
);
const currentReceipt = (extra = {}) => ({
  legalAcceptanceVersion: LEGAL_CONTRACT.acceptanceVersion,
  legalAcceptedAt: "2026-07-17T09:00:00.000Z",
  legalEligibilityBasis: "individual",
  legalMaterialSha256: LEGAL_CONTRACT.materialSha256,
  ...extra,
});

const liveServers = new Set();

/** A throwaway loopback preview server (a real http origin the web tab can frame). Servers stay up
 * until the journey has navigated away (see `withNative`), because a web tab reloads its frame. */
async function startPreviewServer() {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end("<!doctype html><title>Preview</title><h1>Loopback preview</h1>");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  liveServers.add(server);
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}/`, port, close: async () => {} };
}

async function closeLiveServers() {
  for (const server of liveServers)
    await new Promise((done) => {
      server.closeAllConnections?.();
      server.close(done);
    });
  liveServers.clear();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// ---------------------------------------------------------------------------------------------
// Fake native runtime (shared host, see qa-native-host.mjs)
// ---------------------------------------------------------------------------------------------

/** Attach the shared fake native host with the app-shell defaults. `seedSettings` is the stored
 * settings blob seeded on `launch()` (null removes it, undefined leaves it alone). */
function installNative(cdp, config = {}, seedSettings) {
  return installNativeHost(cdp, {
    savePath: "/test/saved.txt",
    gateFrames: true,
    trace: true,
    autoAcceptDialogs: true,
    ...config,
    localStorage: seedSettings === undefined ? {} : { [SETTINGS_KEY]: seedSettings },
  });
}

async function withSavedSettings(cdp, body) {
  const original = await evaluateJson(
    cdp,
    "capture settings",
    `localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`,
  );
  try {
    return await body();
  } finally {
    await evaluate(
      cdp,
      "restore settings",
      original === null
        ? `localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)})`
        : `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(original)})`,
    ).catch(() => {});
  }
}

/** Run a body against a fresh fake native runtime and always restore the shared browser state. */
async function withNative(cdp, navigate, config, seedSettings, body) {
  await navigate("txt");
  return withSavedSettings(cdp, async () => {
    const native = await installNative(cdp, config, seedSettings);
    try {
      return await body(native);
    } catch (error) {
      const snapshot = await native
        .get(
          "({order:n.order.slice(-40),window:n.windowCalls.filter(c=>c.cmd!=='show').slice(-12),unknown:n.unknown,trace:n.trace.slice(-12),calls:n.calls.map(c=>c.cmd).slice(-30)})",
        )
        .catch(() => null);
      const page = await evaluateJson(
        cdp,
        "failure page",
        `({src:${sourceText},tab:document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath,pane:(document.querySelector('${ACTIVE}')?.innerText||'').slice(0,300),cm:[...document.querySelectorAll('.cm-content')].map(e=>({t:e.innerText.slice(0,80),w:e.getBoundingClientRect().width,p:e.closest('[data-vr-document-path]')?.dataset.vrDocumentPath})),states:[...document.querySelectorAll('[data-vr-document-path]')].map(e=>e.dataset.vrDocumentPath+':'+e.dataset.vrPaneState+':'+e.dataset.vrRouterState).slice(-14)})`,
      ).catch(() => null);
      console.log(JSON.stringify({ event: "native_failure_page", page }));
      console.log(JSON.stringify({ event: "native_failure_snapshot", snapshot }));
      throw error;
    } finally {
      await native.dispose();
      await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()").catch(
        () => {},
      );
      // Leave a clean QA page behind for the next journey in the same browser.
      await navigate("txt");
      await closeLiveServers();
    }
  });
}

const tabPaths = (cdp) =>
  evaluateJson(
    cdp,
    "open tab paths",
    `[...document.querySelectorAll('[data-vr-tab-path]')].map(t=>t.dataset.vrTabPath)`,
  );
const activeTab = (cdp) =>
  evaluateJson(
    cdp,
    "active tab",
    `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath ?? null`,
  );
const sourceText = `(()=>{const el=[...document.querySelectorAll('${ACTIVE} .cm-content')].find(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});return el?[...el.querySelectorAll('.cm-line')].map(e=>e.textContent).join(String.fromCharCode(10)):null;})()`;

// ---------------------------------------------------------------------------------------------
// Legal gate (browser QA with the explicit qaLegal switch)
// ---------------------------------------------------------------------------------------------

async function openQaGate(cdp, navigate, receipt) {
  await navigate("txt");
  await evaluate(
    cdp,
    "seed gate settings",
    receipt === null
      ? `localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)})`
      : `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(JSON.stringify(receipt))})`,
  );
  const url = await evaluateJson(
    cdp,
    "gate url",
    `(()=>{const u=new URL(location.href);u.searchParams.set("qa","1");u.searchParams.set("qaLegal","1");u.searchParams.set("doc","txt");return u.toString();})()`,
  );
  await cdp.send("Page.navigate", { url });
  await waitFor(
    cdp,
    "gate or workspace mounted",
    `!!document.querySelector('.rk-legal-gate')||!!document.querySelector('[data-vr-content-plane]')`,
  );
  await waitFor(cdp, "page settled", `document.readyState==='complete'`);
}

const gateState = (cdp) =>
  evaluateJson(
    cdp,
    "gate state",
    `(()=>{const g=document.querySelector('.rk-legal-gate');const agree=g&&[...g.querySelectorAll('button')].find(b=>b.textContent.includes('Agree'));return {gate:!!g,workspace:!!document.querySelector('[data-vr-content-plane]'),checked:g?.querySelector('input[type=checkbox]')?.checked,agreeDisabled:agree?.disabled,text:g?.innerText??'',links:[...(g?.querySelectorAll('a')??[])].map(a=>({name:a.textContent.trim(),href:a.getAttribute('href')}))}})()`,
  );
const storedSettings = (cdp) =>
  evaluateJson(
    cdp,
    "stored settings",
    `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}")`,
  );

async function acceptGate(cdp, basis) {
  const ui = workflowActions(cdp);
  await ui.click(`.rk-legal-gate input[type="radio"][value="${basis}"]`);
  await ui.click('.rk-legal-gate input[type="checkbox"]');
  await ui.button("Agree & continue", ".rk-legal-gate");
}

export async function runAppRootGate(cdp, navigate) {
  const receipts = {};
  await withSavedSettings(cdp, async () => {
    // Missing acceptance: the gate replaces the workspace; boxes start unticked & Agree disabled.
    await openQaGate(cdp, navigate, null);
    let gate = await gateState(cdp);
    assert(
      gate.gate && !gate.workspace,
      `gate must replace the app shell: ${JSON.stringify(gate)}`,
    );
    assert(gate.checked === false, "agreement checkbox starts unticked");
    assert(gate.agreeDisabled === true, "Agree starts disabled");
    assert(
      /works on the documents already on your disk/i.test(gate.text),
      "ViewRight trust line is shown",
    );
    const product = gate.links.find((l) => /product schedule/i.test(l.name));
    const privacy = gate.links.find((l) => /privacy notice/i.test(l.name));
    assert(
      product?.href === "https://viewright.cc/legal/product-schedule/",
      `product schedule link ${JSON.stringify(product)}`,
    );
    assert(
      privacy?.href === "https://viewright.cc/privacy/",
      `privacy link comes from the manifest, not a /legal/<slug>/ pattern: ${JSON.stringify(privacy)}`,
    );
    assert(!/terms below have changed/i.test(gate.text), "first run is not a re-acceptance");
    // Ticking only the box (no basis) keeps Agree disabled.
    const ui = workflowActions(cdp);
    await ui.click('.rk-legal-gate input[type="checkbox"]');
    assert((await gateState(cdp)).agreeDisabled === true, "Agree needs an eligibility basis too");
    // Quit outside a native window must not record any acceptance.
    await ui.button("Quit", ".rk-legal-gate");
    await sleep(300);
    const afterQuit = await storedSettings(cdp);
    assert(!afterQuit.legalAcceptanceVersion, "Quit must not persist an acceptance");
    assert((await gateState(cdp)).gate, "Quit leaves the gate up (no workspace)");
    receipts.firstRun = { links: gate.links.length };

    // Organization basis flows through to the persisted receipt and swaps in the workspace.
    await openQaGate(cdp, navigate, null);
    await acceptGate(cdp, "enterprise");
    await waitFor(
      cdp,
      "workspace after agree",
      `!!document.querySelector('[data-vr-content-plane]')`,
    );
    let stored = await storedSettings(cdp);
    assert(stored.legalEligibilityBasis === "enterprise", `basis ${stored.legalEligibilityBasis}`);
    assert(stored.legalAcceptanceVersion === LEGAL_CONTRACT.acceptanceVersion, "version persisted");
    assert(stored.legalMaterialSha256 === LEGAL_CONTRACT.materialSha256, "material hash persisted");
    assert(
      new Date(stored.legalAcceptedAt).toISOString() === stored.legalAcceptedAt,
      "canonical ISO timestamp",
    );
    assert(!(await gateState(cdp)).gate, "gate is gone after agreeing");
    receipts.enterprise = stored.legalEligibilityBasis;

    // Individual basis.
    await openQaGate(cdp, navigate, null);
    await acceptGate(cdp, "individual");
    await waitFor(
      cdp,
      "workspace after agree",
      `!!document.querySelector('[data-vr-content-plane]')`,
    );
    stored = await storedSettings(cdp);
    assert(stored.legalEligibilityBasis === "individual", `basis ${stored.legalEligibilityBasis}`);
    receipts.individual = stored.legalEligibilityBasis;

    // A stale prior receipt re-prompts with the re-acceptance headline.
    await openQaGate(cdp, navigate, {
      legalAcceptanceVersion: "viewright-2020-01-01-v1",
      legalAcceptedAt: "2020-01-01T00:00:00.000Z",
      legalEligibilityBasis: "individual",
      legalMaterialSha256: "stale-hash",
    });
    gate = await gateState(cdp);
    assert(gate.gate && !gate.workspace, "stale receipt blocks the workspace");
    assert(/terms below have changed/i.test(gate.text), "re-acceptance headline shown");
    receipts.stale = true;

    // A current receipt is not re-prompted.
    await openQaGate(cdp, navigate, currentReceipt());
    gate = await gateState(cdp);
    assert(
      !gate.gate && gate.workspace,
      `current receipt must skip the gate: ${JSON.stringify(gate)}`,
    );
    receipts.current = true;
  });

  // Browser QA without the explicit switch skips the gate even with acceptance missing.
  await withSavedSettings(cdp, async () => {
    await navigate("txt");
    await evaluate(
      cdp,
      "clear receipt",
      `localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)})`,
    );
    await navigate("md");
    await waitFor(cdp, "qa workspace", `!!document.querySelector('${ACTIVE}')`);
    const gate = await gateState(cdp);
    assert(!gate.gate && gate.workspace, "QA mode bypasses the legal gate by default");
    receipts.qaBypass = true;
  });
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Native window management + reveal (fake native runtime)
// ---------------------------------------------------------------------------------------------

export async function runAppRootNativeWindow(cdp, navigate) {
  const receipts = {};
  // 1+2. First run: fixed 960x560 gate is prepared before reveal; Agree restores the workspace
  //      controls, maximizes, persists the receipt, and only then swaps in the app.
  await withNative(cdp, navigate, {}, null, async (native) => {
    await native.launch();
    await waitFor(cdp, "gate", `!!document.querySelector('.rk-legal-gate')`);
    await native.wait("gate revealed", `n.windowCalls.some(c=>c.cmd==='show')`);
    const calls = await native.get("n.windowCalls");
    const names = calls.map((c) => c.cmd);
    const firstShow = names.indexOf("show");
    const prep = (name, predicate = () => true) => {
      const index = calls.findIndex((c) => c.cmd === name && predicate(c));
      assert(index >= 0, `gate prep missing ${name}: ${names.join(",")}`);
      assert(index < firstShow, `${name} must happen before the window is revealed`);
      return index;
    };
    prep("set_fullscreen", (c) => c.args?.value === false);
    const unmaximize = prep("unmaximize");
    const resizable = prep("set_resizable", (c) => c.args?.value === false);
    prep("set_maximizable", (c) => c.args?.value === false);
    const size = prep(
      "set_size",
      (c) => /960/.test(JSON.stringify(c.args)) && /560/.test(JSON.stringify(c.args)),
    );
    prep("center");
    assert(
      unmaximize < size && resizable < size,
      "gate unmaximizes & locks resizing before sizing",
    );
    assert(
      (await evaluateJson(
        cdp,
        "no workspace behind gate",
        `!!document.querySelector('[data-vr-content-plane]')`,
      )) === false,
      "gate must not mount the workspace",
    );
    receipts.gateWindow = names.slice(0, firstShow + 1);

    const before = (await native.get("n.windowCalls.length")) ?? 0;
    await acceptGate(cdp, "individual");
    await waitFor(
      cdp,
      "workspace after agree",
      `!!document.querySelector('[data-vr-content-plane]')`,
    );
    const after = (await native.get("n.windowCalls"))
      .slice(before)
      .map((c) => ({ cmd: c.cmd, value: c.args?.value }));
    const idx = (name, value) =>
      after.findIndex((c) => c.cmd === name && (value === undefined || c.value === value));
    assert(idx("set_fullscreen", false) >= 0, `fullscreen exit ${JSON.stringify(after)}`);
    assert(
      idx("set_resizable", true) >= 0 && idx("set_maximizable", true) >= 0,
      "controls restored",
    );
    assert(idx("maximize") >= 0, "workspace maximized");
    assert(
      idx("set_resizable", true) < idx("maximize") &&
        idx("set_maximizable", true) < idx("maximize"),
      "controls are restored before maximize",
    );
    const stored = await storedSettings(cdp);
    assert(stored.legalAcceptanceVersion === LEGAL_CONTRACT.acceptanceVersion, "receipt persisted");
    assert(stored.legalMaterialSha256 === LEGAL_CONTRACT.materialSha256, "hash persisted");
    assert(stored.legalEligibilityBasis === "individual", "basis persisted");
    receipts.agree = after.map((c) => c.cmd);
  });

  // 3. Quit destroys the window and persists nothing.
  await withNative(cdp, navigate, {}, null, async (native) => {
    await native.launch();
    await waitFor(cdp, "gate", `!!document.querySelector('.rk-legal-gate')`);
    await workflowActions(cdp).button("Quit", ".rk-legal-gate");
    await native.wait("window destroyed", `n.destroyed===1`);
    const stored = await storedSettings(cdp);
    assert(!stored.legalAcceptanceVersion, "Quit must not persist acceptance");
    assert((await native.get("n.destroyed")) === 1, "window destroyed exactly once");
    receipts.quit = true;
  });

  // 4. Current receipt: workspace prepared (controls restored + maximized) before the reveal.
  await withNative(cdp, navigate, {}, currentReceipt(), async (native) => {
    await native.launch();
    await waitFor(cdp, "workspace", `!!document.querySelector('[data-vr-content-plane]')`);
    await native.wait("revealed", `n.windowCalls.some(c=>c.cmd==='show')`);
    const names = (await native.get("n.windowCalls")).map((c) => c.cmd);
    const show = names.indexOf("show");
    const maximize = names.indexOf("maximize");
    assert(maximize >= 0 && maximize < show, `maximize before reveal: ${names.join(",")}`);
    assert(!(await gateState(cdp)).gate, "no gate for a current receipt");
    receipts.currentLaunch = names.slice(0, show + 1);
  });
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Window reveal background, resize diagnostics, event-listener teardown, viewer crash boundary
// ---------------------------------------------------------------------------------------------

const lastBackground = (native) =>
  native.get(
    `(()=>{const c=n.windowCalls.filter(c=>c.cmd==='set_background_color');return c.length?c[c.length-1].args.color:null})()`,
  );

export async function runAppReadyShowAndTeardown(cdp, navigate) {
  const receipts = {};
  const html =
    "<!doctype html><html><body style='background:#101010'><h1>Surface page</h1></body></html>";
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/surface.html"],
      files: { "/test/surface.html": html, "/test/notes.md": "# Notes body" },
      lastViews: { "/test/surface.html": "interactive", "/test/notes.md": "source" },
      failUnlistenEvents: ["viewright:open-url"],
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitFor(
        cdp,
        "html surface exposed",
        `!!document.querySelector('${ACTIVE} iframe[data-vr-html-surface]')`,
      );
      // Window background tracks the active reader surface; it is set before the window reveal.
      const calls = await native.get("n.windowCalls.map(c=>c.cmd)");
      assert(
        calls.indexOf("set_background_color") >= 0 &&
          calls.indexOf("set_background_color") < calls.indexOf("show"),
        `native surface is painted before reveal: ${calls.join(",")}`,
      );
      assert(
        (await native.get("n.windowCalls.filter(c=>c.cmd==='show').length")) >= 1,
        "window revealed",
      );
      const surface = await evaluateJson(
        cdp,
        "html surface colour",
        `document.querySelector('${ACTIVE} iframe[data-vr-html-surface]').dataset.vrHtmlSurface`,
      );
      const channels = surface.match(/[\d.]+/g).map(Number);
      await native.wait(
        "background follows html surface",
        `JSON.stringify((()=>{const c=n.windowCalls.filter(c=>c.cmd==='set_background_color');return c[c.length-1].args.color})())===${JSON.stringify(
          JSON.stringify([channels[0], channels[1], channels[2], 255]),
        )}`,
      );
      receipts.htmlSurface = { surface, background: await lastBackground(native) };

      // Resize diagnostics: one listener registered; a resize event is logged with its size.
      assert((await native.get("n.listenCount['tauri://resize']")) === 1, "single resize listener");
      await native.emit("tauri://resize", { width: 1920, height: 1080 });
      await waitFor(
        cdp,
        "resize perf logged",
        `window.vrDiagnostics().some(e=>e.kind==='perf'&&e.msg==='window:resize'&&e.detail.startsWith('1920x1080'))`,
      );

      // Switching the active pane to Markdown re-syncs the native surface to the reader colour.
      await native.wait("listeners registered", `(n.listenCount['viewright:open-url']||0)>=1`);
      // Queue the Markdown path for the next dialog and open it.
      await evaluate(cdp, "queue markdown", `window.__nativeHost.openQueue.push('/test/notes.md')`);
      await ui.shortcut("o");
      await waitFor(
        cdp,
        "markdown active",
        `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath==='/test/notes.md'`,
      );
      const reader = await evaluateJson(
        cdp,
        "reader surface",
        `getComputedStyle(document.documentElement).getPropertyValue('--reader-surface').trim()`,
      );
      await native.wait(
        "background follows reader surface",
        `JSON.stringify((()=>{const c=n.windowCalls.filter(c=>c.cmd==='set_background_color');return c[c.length-1].args.color})())===${JSON.stringify(JSON.stringify(reader))}`,
      );
      receipts.readerSurface = reader;

      // Listener teardown failures never surface: the app keeps handling bridge events.
      const attempts = await native.get("n.unregisterAttempts['viewright:open-url']||0");
      receipts.teardownAttempts = attempts;
      const preview = await startPreviewServer();
      try {
        await native.emit("viewright:open-url", preview.url);
        await waitFor(
          cdp,
          "open-url event opens a web tab after failing teardowns",
          `[...document.querySelectorAll('[data-vr-tab-path]')].some(t=>t.dataset.vrTabPath.includes('127.0.0.1:${preview.port}'))`,
        );
      } finally {
        await preview.close();
      }
      assert(attempts >= 1, "app tore down its open-url listener at least once during the journey");
    },
  );
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// App shell: OS-open, dialogs, Open URL, clipboard, web tabs, MRU close
// ---------------------------------------------------------------------------------------------

const withSource = (files, extra = {}) => ({
  files,
  lastViews: Object.fromEntries(Object.keys(files).map((p) => [p, "source"])),
  ...extra,
});

async function openUrlDialog(cdp, value) {
  const ui = workflowActions(cdp);
  await ui.button("New", "aside");
  await ui.button("Open URL…");
  await waitFor(
    cdp,
    "open url input",
    `!!document.querySelector('input[placeholder^="e.g. localhost"]')`,
  );
  await ui.replace('input[placeholder^="e.g. localhost"]', value);
  await ui.button("Open");
}

const waitActive = (cdp, path) =>
  waitFor(
    cdp,
    `active tab ${path}`,
    `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath===${JSON.stringify(path)}`,
  );
// Rendered text of the active pane, whether it is native DOM, a CodeMirror source view, or inside
// an HTML preview iframe's srcdoc.
const paneText = `(()=>{const pane=document.querySelector('${ACTIVE}');if(!pane)return '';return pane.innerText+' '+[...pane.querySelectorAll('iframe')].map(f=>f.srcdoc||'').join(' ');})()`;
const waitPaneText = (cdp, label, text) =>
  waitFor(cdp, label, `${paneText}.includes(${JSON.stringify(text)})`);
const waitSource = (cdp, label, text) =>
  waitFor(cdp, label, `${sourceText}===${JSON.stringify(text)}`);
const queueOpen = (cdp, ...paths) =>
  evaluate(
    cdp,
    "queue open dialog paths",
    `window.__nativeHost.openQueue.push(...${JSON.stringify(paths)})`,
  );

export async function runAppOpenRouting(cdp, navigate) {
  const receipts = {};
  const local = "D:/Claude/viewright/docs/readme.md";
  const ledger = "D:/Claude/damnedventures.com/mockups/option-a-verification-ledger.html";
  const quoted = "D:\\Claude\\viewright\\Welcome v2.html";
  const fixtures = withSource(
    {
      "/test/one.md": "# One body",
      "/test/two.txt": "Two body",
      "/test/three.html": "<h1>Three body</h1>",
      "/test/page.mdx": "# MDX body\n\nPlain text",
      [local]: "# Local",
      "/test/Linked file.html": "<h1>Local linked file</h1>",
      [ledger]: "<h1>Ledger</h1>",
      [quoted]: "<p>Welcome</p>",
    },
    { initialPaths: ["/test/one.md", "/test/two.txt", "/test/three.html"] },
  );
  await withNative(cdp, navigate, fixtures, currentReceipt(), async (native) => {
    const ui = workflowActions(cdp);
    await native.launch();
    // Every file supplied by the OS on cold launch opens, after the live listener is armed.
    await waitFor(
      cdp,
      "all OS-supplied files open as tabs",
      `['/test/one.md','/test/two.txt','/test/three.html'].every(p=>document.querySelector('[data-vr-tab-path="'+p+'"]'))`,
    );
    const order = await native.get("n.order");
    assert(
      order.indexOf("listen:open-file") >= 0 &&
        order.indexOf("listen:open-file") < order.indexOf("initial-path-drain"),
      `open-file listener must precede the startup drain: ${order.slice(0, 12)}`,
    );
    const reads = await native.get(
      "n.calls.filter(c=>c.cmd==='read_document').map(c=>c.args.path)",
    );
    for (const p of ["/test/one.md", "/test/two.txt", "/test/three.html"])
      assert(reads.includes(p), `OS-supplied ${p} was read`);
    receipts.coldLaunch = await tabPaths(cdp);

    // .mdx via the brokered dialog routes to the MDX viewer.
    await queueOpen(cdp, "/test/page.mdx");
    await ui.shortcut("o");
    await waitActive(cdp, "/test/page.mdx");
    await waitFor(
      cdp,
      "mdx routed to the MDX preview surface",
      `!!document.querySelector('${ACTIVE} iframe[title="MDX preview"]')`,
    );
    receipts.mdx = true;

    // Open URL dialog: a supported local path is brokered then opened.
    await openUrlDialog(cdp, local);
    await waitActive(cdp, local);
    await waitPaneText(cdp, "local path text", "Local");
    const linkOrder = await native.get("n.order");
    assert(
      linkOrder.indexOf(`link:${local}`) >= 0 &&
        linkOrder.indexOf(`link:${local}`) < linkOrder.indexOf(`read:${local}`),
      "open_linked_document grants before the read",
    );
    receipts.openUrlPath = true;

    // file:// URL resolves to the decoded local path.
    await openUrlDialog(cdp, "file:///test/Linked%20file.html");
    await waitActive(cdp, "/test/Linked file.html");
    await waitPaneText(cdp, "file url text", "Local linked file");
    assert(
      (await native.get("n.order")).includes("link:/test/Linked file.html"),
      "file URL brokered with its decoded path",
    );
    receipts.fileUrl = true;

    // Open from clipboard: plain and quoted local paths.
    await evaluate(
      cdp,
      "clipboard path",
      `window.__nativeHost.clipboard={kind:'text',text:${JSON.stringify(ledger)}};document.activeElement?.blur?.()`,
    );
    await ui.shortcut("v");
    await waitActive(cdp, ledger);
    await waitPaneText(cdp, "clipboard text", "Ledger");
    await evaluate(
      cdp,
      "clipboard quoted",
      `window.__nativeHost.clipboard={kind:'text',text:${JSON.stringify(`"${quoted}"`)}};document.activeElement?.blur?.()`,
    );
    await ui.shortcut("v");
    await waitActive(cdp, quoted);
    assert(
      (await native.get("n.order")).includes(`link:${quoted}`),
      "quoted path is unquoted and brokered",
    );
    receipts.clipboard = true;

    // Loopback URL: a virtual web tab with no file lifecycle calls.
    const preview = await startPreviewServer();
    try {
      const before = await native.get("n.calls.length");
      await openUrlDialog(cdp, `127.0.0.1:${preview.port}`);
      await waitFor(
        cdp,
        "web tab active",
        `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath.includes('127.0.0.1:${preview.port}')`,
      );
      const lifecycle = await native.get(
        `n.calls.slice(${before}).filter(c=>['read_document','watch_file','record_recent','open_linked_document','grant_known_file_token'].includes(c.cmd)&&JSON.stringify(c.args||{}).includes('127.0.0.1')).length`,
      );
      assert(lifecycle === 0, "web tab must not use file lifecycle calls");
      const watchedWeb = await native.get(
        `n.watched.flat().filter(p=>String(p).includes('127.0.0.1:${preview.port}')).length`,
      );
      assert(watchedWeb === 0, "web tab is never file-watched");
      receipts.loopback = true;

      // Background open-url-tab keeps the current doc active; foreground switches.
      await ui.click('[data-vr-tab-path="/test/one.md"]');
      await waitActive(cdp, "/test/one.md");
      const second = await startPreviewServer();
      try {
        await evaluate(
          cdp,
          "background url tab",
          `window.dispatchEvent(new CustomEvent('viewright:open-url-tab',{detail:{url:${JSON.stringify(second.url)},background:true}}))`,
        );
        await waitFor(
          cdp,
          "background web tab exists",
          `!!document.querySelector('[data-vr-tab-path*="127.0.0.1:${second.port}"]')`,
        );
        assert(
          (await activeTab(cdp)) === "/test/one.md",
          "background open keeps current doc active",
        );
        await evaluate(
          cdp,
          "foreground url tab",
          `window.dispatchEvent(new CustomEvent('viewright:open-url-tab',{detail:${JSON.stringify(second.url)}}))`,
        );
        await waitFor(
          cdp,
          "foreground switches to web tab",
          `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath.includes('127.0.0.1:${second.port}')`,
        );
        receipts.openUrlTab = true;
      } finally {
        await second.close();
      }
    } finally {
      await preview.close();
    }
  });

  // Closing the active tab returns to the most-recently-used tab, not home.
  await withNative(
    cdp,
    navigate,
    withSource({ "/test/a.md": "# A", "/test/b.md": "# B" }),
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitFor(cdp, "start page ready", `!!document.querySelector('[data-vr-content-plane]')`);
      await native.wait("app listeners armed", `(n.listenCount['open-file']||0)>=1`);
      await sleep(500);
      await queueOpen(cdp, "/test/a.md", "/test/b.md");
      await ui.shortcut("o");
      await waitActive(cdp, "/test/a.md");
      await ui.shortcut("o");
      await waitActive(cdp, "/test/b.md");
      await waitPaneText(cdp, "b text", "B");
      await ui.shortcut("w");
      await waitActive(cdp, "/test/a.md");
      await waitPaneText(cdp, "a text after MRU", "A");
      assert(
        !(await evaluateJson(
          cdp,
          "no empty home",
          `document.body.innerText.includes('Open a document to read.')`,
        )),
        "MRU close must not show the home state",
      );
      receipts.mru = true;
    },
  );

  // Folder paging: Next/Previous image and the arrow keys page the image's folder in place. The one
  // tab is reused for every image, and the position badge follows the folder.
  const folder = ["/test/pics/a.png", "/test/pics/b.png", "/test/pics/c.png"];
  const pagerBadge = `document.querySelector('${ACTIVE} .rk-iv-badge-center')?.textContent`;
  const pagedTo = (path, position) =>
    `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath===${JSON.stringify(path)}&&${pagerBadge}===${JSON.stringify(position)}`;
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: [folder[0]],
      files: Object.fromEntries(folder.map((p) => [p, ""])),
      binaries: Object.fromEntries(folder.map((p) => [p, `data:image/png;base64,${TINY_PNG}`])),
      commands: { list_sibling_images: `() => ${JSON.stringify(folder)}` },
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "first folder image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await waitFor(cdp, "folder position 1 of 3", pagedTo(folder[0], "1 / 3"));
      await waitFor(
        cdp,
        "Previous image disabled at folder start",
        `document.querySelector('${ACTIVE} button[aria-label="Previous image"]')?.disabled===true`,
      );
      await ui.click(`${ACTIVE} button[aria-label="Next image"]`);
      await waitFor(cdp, "Next pages to b.png", pagedTo(folder[1], "2 / 3"));
      assert(
        (await evaluateJson(
          cdp,
          "tab count after paging",
          `document.querySelectorAll('[data-vr-tab-path]').length`,
        )) === 1,
        "folder paging must reuse the one image tab",
      );
      await key(cdp, "ArrowRight", "ArrowRight", 39);
      await waitFor(cdp, "ArrowRight pages to c.png", pagedTo(folder[2], "3 / 3"));
      await waitFor(
        cdp,
        "Next image disabled at folder end",
        `document.querySelector('${ACTIVE} button[aria-label="Next image"]')?.disabled===true`,
      );
      await key(cdp, "ArrowLeft", "ArrowLeft", 37);
      await waitFor(cdp, "ArrowLeft pages back to b.png", pagedTo(folder[1], "2 / 3"));
      receipts.imageFolderPaging = true;
    },
  );
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Setup replacement + recovery
// ---------------------------------------------------------------------------------------------

const QA_PDF_URL = readFileSync(resolve(ROOT, "src/state/browserQa.ts"), "utf8").match(
  /"(data:application\/pdf;base64,[A-Za-z0-9+/=]+)"/,
)[1];
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
const WINDOWS = "?qaPlatform=windows";

async function waitAppReady(cdp, native) {
  await waitFor(cdp, "workspace mounted", `!!document.querySelector('[data-vr-content-plane]')`);
  await native.wait("app listeners armed", `(n.listenCount['prepare-setup']||0)>=1`);
  await sleep(400);
}

async function newDocxWithText(cdp, text) {
  const ui = workflowActions(cdp);
  await ui.button("New", "aside");
  await ui.button("New DOCX");
  await waitFor(
    cdp,
    "new DOCX painted",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages')`,
  );
  await sleep(800);
  const point = await evaluateJson(
    cdp,
    "DOCX page point",
    `(()=>{const r=document.querySelector('${ACTIVE} .paged-editor__pages').getBoundingClientRect();return {x:r.left+120,y:r.top+120}})()`,
  );
  await mouseClick(cdp, point.x, point.y);
  await cdp.send("Input.insertText", { text });
  await waitFor(cdp, "DOCX edit marks the tab dirty", DIRTY);
}

async function dirtyPdf(cdp, text) {
  const ui = workflowActions(cdp);
  await waitFor(cdp, "PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
  await ui.click('[aria-label="Add text"]');
  await waitFor(
    cdp,
    "PDF annotation layer ready",
    `document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width>40`,
  );
  const point = await evaluateJson(
    cdp,
    "PDF placement",
    `(()=>{const r=document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect();return {x:r.left+80,y:r.top+260};})()`,
  );
  await mouseClick(cdp, point.x, point.y);
  await waitFor(
    cdp,
    "PDF text draft",
    `!!document.querySelector('.freeTextEditor [contenteditable="true"]')`,
  );
  await cdp.send("Input.insertText", { text });
  await ui.click('[aria-label="Add text"]');
  await waitFor(cdp, "PDF annotation marks the tab dirty", DIRTY);
}

export async function runAppSetupRecovery(cdp, navigate) {
  const receipts = {};
  const emitSetup = async (native) => {
    await native.emit("prepare-setup", null);
  };

  // Dirty text: snapshot the committed + edited text, then close the window automatically.
  await withNative(
    cdp,
    navigate,
    { initialPaths: ["/test/note.txt"], files: { "/test/note.txt": "original" } },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitSource(cdp, "text opened", "original");
      await ui.replace(`${ACTIVE} .cm-content`, "unsaved setup edit");
      await waitFor(cdp, "text dirty", DIRTY);
      await native.wait("setup listener", `(n.listenCount['prepare-setup']||0)>=1`);
      await emitSetup(native);
      await native.wait("snapshot saved", `n.setupSaves.length===1`);
      const snapshot = JSON.parse(await native.get("n.setupSaves[0]"));
      assert(
        snapshot.version === 1 && snapshot.activePath === "/test/note.txt",
        "snapshot identity",
      );
      assert(snapshot.documents.length === 1, "one dirty document");
      assert(
        snapshot.documents[0].document.path === "/test/note.txt" &&
          snapshot.documents[0].document.format === "txt" &&
          snapshot.documents[0].document.content === "original",
        "snapshot keeps the on-disk base",
      );
      assert(snapshot.documents[0].editedText === "unsaved setup edit", "snapshot has the edit");
      await native.wait("window closed for setup", `n.destroyed===1`);
      assert(
        !(await evaluateJson(
          cdp,
          "no paused notice",
          `document.body.innerText.includes('Installation paused')`,
        )),
        "no installation-paused notice on success",
      );
      receipts.text = true;
    },
  );

  // Dirty PDF cannot be preserved: the app stays open, names the file, and writes nothing.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/edited.pdf"],
      files: { "/test/edited.pdf": "" },
      binaries: { "/test/edited.pdf": QA_PDF_URL },
    },
    currentReceipt(),
    async (native) => {
      await native.launch(WINDOWS);
      await dirtyPdf(cdp, "unsaved annotation");
      await native.wait("setup listener", `(n.listenCount['prepare-setup']||0)>=1`);
      await emitSetup(native);
      await waitFor(
        cdp,
        "dirty PDF blocks setup",
        `document.body.innerText.includes('Save or close edited.pdf before installing the update')`,
      );
      assert((await native.get("n.setupSaves.length")) === 0, "no snapshot for a blocked setup");
      assert((await native.get("n.destroyed")) === 0, "window stays open");
      assert((await native.get("n.byteWrites.length")) === 0, "nothing written");
      assert(
        (await evaluateJson(
          cdp,
          "pdf still open",
          `!!document.querySelector('[data-page="1"] canvas')`,
        )) === true,
        "PDF stays open with its edits",
      );
      receipts.dirtyPdf = true;
    },
  );

  // A clean PDF never blocks replacement and contributes no recovery entries.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/clean.pdf"],
      files: { "/test/clean.pdf": "" },
      binaries: { "/test/clean.pdf": QA_PDF_URL },
    },
    currentReceipt(),
    async (native) => {
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "PDF painted",
        `document.querySelector('[data-page="1"] canvas')?.width>0`,
      );
      await native.wait("setup listener", `(n.listenCount['prepare-setup']||0)>=1`);
      await emitSetup(native);
      await native.wait("snapshot saved", `n.setupSaves.length===1`);
      assert(
        JSON.parse(await native.get("n.setupSaves[0]")).documents.length === 0,
        "clean PDF skipped",
      );
      await native.wait("window closed", `n.destroyed===1`);
      receipts.cleanPdf = true;
    },
  );

  // Dirty DOCX: the live editor buffer is serialized into the snapshot.
  await withNative(
    cdp,
    navigate,
    { savePath: "/test/created.docx" },
    currentReceipt(),
    async (native) => {
      await native.launch(WINDOWS);
      await waitAppReady(cdp, native);
      await newDocxWithText(cdp, "docx setup body");
      await emitSetup(native);
      await native.wait("snapshot saved", `n.setupSaves.length===1`);
      const snapshot = JSON.parse(await native.get("n.setupSaves[0]"));
      const entry = snapshot.documents[0];
      assert(entry.document.format === "docx", "docx entry");
      assert(
        entry.binary.mime ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "docx mime",
      );
      assert(
        Buffer.from(entry.binary.base64, "base64").subarray(0, 2).toString() === "PK",
        "docx bytes are a zip",
      );
      await native.wait("window closed", `n.destroyed===1`);
      receipts.docx = true;
    },
  );

  // Dirty image: exported bytes ride in the snapshot.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/marked.png"],
      files: { "/test/marked.png": "" },
      binaries: { "/test/marked.png": `data:image/png;base64,${TINY_PNG}` },
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await ui.click('button[title="Rotate right"]');
      await waitFor(cdp, "image edit marks the tab dirty", DIRTY);
      await native.wait("setup listener", `(n.listenCount['prepare-setup']||0)>=1`);
      await emitSetup(native);
      await native.wait("snapshot saved", `n.setupSaves.length===1`);
      const entry = JSON.parse(await native.get("n.setupSaves[0]")).documents[0];
      assert(
        entry.document.format === "image" && entry.document.path === "/test/marked.png",
        "image entry",
      );
      assert(entry.binary.mime === "image/png", `image mime ${entry.binary.mime}`);
      assert(
        Buffer.from(entry.binary.base64, "base64").subarray(1, 4).toString() === "PNG",
        "image bytes are a PNG",
      );
      await native.wait("window closed", `n.destroyed===1`);
      receipts.image = true;
    },
  );

  // Next launch: the snapshot comes back as dirty edits and is then cleared.
  await withNative(
    cdp,
    navigate,
    {
      files: { "/test/note.txt": "original" },
      setupRecovery: JSON.stringify({
        version: 1,
        activePath: "/test/note.txt",
        documents: [
          {
            document: {
              path: "/test/note.txt",
              displayName: "note.txt",
              format: "txt",
              content: "original",
            },
            editedText: "unsaved setup edit",
          },
        ],
      }),
    },
    currentReceipt(),
    async (native) => {
      await native.launch();
      await waitSource(cdp, "recovered edit visible", "unsaved setup edit");
      await waitFor(cdp, "recovered tab is dirty", DIRTY);
      await native.wait("snapshot consumed", `n.setupRecovery===null`);
      assert((await activeTab(cdp)) === "/test/note.txt", "recovered tab is active");
      receipts.restore = true;
    },
  );

  // A session that fell back to the in-memory database warns that nothing will be saved.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/note.txt"],
      files: { "/test/note.txt": "plain" },
      responses: { persistence_status: { degraded: true } },
    },
    currentReceipt(),
    async (native) => {
      await native.launch();
      await waitFor(
        cdp,
        "persistence-degraded warning",
        `document.body.innerText.includes("couldn't open its local database")`,
      );
      receipts.persistenceDegradedWarning = true;
    },
  );
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Session restore
// ---------------------------------------------------------------------------------------------

const livePane = (path) =>
  `document.querySelector('[data-vr-document-path=${JSON.stringify(path)}]')?.dataset.vrRouterState==='live'`;

export async function runAppSessionRestore(cdp, navigate) {
  const receipts = {};
  const fileA = "/test/fileA.txt";
  const fileB = "/test/fileB.txt";
  const untitled = JSON.stringify(["untitled:1", "untitled:2"]);

  // The saved-active file wins without ever flashing an untitled fallback, and the restore
  // indicator is shown while the file restore is held and gone once it completes.
  await withNative(
    cdp,
    navigate,
    {
      files: { [fileA]: "File A content", [fileB]: "File B content" },
      session: [
        [fileA, true],
        [fileB, false],
      ],
      gates: ["cmd:load_session"],
    },
    currentReceipt(),
    async (native) => {
      await native.launch("", { "vr.session.open": untitled });
      await waitFor(
        cdp,
        "restoring indicator while the session load is pending",
        `!!document.querySelector('[data-testid="restoring-session"]')`,
      );
      assert(
        (await activeTab(cdp)) === null,
        "no untitled fallback may be activated while restore is pending",
      );
      await native.get("(n.releaseSession(),true)");
      await waitSource(cdp, "saved-active file content", "File A content");
      await waitActive(cdp, fileA);
      await waitFor(
        cdp,
        "restore indicator cleared",
        `!document.querySelector('[data-testid="restoring-session"]')`,
      );
      const trace = await native.get("n.trace");
      assert(
        !trace.some((entry) => entry.startsWith("untitled:")),
        `an untitled tab flashed active during restore: ${JSON.stringify(trace)}`,
      );
      receipts.noFlash = trace;
    },
  );

  // File-only session (no untitled buffers): the file activates and no indicator lingers.
  await withNative(
    cdp,
    navigate,
    { files: { [fileA]: "File A content" }, session: [[fileA, true]] },
    currentReceipt(),
    async (native) => {
      await native.launch();
      await waitSource(cdp, "file restored", "File A content");
      await waitActive(cdp, fileA);
      assert(
        !(await evaluateJson(
          cdp,
          "indicator",
          `!!document.querySelector('[data-testid="restoring-session"]')`,
        )),
        "restore indicator never lingers after completion",
      );
      receipts.fileOnly = true;
    },
  );

  // Saved-active shows before delayed background work; persisted order is restored afterwards.
  await withNative(
    cdp,
    navigate,
    {
      files: { "/test/first.txt": "First", "/test/active.txt": "Active" },
      session: [
        ["session-first", false],
        ["session-active", true],
      ],
      grants: { "session-first": "/test/first.txt", "session-active": "/test/active.txt" },
      gates: ["grant:session-first"],
    },
    currentReceipt(),
    async (native) => {
      await native.launch();
      await waitSource(cdp, "active file shows first", "Active");
      await native.wait("background grant pending", `n.waiting('grant:session-first')>0`);
      assert(
        (await tabPaths(cdp)).join() === "/test/active.txt",
        "background tab must not exist before its grant resolves",
      );
      await native.get("(n.release('grant:session-first'),true)");
      await waitFor(
        cdp,
        "persisted order restored",
        `[...document.querySelectorAll('[data-vr-tab-path]')].map(t=>t.dataset.vrTabPath).join()==='/test/first.txt,/test/active.txt'`,
      );
      receipts.order = await tabPaths(cdp);
    },
  );

  // Prior warm tabs rehydrate before their first click — including with animation frames suspended.
  for (const rafSuspended of [false, true]) {
    const active = `/test/${rafSuspended ? "hidden-" : ""}active.txt`;
    const warm = `/test/${rafSuspended ? "hidden-" : ""}warm.txt`;
    await withNative(
      cdp,
      navigate,
      {
        files: { [active]: "Active", [warm]: "Warm" },
        session: [
          [active, true],
          [warm, false],
        ],
        rafSuspended,
      },
      currentReceipt(),
      async (native) => {
        await native.launch("", { "vr.session.tab-warm-order": JSON.stringify([warm, active]) });
        await waitActive(cdp, active);
        await waitFor(cdp, "warm tab live without a click", livePane(warm), 15_000);
        assert((await activeTab(cdp)) === active, "warm rehydration must not steal focus");
        receipts[rafSuspended ? "warmFramesSuspended" : "warm"] = true;
      },
    );
  }
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// External change, live chrome, autosave, save-as, binary saves
// ---------------------------------------------------------------------------------------------

const typeInto = (cdp, text) => workflowActions(cdp).replace(`${ACTIVE} .cm-content`, text);
const waitDirty = (cdp, label = "tab dirty") => waitFor(cdp, label, DIRTY);
const waitClean = (cdp, label = "tab clean") => waitFor(cdp, label, `!(${DIRTY})`);
const docxText = async (base64) => {
  const zip = await JSZip.loadAsync(Buffer.from(base64, "base64"));
  return zip.file("word/document.xml").async("string");
};

export async function runAppExternalChange(cdp, navigate) {
  const receipts = {};
  const path = "/test/a.txt";
  const config = { initialPaths: [path], files: { [path]: "v1" } };
  const changeOnDisk = (native, text) =>
    native.get(
      `(n.files[${JSON.stringify(path)}]=${JSON.stringify(text)},n.touch(${JSON.stringify(path)}),true)`,
    );

  // Reload from disk drops the typed edit, re-syncs the editor and clears the dirty marker.
  await withNative(cdp, navigate, config, currentReceipt(), async (native) => {
    const ui = workflowActions(cdp);
    await native.launch();
    await waitSource(cdp, "v1 opened", "v1");
    await typeInto(cdp, "typed");
    await waitDirty(cdp);
    await changeOnDisk(native, "v2 from disk");
    await native.emit("file-changed", path);
    await waitFor(
      cdp,
      "conflict dialog",
      `document.body.innerText.includes('File changed on disk')`,
    );
    await ui.button("Reload from disk");
    await waitSource(cdp, "editor re-synced to disk", "v2 from disk");
    await waitClean(cdp);
    assert(
      !(await evaluateJson(
        cdp,
        "dialog",
        `document.body.innerText.includes('File changed on disk')`,
      )),
      "conflict dialog closed",
    );
    receipts.reload = true;
  });

  // Keep my changes refreshes the expected source identity so the next save overwrites safely.
  await withNative(cdp, navigate, config, currentReceipt(), async (native) => {
    const ui = workflowActions(cdp);
    await native.launch();
    await waitSource(cdp, "v1 opened", "v1");
    await typeInto(cdp, "typed");
    await waitDirty(cdp);
    await changeOnDisk(native, "v2 from disk");
    const diskIdentity = await native.get(`n.sha(${JSON.stringify(path)})`);
    await native.emit("file-changed", path);
    await waitFor(
      cdp,
      "conflict dialog",
      `document.body.innerText.includes('File changed on disk')`,
    );
    await ui.button("Keep my changes");
    await waitFor(
      cdp,
      "dialog closed",
      `!document.body.innerText.includes('File changed on disk')`,
    );
    assert((await evaluateJson(cdp, "src", sourceText)) === "typed", "local edit kept");
    await ui.shortcut("s");
    await native.wait("saved", `n.writes.length===1`);
    const write = await native.get("n.writes[0]");
    const expected = diskIdentity;
    assert(write.content === "typed", `saved content ${write.content}`);
    assert(
      write.expected === expected,
      `save must carry the refreshed on-disk identity (${write.expected} vs ${expected})`,
    );
    receipts.keep = { expected: write.expected };
  });

  // Our own save's watcher echo is ignored: no conflict dialog and the saved text stays.
  await withNative(cdp, navigate, config, currentReceipt(), async (native) => {
    const ui = workflowActions(cdp);
    await native.launch();
    await waitSource(cdp, "v1 opened", "v1");
    await typeInto(cdp, "mine");
    await ui.shortcut("s");
    await native.wait("saved", `n.writes.length===1`);
    await waitClean(cdp);
    await native.emit("file-changed", path);
    await sleep(600);
    assert(
      !(await evaluateJson(
        cdp,
        "dialog",
        `document.body.innerText.includes('File changed on disk')`,
      )),
      "own save echo must not raise the conflict dialog",
    );
    assert((await evaluateJson(cdp, "src", sourceText)) === "mine", "saved text kept");
    receipts.ownEchoIgnored = true;
  });

  // Live chrome: a keystroke updates the word count immediately and the save has the latest text.
  await withNative(
    cdp,
    navigate,
    { initialPaths: [path], files: { [path]: "one" } },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitSource(cdp, "opened", "one");
      await typeInto(cdp, "one two three");
      await waitFor(
        cdp,
        "live word count",
        `document.querySelector('[data-vr-stats]')?.textContent==='3 words'`,
      );
      await ui.shortcut("s");
      await native.wait("saved", `n.writes.length===1`);
      assert((await native.get("n.writes[0].content")) === "one two three", "saved the live text");
      await waitClean(cdp);
      receipts.liveChrome = true;
    },
  );
  return { status: "pass", receipts };
}

export async function runAppAutosave(cdp, navigate) {
  const receipts = {};
  const autosave = currentReceipt({ autoSave: true });

  // Debounced autosave for file-backed text; never opens Save As.
  await withNative(
    cdp,
    navigate,
    { initialPaths: ["/test/auto.txt"], files: { "/test/auto.txt": "original" } },
    autosave,
    async (native) => {
      await native.launch();
      await waitSource(cdp, "opened", "original");
      await typeInto(cdp, "first");
      await typeInto(cdp, "second");
      await native.wait("autosaved", `n.writes.length>=1`, 10_000);
      await sleep(1800);
      const writes = await native.get("n.writes");
      assert(
        writes.length === 1 &&
          writes[0].path === "/test/auto.txt" &&
          writes[0].content === "second",
        `debounced to one write: ${JSON.stringify(writes)}`,
      );
      assert((await native.get("n.saveDialogs")) === 0, "autosave never opens Save As");
      receipts.debounce = true;
    },
  );

  // Toggling autosave in Settings before the settings mirror hydrates must still autosave.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/hydrated.txt"],
      files: { "/test/hydrated.txt": "original" },
      responses: { settings_get: { __pending: "settings" } },
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitSource(cdp, "opened", "original");
      await ui.click('button[aria-label="Settings"]');
      await waitFor(cdp, "settings dialog", `!!document.querySelector('[role="dialog"]')`);
      await ui.button("Editor", '[role="dialog"]');
      await ui.click('button[aria-label="Auto save on"]');
      await native.get(`(n.pending.settings(JSON.stringify({autoSave:false})),true)`);
      await ui.click('button[aria-label="Close settings"]');
      await waitFor(cdp, "settings closed", `!document.querySelector('[role="dialog"]')`);
      await typeInto(cdp, "edited before hydration");
      await native.wait("autosaved after hydration", `n.writes.length>=1`, 10_000);
      const writes = await native.get("n.writes");
      assert(
        writes.every(
          (w) => w.path === "/test/hydrated.txt" && w.content === "edited before hydration",
        ),
        `autosave kept on: ${JSON.stringify(writes)}`,
      );
      receipts.hydration = true;
    },
  );

  // Untitled autosave stays a local draft until the user chooses Save.
  await withNative(cdp, navigate, {}, autosave, async (native) => {
    const ui = workflowActions(cdp);
    await native.launch();
    await waitAppReady(cdp, native);
    await ui.shortcut("n");
    await waitFor(cdp, "untitled editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
    await typeInto(cdp, "draft");
    await sleep(1800);
    assert((await native.get("n.saveDialogs")) === 0, "no Save As for untitled autosave");
    assert((await native.get("n.writes.length")) === 0, "nothing written for an untitled draft");
    assert(
      (await evaluateJson(
        cdp,
        "draft",
        `localStorage.getItem('vr.draft.'+document.querySelector('${TAB_SELECTED}').dataset.vrTabPath)`,
      )) === "draft",
      "the text lives in the local draft",
    );
    receipts.untitled = true;
  });

  // File-backed DOCX autosave through the live editor buffer, and retry after returning to its tab.
  await withNative(
    cdp,
    navigate,
    { savePath: "/test/auto.docx", files: { "/test/other.txt": "other" }, initialPaths: [] },
    autosave,
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitAppReady(cdp, native);
      await newDocxWithText(cdp, "first docx body");
      await ui.shortcut("s");
      await native.wait("docx saved as file", `n.byteWrites.length>=1`);
      await waitActive(cdp, "/test/auto.docx");
      await waitClean(cdp, "docx clean after save");
      const base = await native.get("n.byteWrites.length");
      // Edit the file-backed docx: autosave writes the live editor buffer.
      await mouseClick(
        cdp,
        ...(await evaluateJson(
          cdp,
          "docx click point",
          `(()=>{const r=document.querySelector('${ACTIVE} .paged-editor__pages').getBoundingClientRect();return [r.left+120,r.top+120]})()`,
        )),
      );
      await cdp.send("Input.insertText", { text: " AUTOSAVED" });
      await native.wait("docx autosaved", `n.byteWrites.length>${base}`, 10_000);
      const xml = await docxText(await native.get("n.byteWrites[n.byteWrites.length-1].base64"));
      assert(xml.includes("AUTOSAVED"), "autosave wrote the live editor buffer");
      receipts.docxAutosave = true;

      // Retry after leaving and returning: open another tab, dirty the docx, leave before the
      // debounce fires, wait, and see nothing written; return and see the write land.
      await queueOpen(cdp, "/test/other.txt");
      await ui.shortcut("o");
      await waitActive(cdp, "/test/other.txt");
      await ui.click('[data-vr-tab-path="/test/auto.docx"]');
      await waitActive(cdp, "/test/auto.docx");
      await sleep(600);
      const writesBefore = await native.get("n.byteWrites.length");
      await mouseClick(
        cdp,
        ...(await evaluateJson(
          cdp,
          "docx click point",
          `(()=>{const r=document.querySelector('${ACTIVE} .paged-editor__pages').getBoundingClientRect();return [r.left+120,r.top+150]})()`,
        )),
      );
      await cdp.send("Input.insertText", { text: " RETRIED" });
      await waitDirty(cdp, "docx dirty before leaving");
      await ui.click('[data-vr-tab-path="/test/other.txt"]');
      await waitActive(cdp, "/test/other.txt");
      await sleep(2200);
      assert(
        (await native.get("n.byteWrites.length")) === writesBefore ||
          !(
            await docxText(await native.get("n.byteWrites[n.byteWrites.length-1].base64"))
          ).includes("RETRIED"),
        "a backgrounded dirty docx is not autosaved",
      );
      await ui.click('[data-vr-tab-path="/test/auto.docx"]');
      await waitActive(cdp, "/test/auto.docx");
      await waitFor(
        cdp,
        "docx autosave retried on return",
        `(()=>{const n=window.__nativeHost;return n.byteWrites.length>${writesBefore}})()`,
        15_000,
      );
      await sleep(800);
      const last = await docxText(await native.get("n.byteWrites[n.byteWrites.length-1].base64"));
      assert(last.includes("RETRIED"), "retried write includes the pending edit");
      receipts.docxRetry = true;
    },
  );

  // File-backed image autosave through the binary exporter.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/auto.png"],
      files: { "/test/auto.png": "" },
      binaries: { "/test/auto.png": `data:image/png;base64,${TINY_PNG}` },
    },
    autosave,
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await ui.click('button[title="Rotate right"]');
      await native.wait("image autosaved", `n.byteWrites.length>=1`, 10_000);
      const write = await native.get("n.byteWrites[0]");
      assert(write.path === "/test/auto.png", "autosave targets the opened image");
      assert(
        Buffer.from(write.base64, "base64").subarray(1, 4).toString() === "PNG",
        "PNG bytes written",
      );
      receipts.imageAutosave = true;
    },
  );
  return { status: "pass", receipts };
}

export async function runAppSaveAs(cdp, navigate) {
  const receipts = {};

  // Save As on an existing text file writes the copy, switches to it, releases the old grant.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/original.txt"],
      files: { "/test/original.txt": "original body" },
      savePath: "/test/copy.txt",
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitSource(cdp, "opened", "original body");
      await typeInto(cdp, "copy body");
      await ui.shortcut("s", 10);
      await native.wait("copy written", `n.writes.length>=1`, 10_000);
      const write = await native.get("n.writes[n.writes.length-1]");
      assert(write.path === "/test/copy.txt" && write.content === "copy body", "copy content");
      await native.wait("old grant released", `n.revoked.includes('/test/original.txt')`);
      await waitActive(cdp, "/test/copy.txt");
      receipts.text = true;
    },
  );

  // Image: Save As writes exported bytes in the chosen format and watches the copy.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/source.png"],
      files: { "/test/source.png": "" },
      binaries: { "/test/source.png": `data:image/png;base64,${TINY_PNG}` },
      savePath: "/test/export.jpg",
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await ui.shortcut("s", 10);
      await native.wait("export written", `n.byteWrites.length>=1`, 10_000);
      const write = await native.get("n.byteWrites[n.byteWrites.length-1]");
      assert(write.path === "/test/export.jpg", `export path ${write.path}`);
      assert(
        Buffer.from(write.base64, "base64")
          .subarray(0, 3)
          .equals(Buffer.from([0xff, 0xd8, 0xff])),
        "JPEG bytes written for a .jpg target",
      );
      await native.wait("old grant released", `n.revoked.includes('/test/source.png')`);
      await native.wait("copy watched", `n.watched.some(set=>set.includes('/test/export.jpg'))`);
      await waitActive(cdp, "/test/export.jpg");
      receipts.imageSaveAs = true;
    },
  );

  // Image edits save in place through the binary writer and clear the dirty marker; the File menu
  // offers the external paint command.
  await withNative(
    cdp,
    navigate,
    {
      initialPaths: ["/test/photo.png"],
      files: { "/test/photo.png": "" },
      binaries: { "/test/photo.png": `data:image/png;base64,${TINY_PNG}` },
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(WINDOWS);
      await waitFor(
        cdp,
        "image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await ui.click('button[title="Rotate right"]');
      await waitDirty(cdp, "image dirty");
      await ui.shortcut("s");
      await native.wait("image saved in place", `n.byteWrites.length>=1`);
      const write = await native.get("n.byteWrites[0]");
      assert(write.path === "/test/photo.png", "saved in place");
      assert(Buffer.from(write.base64, "base64").subarray(1, 4).toString() === "PNG", "PNG bytes");
      await waitClean(cdp, "image clean after save");
      receipts.imageInPlace = true;

      await ui.click('button[aria-haspopup="menu"][title^="File"]');
      await ui.button("Edit image externally…");
      await native.wait(
        "external paint command",
        `n.external.some(e=>e.editImage==='/test/photo.png')`,
      );
      receipts.paint = true;
    },
  );

  // New DOCX Save As: the saved path is granted before it is reopened, from either save route.
  for (const route of ["shortcut", "menu"]) {
    await withNative(
      cdp,
      navigate,
      { savePath: `/test/${route}.docx` },
      currentReceipt(),
      async (native) => {
        const ui = workflowActions(cdp);
        await native.launch(WINDOWS);
        await waitAppReady(cdp, native);
        await newDocxWithText(cdp, `${route} docx body`);
        if (route === "shortcut") await ui.shortcut("s");
        else {
          await ui.click('button[aria-haspopup="menu"][title^="File"]');
          await ui.button("Save");
        }
        await native.wait("docx written", `n.byteWrites.length>=1`, 15_000);
        await waitActive(cdp, `/test/${route}.docx`);
        await sleep(1200);
        const writes = await native.get("n.byteWrites");
        assert(
          writes.length === 1 && writes[0].path === `/test/${route}.docx`,
          `exactly one docx write (no recursive save): ${JSON.stringify(writes.map((w) => w.path))}`,
        );
        assert(
          Buffer.from(writes[0].base64, "base64").subarray(0, 2).toString() === "PK",
          "docx bytes are a zip",
        );
        assert(
          (await docxText(writes[0].base64)).includes(`${route} docx body`),
          "typed text saved",
        );
        const order = await native.get("n.order");
        assert(
          order.indexOf(`regrant:/test/${route}.docx`) >= 0 &&
            order.indexOf(`regrant:/test/${route}.docx`) <
              order.indexOf(`read:/test/${route}.docx`),
          "saved path is granted before reopening",
        );
        receipts[`docx-${route}`] = true;
      },
    );
  }

  // Markdown Export as HTML from the command palette: the native save dialog names the file, the
  // export writes the rendered document with smart typography (curly quotes, en dash, em dash,
  // ellipsis), and the Markdown source on disk keeps the characters exactly as typed.
  const mdPath = "/test/quotes.md";
  const htmlPath = "/test/quotes.html";
  const mdSource = 'He said "hi" -- then left --- and waited...\n';
  const PALETTE = '[role="dialog"][aria-label="Command palette"]';
  const PALETTE_INPUT = 'input[aria-label="Search files and commands"]';
  const PALETTE_OPTIONS = `${PALETTE} [role="option"]`;
  const TYPOGRAPHY = {
    curlyQuotes: "\u201Chi\u201D",
    // The app's typography turns "--" into an em dash and leaves "---" as typed.
    emDash: "\u2014 then left",
    ellipsis: "\u2026",
  };
  await withNative(
    cdp,
    navigate,
    { initialPaths: [mdPath], files: { [mdPath]: mdSource }, savePath: htmlPath },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch();
      await waitPaneText(cdp, "markdown rendered", "then left");
      await ui.shortcut("p", 10);
      await waitFor(cdp, "palette open", `!!document.querySelector(${JSON.stringify(PALETTE)})`);
      await ui.replace(PALETTE_INPUT, "export as html");
      await waitFor(
        cdp,
        "export is the first palette row",
        `(() => { const first = document.querySelector(${JSON.stringify(PALETTE_OPTIONS)}); return !!first && first.textContent.includes("Export as HTML"); })()`,
      );
      await key(cdp, "Enter", "Enter", 13);
      await native.wait("export save dialog opened", `n.saveDialogs>=1`);
      const dialogs = await native.calls("save_file_dialog");
      assert(
        dialogs.length === 1 && dialogs[0].args?.defaultName === "quotes.html",
        `export save dialog ${JSON.stringify(dialogs)}`,
      );
      await native.wait(
        "HTML export written",
        `n.writes.some(w=>w.path===${JSON.stringify(htmlPath)})`,
        10_000,
      );
      const write = await native.get(`n.writes.find(w=>w.path===${JSON.stringify(htmlPath)})`);
      const body = write.content.slice(
        write.content.indexOf("<body>"),
        write.content.indexOf("</body>"),
      );
      for (const [name, glyph] of Object.entries(TYPOGRAPHY))
        assert(body.includes(glyph), `exported body lacks ${name}: ${body}`);
      assert(!body.includes('"hi"'), "exported body kept straight quotes");

      const source = await native.get(`n.files[${JSON.stringify(mdPath)}]`);
      assert(source === mdSource, `Markdown source changed on disk: ${JSON.stringify(source)}`);
      const sourceWrites = await native.get(
        `n.writes.filter(w=>w.path===${JSON.stringify(mdPath)}).length`,
      );
      assert(sourceWrites === 0, "export wrote the Markdown source");
      receipts.markdownExportHtml = {
        path: htmlPath,
        typography: Object.keys(TYPOGRAPHY),
        sourceUnchanged: true,
      };
    },
  );
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Dirty source tabs survive live-tab eviction
// ---------------------------------------------------------------------------------------------

export async function runAppDirtyEviction(cdp, navigate) {
  const receipts = {};
  const BACKGROUND = 11; // live tab limit (8) + 3
  for (const ext of ["txt", "md", "html"]) {
    const dirtyPath = `/test/dirty-source.${ext}`;
    const files = { [dirtyPath]: "disk source" };
    const background = [];
    for (let i = 0; i < BACKGROUND; i++) {
      const p = `/test/background-${i}.${ext}`;
      files[p] = `background ${i}`;
      background.push(p);
    }
    await withNative(
      cdp,
      navigate,
      { files, initialPaths: [dirtyPath] },
      currentReceipt(),
      async (native) => {
        const ui = workflowActions(cdp);
        await native.launch();
        await waitActive(cdp, dirtyPath);
        if (ext === "md") await ui.click('button[aria-label="Show raw Markdown source"]');
        if (ext === "html") await ui.click('button[aria-label="Toggle source"]');
        await waitFor(
          cdp,
          "source editor visible",
          `(()=>{const el=document.querySelector('${ACTIVE} .cm-content');const r=el?.getBoundingClientRect();return !!el&&!!r&&r.width>0&&r.height>0})()`,
        );
        await typeInto(cdp, "unsaved external source");
        await waitDirty(cdp);
        await queueOpen(cdp, ...background);
        for (const [index, p] of background.entries()) {
          // CodeMirror binds Ctrl+O to "open line" on macOS, so leave the editor first.
          await evaluate(cdp, "leave editor", `document.activeElement?.blur?.()`);
          await ui.shortcut("o");
          await waitActive(cdp, p);
          if (index === 0) await sleep(200);
        }
        await waitFor(
          cdp,
          `dirty ${ext} pane evicted to a shell`,
          `document.querySelector('[data-vr-document-path=${JSON.stringify(dirtyPath)}]')?.dataset.vrRouterState==='shell'`,
          30_000,
        );
        assert(
          (await evaluateJson(
            cdp,
            "dirty marker survives eviction",
            `!!document.querySelector('[data-vr-tab-path=${JSON.stringify(dirtyPath)}] [data-vr-tab-dirty-indicator]')`,
          )) === true,
          "evicted tab still shows unsaved edits",
        );
        await ui.click(`[data-vr-tab-path=${JSON.stringify(dirtyPath)}]`);
        await waitActive(cdp, dirtyPath);
        await waitFor(
          cdp,
          `cold return restores ${ext} source`,
          `document.querySelector('[data-vr-document-path=${JSON.stringify(dirtyPath)}]')?.dataset.vrRouterState==='live'`,
          30_000,
        );
        if (ext === "html") {
          // HTML always returns to its interactive view; reopen the source drawer to read it.
          if (!(await evaluateJson(cdp, "drawer", `(${sourceText})!==null`)))
            await ui.click('button[aria-label="Toggle source"]');
        }
        await waitFor(
          cdp,
          `unsaved ${ext} source is back in the editor`,
          `(${sourceText}||'')==='unsaved external source'`,
          30_000,
        );
        assert(
          (await native.get("n.writes.length")) === 0,
          "eviction and return never write the unsaved source to disk",
        );
        receipts[ext] = true;
      },
    );
  }
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Browser-QA shell checks: settings bridge event, empty-state New, zoom, read-only PDF state
// ---------------------------------------------------------------------------------------------

const ZOOM_RESET = 'button[aria-label="Reset zoom to 100%"]';

async function ctrlWheel(cdp, selector, deltaY) {
  const point = await evaluateJson(
    cdp,
    "wheel point",
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});const r=el.getBoundingClientRect();return {x:r.left+Math.min(80,r.width/2),y:r.top+Math.min(40,r.height/2)}})()`,
  );
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: point.x,
    y: point.y,
    deltaX: 0,
    deltaY,
    modifiers: 2,
  });
}

export async function runAppShellQa(cdp, navigate) {
  const receipts = {};
  const ui = workflowActions(cdp);
  await withSavedSettings(cdp, async () => {
    // Native macOS menu bridge event opens Settings.
    await navigate("txt");
    await waitFor(cdp, "text pane", `!!document.querySelector('${ACTIVE} .cm-editor')`);
    await evaluate(
      cdp,
      "menu bridge event",
      `window.dispatchEvent(new Event('viewright:open-settings'))`,
    );
    await waitFor(
      cdp,
      "settings open",
      `!!document.querySelector('button[aria-label="Close settings"]')`,
    );
    await ui.click('button[aria-label="Close settings"]');
    await waitFor(cdp, "settings closed", `!document.querySelector('[role="dialog"]')`);
    receipts.settingsEvent = true;

    // Empty-state New creates a text draft, not a document whose format is the click event.
    await navigate("empty");
    await waitFor(cdp, "start page", `!!document.querySelector('#vr-doc-pane')`);
    await evaluate(
      cdp,
      "mark start page New button",
      `[...document.querySelectorAll('#vr-doc-pane button')].find(b=>b.textContent.trim().startsWith('New document'))?.setAttribute('data-qa-new','1')`,
    );
    await ui.click('#vr-doc-pane [data-qa-new="1"]');
    await waitFor(
      cdp,
      "text draft opened",
      `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath.startsWith('untitled:')&&!!document.querySelector('${ACTIVE} .cm-content')`,
    );
    assert((await evaluateJson(cdp, "draft text", sourceText)) === "", "new text draft is empty");
    receipts.newText = true;

    // Ctrl+wheel zoom lands on the next frame, offers a reset once off 100%, and the reset works.
    await navigate("txt");
    await waitFor(cdp, "text pane", `!!document.querySelector('${ACTIVE} .cm-editor')`);
    await ctrlWheel(cdp, `${ACTIVE} .cm-content`, -100);
    await waitFor(
      cdp,
      "zoom reset offered",
      `document.querySelector('${ZOOM_RESET}')?.textContent.includes('106%')`,
    );
    receipts.zoom = await evaluateJson(
      cdp,
      "zoom label",
      `document.querySelector('${ZOOM_RESET}').textContent`,
    );

    // A stale non-default zoom never surfaces a useless Reset pill on PDF or HTML.
    await navigate("pdf");
    await waitFor(cdp, "PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
    await sleep(500);
    assert(
      !(await evaluateJson(cdp, "pdf reset", `!!document.querySelector('${ZOOM_RESET}')`)),
      "PDF must not offer an app-level zoom reset",
    );
    await navigate("html");
    await waitFor(cdp, "html pane", `!!document.querySelector('${ACTIVE} iframe')`);
    await sleep(500);
    assert(
      !(await evaluateJson(cdp, "html reset", `!!document.querySelector('${ZOOM_RESET}')`)),
      "HTML must not offer an app-level zoom reset",
    );
    receipts.noResetOnPdfHtml = true;

    // Back on text the pill still shows, and clicking it returns to 100%.
    await navigate("txt");
    await waitFor(cdp, "reset pill back on text", `!!document.querySelector('${ZOOM_RESET}')`);
    await ui.click(ZOOM_RESET);
    await waitFor(cdp, "reset applied", `!document.querySelector('${ZOOM_RESET}')`);

    // Read-only PDF view-state changes never mark the tab dirty nor prompt on close.
    await navigate("pdf");
    await waitFor(cdp, "PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
    await ui.click('button[aria-label="Zoom in"]');
    await ui.click('button[aria-label="Fit full page"]');
    await sleep(600);
    assert(
      !(await evaluateJson(cdp, "dirty", DIRTY)),
      "PDF view-state change must not dirty the tab",
    );
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "pdf closed",
      `![...document.querySelectorAll('[data-vr-tab-path]')].some(t=>t.dataset.vrTabPath.endsWith('.pdf'))`,
    );
    assert(
      !(await evaluateJson(cdp, "prompt", `document.body.innerText.includes('Save changes?')`)),
      "closing a read-only PDF must not prompt",
    );
    receipts.pdfNotDirty = true;
  }).finally(() =>
    evaluate(
      cdp,
      "clear drafts and session keys",
      `Object.keys(localStorage).filter(k=>k.startsWith('vr.session')||k.startsWith('vr.draft.')).forEach(k=>localStorage.removeItem(k))`,
    ).catch(() => {}),
  );
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Printing (macOS-style native print path) + update announcement + native PDF resource release
// ---------------------------------------------------------------------------------------------

const MAC = "?qaPlatform=mac";

export async function runAppPrintAndUpdates(cdp, navigate) {
  const receipts = {};

  // Markdown prints its canonical rendered document through the print host, not the live tree.
  await withNative(
    cdp,
    navigate,
    { initialPaths: ["/test/note.md"], files: { "/test/note.md": "# printable" } },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(MAC);
      await waitPaneText(cdp, "markdown rendered", "printable");
      await sleep(600);
      await evaluate(cdp, "leave editors", `document.activeElement?.blur?.()`);
      for (let attempt = 0; attempt < 20 && (await native.get("n.printed")) === 0; attempt++) {
        await ui.shortcut("p");
        await sleep(400);
      }
      assert(
        (await native.get("n.printed")) >= 1,
        "markdown print reached the native print command",
      );
      const snapshots = await native.get("n.printSnapshots");
      assert(
        /<h1[\s\S]*printable[\s\S]*<\/h1>/.test(snapshots[0] ?? ""),
        `print host carried the rendered markdown: ${String(snapshots[0]).slice(0, 200)}`,
      );
      receipts.markdown = true;
    },
  );

  // PDF: Ctrl+P prints the rendered PDF pages through the print host exactly once — it is not the
  // whole-webview print of the live app tree.
  for (const failing of [false, true]) {
    await withNative(
      cdp,
      navigate,
      {
        initialPaths: ["/test/form.pdf"],
        files: { "/test/form.pdf": "" },
        binaries: { "/test/form.pdf": QA_PDF_URL },
        failWebviewPrint: failing,
        expectedErrors: failing ? ["print:failed"] : [],
      },
      currentReceipt(),
      async (native) => {
        const ui = workflowActions(cdp);
        await native.launch(MAC);
        await waitFor(
          cdp,
          "PDF painted",
          `document.querySelector('[data-page="1"] canvas')?.width>0`,
        );
        await sleep(600);
        await evaluate(cdp, "leave editors", `document.activeElement?.blur?.()`);
        await ui.shortcut("p");
        await native.wait("PDF print reached the print command", `n.printed>=1`, 30_000);
        if (failing) {
          await waitFor(
            cdp,
            "print failure announced",
            `document.body.innerText.includes("Couldn't open print dialog")`,
            15_000,
          );
          await sleep(800);
        }
        assert(
          (await native.get("n.printed")) === 1,
          "exactly one print attempt (no silent fallback)",
        );
        const host = (await native.get("n.printSnapshots[0]")) ?? "";
        assert(/<img/.test(host), "the print host carried the rendered PDF pages");
        receipts[failing ? "pdfPrintFailure" : "pdfPrint"] = true;
      },
    );
  }

  // Automatic update check announces an available build.
  await withNative(
    cdp,
    navigate,
    {
      updater: {
        rid: 1,
        currentVersion: "0.1.0",
        version: "0.2.0",
        date: null,
        body: null,
        rawJson: { tier: "patch", version: "0.2.0" },
      },
    },
    currentReceipt({ autoCheckUpdates: true }),
    async (native) => {
      await native.launch();
      await native.wait("updater consulted", `n.updaterChecks>=1`, 30_000);
      await waitFor(
        cdp,
        "update announced",
        `/0\\.2\\.0 patch is ready/.test(document.body.innerText)||/0\\.2\\.0 patch is ready/.test(document.body.textContent)`,
        30_000,
      );
      receipts.updater = true;
    },
  );

  // A cold native PDF is released only when its document tab closes.
  const pdfs = Array.from({ length: 5 }, (_, i) => `/test/native-${i}.pdf`);
  await withNative(
    cdp,
    navigate,
    {
      files: Object.fromEntries(pdfs.map((p) => [p, ""])),
      binaries: Object.fromEntries(pdfs.map((p) => [p, QA_PDF_URL])),
    },
    currentReceipt(),
    async (native) => {
      const ui = workflowActions(cdp);
      await native.launch(MAC);
      await waitAppReady(cdp, native);
      for (const p of pdfs) {
        await queueOpen(cdp, p);
        await evaluate(cdp, "leave editors", `document.activeElement?.blur?.()`);
        await ui.shortcut("o");
        await waitActive(cdp, p);
        await waitFor(
          cdp,
          "pdf painted",
          `document.querySelector('${ACTIVE} [data-page="1"] canvas')?.width>0`,
        );
      }
      await waitFor(
        cdp,
        "first PDF went cold",
        `document.querySelector('[data-vr-document-path=${JSON.stringify(pdfs[0])}]')?.dataset.vrRouterState!=='live'`,
        30_000,
      );
      const terminal = (p) =>
        `n.nativePdf.filter(c=>c.cmd==='native_pdf_close'&&c.path===${JSON.stringify(p)}&&c.reason==='terminal-close').length`;
      assert(
        (await native.get(terminal(pdfs[0]))) === 0,
        "cold PDF stays granted while its tab is open",
      );
      await ui.click(`[data-vr-tab-path=${JSON.stringify(pdfs[0])}]`);
      await waitActive(cdp, pdfs[0]);
      await ui.shortcut("w");
      await native.wait("terminal close once", `${terminal(pdfs[0])}===1`, 15_000);
      await waitActive(cdp, pdfs[4]);
      receipts.coldPdfRelease = true;
    },
  );
  return { status: "pass", receipts };
}

/** Every lane-L1 journey in sequence, for registration as one focused scope. */
export async function runAppRootConsolidation(cdp, navigate) {
  const receipts = {};
  for (const [name, journey] of Object.entries({
    gate: runAppRootGate,
    nativeWindow: runAppRootNativeWindow,
    readyShowAndTeardown: runAppReadyShowAndTeardown,
    openRouting: runAppOpenRouting,
    setupRecovery: runAppSetupRecovery,
    sessionRestore: runAppSessionRestore,
    externalChange: runAppExternalChange,
    autosave: runAppAutosave,
    saveAs: runAppSaveAs,
    dirtyEviction: runAppDirtyEviction,
    shellQa: runAppShellQa,
    printAndUpdates: runAppPrintAndUpdates,
  }))
    receipts[name] = (await journey(cdp, navigate)).receipts;
  return { status: "pass", receipts };
}
