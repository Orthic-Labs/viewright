import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, evaluateJson, waitFor, waitForAnimationFrames } from "./qa-browser-functional-helpers.mjs";
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Mixed Markdown + HTML stress journey (docs/plans/2026-08-13-block-local-editing-repair.md,
// "Mounted-tab resource contract", lines 372-380). 30 fixtures (15 Markdown, 15 HTML) open through the
// shared fake native host as launch paths, then the journey walks every tab, edits and saves a few,
// and closes those tabs. Asserts: live panes stay within LIVE_TAB_LIMIT, every pane is kept (no lost
// panes), DOM growth stays bounded between 10 and 30 tabs, every save reaches the virtual disk byte
// for byte, and no error toast or console error or exception occurs.
//
// The thresholds below are chosen for this journey, not taken from an existing budget; the report
// notes that they are unmeasured on this harness.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL = JSON.parse(readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"));
const SETTINGS_KEY = "vr.settings.v1";
const ACTIVE = '[data-vr-pane-state="active"]';
const SELECTED = '[data-vr-tab-path][aria-selected="true"]';
const HTML_SOURCE_TOGGLE = 'button[aria-label="Toggle source"]';
const MD_RAW_TOGGLE = 'button[aria-label="Show raw Markdown source"]';
const LIVE_TAB_LIMIT = 8;
const MD_COUNT = 15;
const HTML_COUNT = 15;
const TOTAL_TABS = MD_COUNT + HTML_COUNT;
const CHECKPOINT_TAB = 10;
// DOM element count at 30 tabs may be at most this multiple of the count at 10 tabs. Chosen for this
// journey (no existing budget covers DOM nodes); it bounds growth from shelled panes, not absolute size.
const DOM_GROWTH_LIMIT = 1.5;
const ERROR_TOAST = /fail|error|could not|couldn.t/i;
const CONSOLE_IGNORE = ["ResizeObserver loop completed"];
const DIR = "D:\\ViewRight QA\\stress";
const q = JSON.stringify;
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

// Interleave md and html so every window of tabs mixes both formats.
const paths = [];
const sources = {};
for (let index = 0; index < TOTAL_TABS; index += 1) {
  const number = String(index + 1).padStart(2, "0");
  if (index % 2 === 0) {
    const path = `${DIR}\\doc-${number}.md`;
    paths.push(path);
    sources[path] = `# Stress md ${number}\n\nbody ${number}\n`;
  } else {
    const path = `${DIR}\\doc-${number}.html`;
    paths.push(path);
    sources[path] = `<!doctype html><html><body><h1 id="t">Stress html ${number}</h1></body></html>`;
  }
}
// Four edited tabs: two Markdown, two HTML, spread across the strip.
const EDITS = [
  { index: 0, text: "# Edited md 01\n\nedited body 01\n" },
  { index: 9, text: '<!doctype html><html><body><h1 id="t">Edited html 10</h1></body></html>' },
  { index: 20, text: "# Edited md 21\n\nedited body 21\n" },
  { index: 27, text: '<!doctype html><html><body><h1 id="t">Edited html 28</h1></body></html>' },
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function routerStates(cdp) {
  return evaluateJson(
    cdp,
    "router states",
    `Object.fromEntries([...document.querySelectorAll('[data-vr-document-path]')].map(el=>[el.dataset.vrDocumentPath,el.dataset.vrRouterState]))`,
  );
}

// Waits until router states stop changing for three samples, so counts are read after reconciliation.
async function settled(cdp) {
  let previous = "";
  let stable = 0;
  for (let attempt = 0; attempt < 120 && stable < 3; attempt += 1) {
    await waitForAnimationFrames(cdp, "reconciliation frames", 2);
    await sleep(60);
    const current = JSON.stringify(await routerStates(cdp));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
  }
  assert(stable >= 3, "router states never settled");
  return JSON.parse(previous);
}

const liveCount = (states) => Object.values(states).filter((state) => state === "live").length;

async function clickTab(cdp, ui, path) {
  await evaluate(
    cdp,
    "tag tab for click",
    `[...document.querySelectorAll('[data-vr-tab-path]')].forEach(el=>{if(el.dataset.vrTabPath===${q(path)})el.setAttribute('data-qa-click','1');else el.removeAttribute('data-qa-click')})`,
  );
  await ui.click('[data-vr-tab-path][data-qa-click="1"]');
  await waitFor(
    cdp,
    `tab selected ${path}`,
    `document.querySelector('${SELECTED}')?.dataset.vrTabPath===${q(path)}`,
  );
}

// Each Markdown tab opens in its rendered view; the raw source editor is the QA-reachable CodeMirror.
async function editAndSave(cdp, ui, native, path, text) {
  await clickTab(cdp, ui, path);
  if (path.endsWith(".md")) {
    await waitFor(cdp, `${path} raw toggle`, `!!document.querySelector(${q(MD_RAW_TOGGLE)})`);
    await ui.click(MD_RAW_TOGGLE);
  } else {
    await waitFor(cdp, `${path} source toggle`, `!!document.querySelector(${q(HTML_SOURCE_TOGGLE)})`);
    if (!(await evaluateJson(cdp, "html source open", `!!document.querySelector('${ACTIVE} .cm-content')`)))
      await ui.click(HTML_SOURCE_TOGGLE);
  }
  await waitFor(cdp, `${path} source editor`, `!!document.querySelector('${ACTIVE} .cm-content')`);
  await ui.replace(`${ACTIVE} .cm-content`, text);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    `${path} saved exactly`,
    `(() => {
      const row = document.querySelector('${SELECTED}');
      return row && !row.querySelector('[data-vr-tab-dirty-indicator]');
    })()`,
    8000,
  );
  const disk = await native.get(`n.files[${q(path)}]`, `disk ${path}`);
  assert(disk === text, `${path}: disk bytes differ from the typed text (${String(disk).length} chars)`);
}

export async function runMixedBlockTabStress(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  const consoleErrors = [];
  const stopConsole = cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
    if (type !== "error" && type !== "assert") return;
    const message = (args ?? []).map((arg) => arg.value ?? arg.description ?? "").join(" ");
    if (!CONSOLE_IGNORE.some((text) => message.includes(text))) consoleErrors.push(message);
  });
  const stopExceptions = cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
    consoleErrors.push(exceptionDetails?.exception?.description ?? exceptionDetails?.text ?? "exception");
  });
  await evaluate(cdp, "clear storage before stress", "localStorage.clear(); sessionStorage.clear()");
  const native = await installNativeHost(cdp, {
    gateFrames: true,
    autoAcceptDialogs: true,
    files: sources,
    initialPaths: paths,
    localStorage: {
      [SETTINGS_KEY]: {
        legalAcceptanceVersion: LEGAL.acceptanceVersion,
        legalAcceptedAt: "2026-07-17T09:00:00.000Z",
        legalEligibilityBasis: "individual",
        legalMaterialSha256: LEGAL.materialSha256,
      },
    },
  });

  try {
    await native.launch("");
    await waitFor(
      cdp,
      `${TOTAL_TABS} tabs shown`,
      `document.querySelectorAll('[data-vr-tab-path]').length===${TOTAL_TABS}`,
      60_000,
    );
    const afterLaunch = await settled(cdp);
    assert(
      Object.keys(afterLaunch).length === TOTAL_TABS,
      `pane lost after launch: ${Object.keys(afterLaunch).length} of ${TOTAL_TABS}`,
    );

    // Walk every tab once, recording live count and DOM size. DOM is sampled at tab 10 and tab 30.
    let maxLive = liveCount(afterLaunch);
    let domAt10 = null;
    for (let tabNumber = 1; tabNumber <= TOTAL_TABS; tabNumber += 1) {
      await clickTab(cdp, ui, paths[tabNumber - 1]);
      const states = await settled(cdp);
      const live = liveCount(states);
      assert(
        Object.keys(states).length === TOTAL_TABS,
        `pane lost at tab ${tabNumber}: ${Object.keys(states).length}`,
      );
      assert(
        live <= LIVE_TAB_LIMIT,
        `live panes ${live} exceed ${LIVE_TAB_LIMIT} at tab ${tabNumber}`,
      );
      maxLive = Math.max(maxLive, live);
      if (tabNumber === CHECKPOINT_TAB)
        domAt10 = await evaluate(cdp, "dom count at 10", "document.getElementsByTagName('*').length");
    }
    const domAt30 = await evaluate(cdp, "dom count at 30", "document.getElementsByTagName('*').length");
    assert(domAt10 > 0 && domAt30 > 0, `dom samples not positive: ${domAt10}, ${domAt30}`);
    const domRatio = Math.round((domAt30 / domAt10) * 100) / 100;
    assert(domRatio <= DOM_GROWTH_LIMIT, `DOM grew ${domRatio}x from 10 to 30 tabs (${domAt10} -> ${domAt30})`);
    receipt.walk = { tabs: TOTAL_TABS, maxLive, liveLimit: LIVE_TAB_LIMIT, domAt10, domAt30, domRatio };

    // Edit and save four tabs; each save must reach the virtual disk exactly.
    for (const edit of EDITS) await editAndSave(cdp, ui, native, paths[edit.index], edit.text);
    receipt.saves = EDITS.map((edit) => paths[edit.index]);

    // Close the four edited tabs, checking the tab count drops by one each time.
    for (const edit of EDITS) {
      const before = await evaluate(cdp, "tab count before close", "document.querySelectorAll('[data-vr-tab-path]').length");
      await clickTab(cdp, ui, paths[edit.index]);
      await ui.shortcut("w");
      await waitFor(
        cdp,
        `tab closed ${paths[edit.index]}`,
        `document.querySelectorAll('[data-vr-tab-path]').length===${before - 1}`,
      );
    }
    const afterClose = await settled(cdp);
    assert(
      Object.keys(afterClose).length === TOTAL_TABS - EDITS.length,
      `panes after close: ${Object.keys(afterClose).length}, expected ${TOTAL_TABS - EDITS.length}`,
    );
    assert(liveCount(afterClose) <= LIVE_TAB_LIMIT, `live panes after close exceed ${LIVE_TAB_LIMIT}`);

    // Edited files on disk keep their exact saved text after their tabs are gone.
    for (const edit of EDITS) {
      const disk = await native.get(`n.files[${q(paths[edit.index])}]`, "closed disk bytes");
      assert(disk === edit.text, `closed ${paths[edit.index]}: disk bytes changed after close`);
    }

    const toasts = await evaluateJson(
      cdp,
      "toast rows",
      `[...document.querySelectorAll('.vr-toast-row')].map(el=>el.textContent.trim())`,
    );
    const errorToasts = toasts.filter((text) => ERROR_TOAST.test(text));
    assert(errorToasts.length === 0, `error toast shown: ${q(errorToasts)}`);
    assert(consoleErrors.length === 0, `console errors: ${q(consoleErrors)}`);
    receipt.errors = { toasts: errorToasts.length, consoleErrors: consoleErrors.length };
    return receipt;
  } finally {
    stopConsole();
    stopExceptions();
    await native.dispose();
    await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()").catch(() => {});
    await navigate("txt");
  }
}
