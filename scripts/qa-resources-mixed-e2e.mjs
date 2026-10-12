import {
  evaluate,
  evaluateJson,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Mixed-format stress on the same QA harness as qa-resources-e2e.mjs: no native host. Plain-text and
// Markdown tabs are untitled buffers opened by the New shortcut / New menu exactly as that file does;
// HTML comes from the QA dialog fixture (`doc=html`), the same way its census journeys open it.
// Asserts the live window never exceeds its limit, shelled tabs reactivate with their content, the JS
// heap after 30 tabs stays within a factor of the heap after 10, and no error toast or console error.
// qa-resources-e2e.mjs exports none of its helpers, so the minimum needed is re-implemented here.

const ACTIVE = '[data-vr-pane-state="active"]';
const SELECTED = '[data-vr-tab-path][aria-selected="true"]';
const LIVE_TAB_LIMIT = 8;
const TOTAL_TABS = 30;
const CHECKPOINT_TAB = 10;
// Heap after 30 mixed tabs may be at most this multiple of the heap after 10. Chosen for this journey:
// the plain-text walk in qa-resources-e2e.mjs asserts the live-window plateau and finite heap samples,
// not a heap ratio, so there is no existing factor to reuse.
const HEAP_FACTOR_LIMIT = 1.5;
const PATHS = {
  txt: "D:\\ViewRight QA\\scratch.txt",
  html: "D:\\ViewRight QA\\local-preview.html",
};
const ERROR_TOAST = /fail|error|could not|couldn.t/i;
const CONSOLE_IGNORE = ["ResizeObserver loop completed"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const roundTo2 = (value) => Math.round(value * 100) / 100;

async function routerStates(cdp) {
  return evaluateJson(
    cdp,
    "router states",
    `Object.fromEntries([...document.querySelectorAll('[data-vr-document-path]')].map(el=>[el.dataset.vrDocumentPath,el.dataset.vrRouterState]))`,
  );
}

// Wait until the after-paint live/shell reconciliation has stopped changing anything.
async function settled(cdp) {
  let previous = "";
  let stable = 0;
  for (let attempt = 0; attempt < 80 && stable < 3; attempt += 1) {
    await waitForAnimationFrames(cdp, "reconciliation frames", 2);
    await sleep(60);
    const current = JSON.stringify(await routerStates(cdp));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
  }
  assert(stable >= 3, "router states never settled");
  return JSON.parse(previous);
}

const liveSet = (states) =>
  Object.entries(states)
    .filter(([, state]) => state === "live")
    .map(([path]) => path);

const census = (cdp) => evaluateJson(cdp, "resource census", "window.__viewrightResourceCensus()");

async function activePath(cdp) {
  return evaluateJson(
    cdp,
    "selected tab",
    `document.querySelector('${SELECTED}')?.dataset.vrTabPath ?? null`,
  );
}

// Used JS heap after a forced collection, in MB rounded to one decimal.
async function heapUsedMb(cdp) {
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  return Math.round((usedSize / (1024 * 1024)) * 10) / 10;
}

// Same as qa-resources-e2e.mjs: a New text buffer via the shortcut, waiting for the count and a CodeMirror
// pane in the active tab.
async function newTextTab(cdp, ui, expectedCount) {
  await ui.shortcut("n");
  await waitFor(
    cdp,
    `new text buffer tab ${expectedCount}`,
    `document.querySelectorAll('[data-vr-tab-path]').length===${expectedCount}&&!!document.querySelector('${ACTIVE} .cm-content')`,
  );
}

// Same as qa-resources-e2e.mjs: a New-menu item from the sidebar, waiting for the count.
async function newFromMenu(cdp, ui, label, expectedCount) {
  await waitFor(cdp, "New menu closed", `!document.querySelector('[role="menu"]')`);
  await ui.button("New", "aside");
  await ui.button(label);
  await waitFor(
    cdp,
    `${label} tab`,
    `document.querySelectorAll('[data-vr-tab-path]').length===${expectedCount}`,
  );
}

// Same as qa-resources-e2e.mjs: the QA dialog answers with the fixture named by `doc`.
async function openFixture(cdp, ui, key, expectedCount) {
  await evaluate(
    cdp,
    "select QA dialog fixture",
    `(()=>{const u=new URL(location.href);u.searchParams.set('doc',${JSON.stringify(key)});history.replaceState(null,'',u);return true;})()`,
  );
  await ui.shortcut("o");
  await waitFor(
    cdp,
    `${key} opened`,
    `document.querySelectorAll('[data-vr-tab-path]').length===${expectedCount}&&document.querySelector('${SELECTED}')?.dataset.vrTabPath===${JSON.stringify(PATHS[key])}`,
  );
}

async function clickTab(cdp, ui, path) {
  await evaluate(
    cdp,
    "tag tab for click",
    `[...document.querySelectorAll('[data-vr-tab-path]')].forEach(el=>{if(el.dataset.vrTabPath===${JSON.stringify(path)})el.setAttribute('data-qa-click','1');else el.removeAttribute('data-qa-click')})`,
  );
  await ui.click('[data-vr-tab-path][data-qa-click="1"]');
  await waitFor(
    cdp,
    `tab selected ${path}`,
    `document.querySelector('${SELECTED}')?.dataset.vrTabPath===${JSON.stringify(path)}`,
  );
}

// Same as qa-resources-e2e.mjs freshLaunch: clear storage, then navigate to the QA fixture page and
// accept the beforeunload prompt that unsaved buffers raise.
async function freshLaunch(cdp, navigate, doc) {
  try {
    await evaluate(cdp, "clear session storage", `(()=>{localStorage.clear();return true;})()`);
  } catch {
    // First launch: no page yet.
  }
  const stopDialogs = cdp.on("Page.javascriptDialogOpening", ({ type }) => {
    if (type === "beforeunload")
      void cdp.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
  });
  try {
    await navigate(doc);
  } finally {
    stopDialogs();
  }
}

// Tab k (1-based) for k >= 3: odd k is a plain-text buffer, even k is a Markdown buffer, so the first
// text and the first Markdown buffer are tabs 3 and 4 and are the reactivation probes.
const TEXT_PROBE_MARKER = "mixed marker text";
const MD_PROBE_MARKER = "mixed marker markdown";
// Distinctive text in the `html` fixture (src/state/browserQa.ts, the h1 of local-preview.html).
const HTML_PROBE_TEXT = "Local HTML preview";
// Interactive preview as qa-html-authoring.mjs selects it: its srcdoc includes the expected text.
const interactiveShown = (text) =>
  `!!document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]')&&(document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc')??'').includes(${JSON.stringify(text)})`;

// Opens 30 mixed tabs and checks the window bound, reactivation and heap growth on the way.
export async function runMixedTabStress(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};

  const consoleErrors = [];
  const stopConsole = cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
    if (type !== "error" && type !== "assert") return;
    const message = (args ?? []).map((arg) => arg.value ?? arg.description ?? "").join(" ");
    if (!CONSOLE_IGNORE.some((text) => message.includes(text))) consoleErrors.push(message);
  });
  const stopExceptions = cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
    consoleErrors.push(
      exceptionDetails?.exception?.description ?? exceptionDetails?.text ?? "exception",
    );
  });

  try {
    // Tab 1: the launched TXT file, as the resources journeys start.
    await freshLaunch(cdp, navigate, "txt");
    await waitFor(cdp, "launch pane live", `document.querySelector('${ACTIVE} .cm-content')`);
    await settled(cdp);

    // Tab 2: the HTML fixture from the QA dialog (the only HTML fixture this harness serves).
    await openFixture(cdp, ui, "html", 2);
    await settled(cdp);
    // Same check as qa-html-authoring.mjs interactiveReady: the Interactive preview iframe in the active
    // pane, whose srcdoc includes the fixture text (never equality, since the app stamps srcdoc).
    await waitFor(
      cdp,
      "html interactive preview before eviction",
      interactiveShown(HTML_PROBE_TEXT),
    );

    let maxLive = 0;
    let heap10 = null;
    let textProbe = null;
    let mdProbe = null;
    for (let tabNumber = 3; tabNumber <= TOTAL_TABS; tabNumber += 1) {
      if (tabNumber % 2 === 1) {
        await newTextTab(cdp, ui, tabNumber);
        if (tabNumber === 3) {
          textProbe = await activePath(cdp);
          await ui.replace(`${ACTIVE} .cm-content`, TEXT_PROBE_MARKER);
        }
      } else {
        await newFromMenu(cdp, ui, "New Markdown", tabNumber);
        await waitFor(
          cdp,
          "markdown editor",
          `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
        );
        if (tabNumber === 4) {
          mdProbe = await activePath(cdp);
          await ui.click('button[aria-label="Show raw Markdown source"]');
          await ui.replace(`${ACTIVE} .cm-content`, `# Mixed md\n\n${MD_PROBE_MARKER}\n`);
        }
      }
      const states = await settled(cdp);
      const live = liveSet(states).length;
      const { live: censusLive } = await census(cdp);
      assert(
        Object.keys(states).length === tabNumber,
        `pane lost at tab ${tabNumber}: ${Object.keys(states).length}`,
      );
      assert(
        live <= LIVE_TAB_LIMIT && censusLive <= LIVE_TAB_LIMIT,
        `live panes ${live} (census ${censusLive}) exceed ${LIVE_TAB_LIMIT} at tab ${tabNumber}`,
      );
      maxLive = Math.max(maxLive, live);
      if (tabNumber === CHECKPOINT_TAB) heap10 = await heapUsedMb(cdp);
    }
    assert(textProbe && mdProbe, "reactivation probes were not recorded");

    // Plateau: the oldest tabs of each format are shelled at 30 tabs.
    const finalStates = await settled(cdp);
    const heap30 = await heapUsedMb(cdp);
    assert(
      heap10 !== null && heap10 > 0 && heap30 > 0,
      `heap samples not positive: ${heap10}, ${heap30}`,
    );
    const heapRatio = roundTo2(heap30 / heap10);
    assert(
      heapRatio <= HEAP_FACTOR_LIMIT,
      `heap grew ${heapRatio}x from 10 to 30 tabs (${heap10} -> ${heap30} MB), limit ${HEAP_FACTOR_LIMIT}x`,
    );
    receipt.plateau = {
      tabs: TOTAL_TABS,
      live: liveSet(finalStates).length,
      liveLimit: LIVE_TAB_LIMIT,
      maxLive,
      formats: { txt: 15, md: 14, html: 1 },
    };
    receipt.heap = {
      at10Mb: heap10,
      at30Mb: heap30,
      ratio: heapRatio,
      factorLimit: HEAP_FACTOR_LIMIT,
    };

    // Reactivation: each shelled probe mounts again and shows its own content.
    assert(
      [textProbe, mdProbe, PATHS.html].every((path) => finalStates[path] !== "live"),
      `probe still live before reactivation: ${JSON.stringify(finalStates)}`,
    );
    await clickTab(cdp, ui, textProbe);
    await waitFor(
      cdp,
      "text probe content shown",
      `document.querySelector('${ACTIVE} .cm-content')?.textContent.includes(${JSON.stringify(TEXT_PROBE_MARKER)})===true`,
    );
    const afterText = await settled(cdp);
    await clickTab(cdp, ui, mdProbe);
    await waitFor(
      cdp,
      "markdown probe content shown",
      `document.querySelector('${ACTIVE}')?.textContent.includes(${JSON.stringify(MD_PROBE_MARKER)})===true`,
    );
    const afterMd = await settled(cdp);
    await clickTab(cdp, ui, PATHS.html);
    await waitFor(cdp, "html probe content shown", interactiveShown(HTML_PROBE_TEXT));
    const afterHtml = await settled(cdp);
    assert(
      afterText[textProbe] === "live" &&
        afterMd[mdProbe] === "live" &&
        afterHtml[PATHS.html] === "live",
      `probes not live after reactivation: ${JSON.stringify([afterText, afterMd, afterHtml])}`,
    );
    receipt.reactivated = {
      txt: { before: finalStates[textProbe], after: afterText[textProbe] },
      md: { before: finalStates[mdProbe], after: afterMd[mdProbe] },
      html: { before: finalStates[PATHS.html], after: afterHtml[PATHS.html] },
    };

    // No error toast and no console error or exception across the whole run.
    const toasts = await evaluateJson(
      cdp,
      "toast rows",
      `[...document.querySelectorAll('.vr-toast-row')].map(el=>el.textContent.trim())`,
    );
    const errorToasts = toasts.filter((text) => ERROR_TOAST.test(text));
    assert(errorToasts.length === 0, `error toast shown: ${JSON.stringify(errorToasts)}`);
    assert(consoleErrors.length === 0, `console errors: ${JSON.stringify(consoleErrors)}`);
    receipt.errors = { toasts: errorToasts.length, consoleErrors: consoleErrors.length };
    return receipt;
  } finally {
    stopConsole();
    stopExceptions();
    await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()").catch(
      () => {},
    );
    // Leave a clean QA page behind for the next journey in the same browser.
    await navigate("txt");
  }
}
