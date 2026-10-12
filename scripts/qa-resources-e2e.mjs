import { createServer } from "node:http";
import {
  evaluate,
  evaluateJson,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Resource, mount-policy, warm-order & launch-restore outcomes, observed on the running app:
// `data-vr-router-state` (live | shell | deferred) on each document pane, the dev/QA census hook
// `window.__viewrightResourceCensus()`, tab-strip order/selection, and localStorage persistence.

const ACTIVE = '[data-vr-pane-state="active"]';
const SELECTED = '[data-vr-tab-path][aria-selected="true"]';
const LIVE_TAB_LIMIT = 8;
// Walk points where the per-tab memory receipt is sampled (the 1-tab point is taken at launch).
const MEMORY_WALK_TABS = [LIVE_TAB_LIMIT, 20, 50];
const PATHS = {
  txt: "D:\\ViewRight QA\\scratch.txt",
  html: "D:\\ViewRight QA\\local-preview.html",
  pdf: "D:\\ViewRight QA\\linked.pdf",
  image: "D:\\ViewRight QA\\sample.svg",
  mdx: "D:\\ViewRight QA\\runtime.mdx",
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function tabPaths(cdp) {
  return evaluateJson(
    cdp,
    "tab strip order",
    `[...document.querySelectorAll('[data-vr-tab-path]')].map(el=>el.dataset.vrTabPath)`,
  );
}

async function activePath(cdp) {
  return evaluateJson(
    cdp,
    "selected tab",
    `document.querySelector('${SELECTED}')?.dataset.vrTabPath ?? null`,
  );
}

// Router state per document pane: live (router mounted), shell (visited, evicted), deferred.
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

async function newTextTab(cdp, ui, expectedCount) {
  await ui.shortcut("n");
  await waitFor(
    cdp,
    `new text buffer tab ${expectedCount}`,
    `document.querySelectorAll('[data-vr-tab-path]').length===${expectedCount}&&!!document.querySelector('${ACTIVE} .cm-content')`,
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

// Open a fixture through the real Open-file command (⌘O); the QA dialog mock answers with the
// fixture named by the `doc` query parameter.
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

// Untitled buffers, drafts, warm order and diagnostics persist across launches by design; start each
// journey from a pristine profile.
async function freshLaunch(cdp, navigate, doc) {
  try {
    await evaluate(cdp, "clear session storage", `(()=>{localStorage.clear();return true;})()`);
  } catch {
    // First launch: no page yet.
  }
  // Leaving a page with unsaved buffers raises the native beforeunload prompt; accept it.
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

const census = (cdp) => evaluateJson(cdp, "resource census", "window.__viewrightResourceCensus()");

// Used JS heap after a forced collection, in MB rounded to one decimal, so garbage from an earlier
// sample does not inflate the next one.
async function heapUsedMb(cdp) {
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  return Math.round((usedSize / (1024 * 1024)) * 10) / 10;
}

// DOM node count from the Memory domain; null when it does not answer, so it never fails the journey.
async function domNodeCount(cdp) {
  try {
    const { nodes } = await cdp.send("Memory.getDOMCounters");
    return typeof nodes === "number" ? nodes : null;
  } catch {
    return null;
  }
}

// One settled point of a walk. Live comes from the same census the walk asserts on; shelled is every
// open tab without a live router.
async function memorySample(cdp, tabs) {
  const { live } = await census(cdp);
  return {
    tabs,
    live,
    shelled: tabs - live,
    heapMb: await heapUsedMb(cdp),
    domNodes: await domNodeCount(cdp),
  };
}

// Revisit warmth, MRU window bound, plateau under a long walk, and rapid-switch convergence.
export async function runTabLivenessWindow(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  await freshLaunch(cdp, navigate, "txt");
  const a = PATHS.txt;
  await waitFor(cdp, "launch pane live", `document.querySelector('${ACTIVE} .cm-content')`);
  await settled(cdp);
  const memorySamples = [await memorySample(cdp, 1)];

  // A -> B -> C -> A: A is still a live router while C is active, so revisiting never cold-mounts.
  await newTextTab(cdp, ui, 2);
  await newTextTab(cdp, ui, 3);
  let states = await settled(cdp);
  const [, , c] = await tabPaths(cdp);
  assert(states[a] === "live", `A cold after A-B-C: ${JSON.stringify(states)}`);
  await clickTab(cdp, ui, a);
  states = await settled(cdp);
  assert(
    liveSet(states).length === 3 && states[a] === "live" && states[c] === "live",
    `A-B-C-A revisit not warm: ${JSON.stringify(states)}`,
  );
  receipt.revisit = { a: states[a], c: states[c] };

  // Walk to 50 tabs. After each settle only the LIVE_TAB_LIMIT most-recent tabs hold a live router,
  // every older tab keeps a lightweight shell/deferred pane and no tab loses its pane.
  const recent = [a];
  let plateauChecks = 0;
  let tabCount = 3;
  const order = await tabPaths(cdp);
  for (const path of order.slice(1)) recent.unshift(path);
  recent.unshift(recent.splice(recent.indexOf(a), 1)[0]);
  while (tabCount < 50) {
    tabCount += 1;
    await newTextTab(cdp, ui, tabCount);
    recent.unshift((await activePath(cdp)) ?? "");
    states = await settled(cdp);
    const live = liveSet(states);
    const paneCount = Object.keys(states).length;
    assert(paneCount === tabCount, `pane lost at ${tabCount}: ${paneCount}`);
    assert(
      live.length === Math.min(tabCount, LIVE_TAB_LIMIT),
      `live count ${live.length} at ${tabCount} tabs`,
    );
    plateauChecks += 1;
    if (MEMORY_WALK_TABS.includes(tabCount)) memorySamples.push(await memorySample(cdp, tabCount));
  }
  const expectedLive = recent.slice(0, LIVE_TAB_LIMIT);
  assert(
    JSON.stringify([...liveSet(states)].sort()) === JSON.stringify([...expectedLive].sort()),
    `live set is not the 8 most recent: ${JSON.stringify(states)}`,
  );
  assert(
    states[recent[LIVE_TAB_LIMIT]] !== "live" && states[a] !== "live",
    "aged-out tab still live",
  );
  const walked = await census(cdp);
  assert(
    walked.byKind["codemirror-view"] === LIVE_TAB_LIMIT && walked.live === LIVE_TAB_LIMIT,
    `census plateau ${JSON.stringify(walked)}`,
  );
  receipt.plateau = { tabs: tabCount, live: liveSet(states).length, plateauChecks };

  // Per-tab heap from the walk samples. Every tab opened by this journey is a TXT CodeMirror pane
  // (the launched scratch.txt plus untitled text buffers), so these are light-document numbers only.
  const [oneTab, limitTabs, maxTabs] = [1, LIVE_TAB_LIMIT, 50].map((tabs) =>
    memorySamples.find((sample) => sample.tabs === tabs),
  );
  assert(
    memorySamples.length === 4 &&
      [oneTab, limitTabs, maxTabs].every(Boolean) &&
      memorySamples.every(
        (sample) =>
          Number.isFinite(sample.heapMb) &&
          (sample.domNodes === null || Number.isFinite(sample.domNodes)),
      ),
    `memory samples missing or not finite: ${JSON.stringify(memorySamples)}`,
  );
  const roundTo2 = (value) => Math.round(value * 100) / 100;
  const heapPerLiveTabMb = roundTo2((limitTabs.heapMb - oneTab.heapMb) / (LIVE_TAB_LIMIT - 1));
  const heapPerShelledTabMb = roundTo2((maxTabs.heapMb - limitTabs.heapMb) / maxTabs.shelled);
  assert(
    Number.isFinite(heapPerLiveTabMb) && Number.isFinite(heapPerShelledTabMb),
    `per-tab memory not finite: ${heapPerLiveTabMb}, ${heapPerShelledTabMb}`,
  );
  receipt.memoryPerTab = {
    formatMix: { txt: maxTabs.tabs },
    samples: memorySamples,
    heapPerLiveTabMb,
    heapPerShelledTabMb,
  };

  // Rapid switching inside one frame converges on the final MRU window (superseded work cancelled).
  const strip = await tabPaths(cdp);
  const burst = [strip[3], strip[10], strip[4], strip[20], strip[7]];
  await evaluate(
    cdp,
    "rapid tab burst",
    `(()=>{const tabs=[...document.querySelectorAll('[data-vr-tab-path]')];for(const path of ${JSON.stringify(burst)}){tabs.find(el=>el.dataset.vrTabPath===path).click();}return true;})()`,
  );
  await waitFor(
    cdp,
    "burst final tab selected",
    `document.querySelector('${SELECTED}')?.dataset.vrTabPath===${JSON.stringify(burst.at(-1))}`,
  );
  states = await settled(cdp);
  // Only the final click of an in-frame burst commits an activation; superseded ones must leave no
  // stray live router behind.
  const finalPath = burst.at(-1) ?? "";
  recent.unshift(recent.splice(recent.indexOf(finalPath), 1)[0] ?? finalPath);
  const burstLive = liveSet(states).sort();
  assert(
    JSON.stringify(burstLive) === JSON.stringify(recent.slice(0, LIVE_TAB_LIMIT).sort()),
    `burst live set diverged: ${JSON.stringify(burstLive)}`,
  );
  assert(
    burst.slice(0, -1).every((path) => states[path] !== "live"),
    "superseded burst tab left live",
  );
  // Activation mounts the clicked pane immediately; the evicted pane's cleanup trails it by frames.
  const target = (await tabPaths(cdp)).find((path) => states[path] !== "live") ?? "";
  const frames = JSON.parse(
    await evaluate(
      cdp,
      "activation vs eviction frames",
      `(async()=>{
        const target=${JSON.stringify(target)};
        const tab=[...document.querySelectorAll('[data-vr-tab-path]')].find(el=>el.dataset.vrTabPath===target);
        const snap=()=>[...document.querySelectorAll('[data-vr-document-path]')].map(el=>[el.dataset.vrDocumentPath,el.dataset.vrRouterState]);
        const read=()=>{const s=snap();return {live:s.filter(([,v])=>v==='live').length,target:s.find(([p])=>p===target)?.[1]};};
        tab.click();
        const samples=[];
        for(let i=0;i<8;i++){await new Promise(r=>requestAnimationFrame(r));samples.push(read());}
        return JSON.stringify(samples);
      })()`,
    ),
  );
  assert(
    frames.some((f) => f.target === "live" && f.live === LIVE_TAB_LIMIT + 1),
    `eviction did not trail activation: ${JSON.stringify(frames)}`,
  );
  assert(frames.at(-1).live === LIVE_TAB_LIMIT, `window not restored: ${JSON.stringify(frames)}`);
  receipt.activation = frames.length;
  receipt.burst = { final: burst.at(-1), live: burstLive.length };
  return receipt;
}

async function loopbackWebServer() {
  const server = createServer((request, response) => {
    if (new URL(request.url ?? "/", "http://127.0.0.1").pathname !== "/live.html") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "cache-control": "no-store", "content-type": "text/html" });
    response.end("<!doctype html><title>Loopback</title><h1>Loopback preview</h1>");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Loopback fixture did not bind");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

// Real Open URL command from the sidebar; resolves once the new web tab is selected.
async function openWebTab(cdp, ui, url, expectedCount) {
  await waitFor(cdp, "previous New menu closed", `!document.querySelector('[role="menu"]')`);
  if (
    await evaluateJson(
      cdp,
      "sidebar collapsed",
      `!!document.querySelector('aside button[aria-label^="Show sidebar"]')`,
    )
  ) {
    await ui.click('aside button[aria-label^="Show sidebar"]');
    await waitFor(
      cdp,
      "sidebar expanded",
      `!!document.querySelector('aside[data-vr-sidebar="expanded"] button[title="New document"]')`,
    );
  }
  await ui.button("New", "aside");
  await waitFor(cdp, "New menu opened", `!!document.querySelector('[role="menu"]')`);
  await ui.button("Open URL…");
  await ui.replace('input[placeholder^="e.g. localhost:5173"]', url);
  await ui.button("Open", '[role="dialog"][aria-label="Open URL"]');
  await waitFor(
    cdp,
    "web tab opened",
    `document.querySelectorAll('[data-vr-tab-path]').length===${expectedCount}&&document.querySelector('${SELECTED}')?.dataset.vrTabPath.startsWith('web:')`,
  );
}

async function untitledTabs(cdp, ui, count, start) {
  await settled(cdp);
  for (let i = 1; i <= count; i += 1) await newTextTab(cdp, ui, start + i);
}

// Heap and DOM-node sample for one point of a heavy-format measurement. This is the JS heap only:
// PDF.js and image decoding keep most of their memory outside it (canvas backing stores, wasm,
// decoded bitmaps), so these figures are a floor, not the total.
async function heapSample(cdp) {
  return { heapMb: await heapUsedMb(cdp), domNodes: await domNodeCount(cdp) };
}

// Baseline a heavy tab is compared against: one freshly launched TXT tab, sampled before the heavy
// tab is opened.
async function txtBaselineSample(cdp, navigate) {
  await freshLaunch(cdp, navigate, "txt");
  await waitFor(cdp, "baseline txt live", `document.querySelector('${ACTIVE} .cm-content')`);
  await settled(cdp);
  return heapSample(cdp);
}

// One heavy format's row. A null sample marks a point this journey does not reach for that format.
function heavyCost(format, before, live, shelled) {
  const roundTo2 = (value) => Math.round(value * 100) / 100;
  return {
    format,
    beforeMb: before?.heapMb ?? null,
    liveMb: live?.heapMb ?? null,
    shelledMb: shelled?.heapMb ?? null,
    liveCostMb: before && live ? roundTo2(live.heapMb - before.heapMb) : null,
    releasedMb: live && shelled ? roundTo2(live.heapMb - shelled.heapMb) : null,
    domNodesLive: live?.domNodes ?? null,
    domNodesShelled: shelled?.domNodes ?? null,
  };
}

// Heavy documents spend 2 of the 8-slot budget and keep that cost after their runtime is released;
// active + previous always stay live.
export async function runTabLivenessHeavyWeights(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  const { server, origin } = await loopbackWebServer();
  try {
    // Same rank, same filler: a heavy PDF is shelled where a light TXT stays live.
    const pdfBefore = await txtBaselineSample(cdp, navigate);
    await freshLaunch(cdp, navigate, "pdf");
    await waitFor(
      cdp,
      "pdf runtime acquired",
      `window.__viewrightResourceCensus().byKind['pdf-document']===1`,
    );
    await settled(cdp);
    const pdfLive = await heapSample(cdp);
    await untitledTabs(cdp, ui, 7, 1);
    let states = await settled(cdp);
    assert(states[PATHS.pdf] !== "live", `heavy PDF stayed live: ${JSON.stringify(states)}`);
    assert(
      (await census(cdp)).byKind["pdf-document"] === undefined,
      "shelled PDF kept its runtime",
    );
    const pdfShelled = await heapSample(cdp);
    // Later tab switches recalculate the window; the shelled PDF is not re-admitted as a cheap tab.
    const strip = await tabPaths(cdp);
    await clickTab(cdp, ui, strip[3]);
    states = await settled(cdp);
    assert(states[PATHS.pdf] !== "live", "shelled PDF re-admitted after a tab switch");
    receipt.heavyPdf = { shelled: true, afterSwitch: states[PATHS.pdf] };
    // Revisiting it is a normal activation: it mounts again.
    await clickTab(cdp, ui, PATHS.pdf);
    await waitFor(
      cdp,
      "pdf remounted on revisit",
      `window.__viewrightResourceCensus().byKind['pdf-document']===1`,
    );

    await freshLaunch(cdp, navigate, "txt");
    await untitledTabs(cdp, ui, 7, 1);
    states = await settled(cdp);
    assert(
      states[PATHS.txt] === "live",
      `light TXT evicted at same rank: ${JSON.stringify(states)}`,
    );
    receipt.lightTxt = states[PATHS.txt];

    // MDX is intrinsically heavy.
    const mdxBefore = await txtBaselineSample(cdp, navigate);
    await freshLaunch(cdp, navigate, "mdx");
    await waitFor(
      cdp,
      "mdx iframe acquired",
      `window.__viewrightResourceCensus().byKind['mdx-iframe']===1`,
    );
    await settled(cdp);
    const mdxLive = await heapSample(cdp);
    await untitledTabs(cdp, ui, 7, 1);
    states = await settled(cdp);
    assert(states[PATHS.mdx] !== "live", `MDX stayed live: ${JSON.stringify(states)}`);
    assert((await census(cdp)).byKind["mdx-iframe"] === undefined, "shelled MDX kept its iframe");
    const mdxShelled = await heapSample(cdp);
    receipt.mdx = states[PATHS.mdx];

    // Web iframe is intrinsically heavy. The baseline is the same single TXT tab the web tab is added to.
    const webBefore = await txtBaselineSample(cdp, navigate);
    await openWebTab(cdp, ui, `${origin}/live.html`, 2);
    await waitFor(
      cdp,
      "web iframe acquired",
      `window.__viewrightResourceCensus().byKind['web-iframe']===1`,
    );
    const webPath = await activePath(cdp);
    await settled(cdp);
    const webLive = await heapSample(cdp);
    await untitledTabs(cdp, ui, 7, 2);
    states = await settled(cdp);
    assert(states[webPath] !== "live", `web tab stayed live: ${JSON.stringify(states)}`);
    assert(
      (await census(cdp)).byKind["web-iframe"] === undefined,
      "shelled web tab kept its iframe",
    );
    const webShelled = await heapSample(cdp);
    receipt.web = states[webPath];

    // Mixed ten-tab heavy session: the budget leaves exactly four heavy routers (active + previous
    // + two more); active and previous are always among them.
    await freshLaunch(cdp, navigate, "mdx");
    await openFixture(cdp, ui, "pdf", 2);
    await openFixture(cdp, ui, "html", 3);
    await openFixture(cdp, ui, "image", 4);
    for (let i = 1; i <= 5; i += 1)
      await openWebTab(cdp, ui, `${origin}/live.html?tab=${i}`, 4 + i);
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    await waitFor(
      cdp,
      "docx tab",
      `document.querySelectorAll('[data-vr-tab-path]').length===10&&!!document.querySelector('${ACTIVE} .paged-editor__pages')`,
    );
    states = await settled(cdp);
    const strip10 = await tabPaths(cdp);
    const live = liveSet(states);
    assert(strip10.length === 10 && Object.keys(states).length === 10, "ten tabs expected");
    assert(live.length === 4, `mixed heavy window live ${live.length}: ${JSON.stringify(states)}`);
    assert(
      states[strip10[9]] === "live" && states[strip10[8]] === "live",
      "active/previous not live",
    );
    const heavy = await census(cdp);
    receipt.mixed = { live: live.length, heavy: heavy.heavy };

    // Per-format weight rows. Shelled samples hold seven extra untitled TXT buffers (opened to push the
    // heavy tab out), so releasedMb is net of those buffers, not a pure runtime figure. HTML, image and
    // DOCX open only in the mixed session above, which has no single-tab baseline and no per-format
    // shelled point, so their rows stay null rather than mixing formats.
    const heavyMemory = [
      heavyCost("pdf", pdfBefore, pdfLive, pdfShelled),
      heavyCost("mdx", mdxBefore, mdxLive, mdxShelled),
      heavyCost("web", webBefore, webLive, webShelled),
      heavyCost("html", null, null, null),
      heavyCost("image", null, null, null),
      heavyCost("docx", null, null, null),
    ];
    assert(
      heavyMemory.every((row) =>
        [row.beforeMb, row.liveMb, row.shelledMb, row.domNodesLive, row.domNodesShelled].every(
          (value) => value === null || Number.isFinite(value),
        ),
      ),
      `heavy memory samples not finite: ${JSON.stringify(heavyMemory)}`,
    );
    receipt.heavyMemory = heavyMemory;
    return receipt;
  } finally {
    server.close();
  }
}

const tabDirty = (path) =>
  `!![...document.querySelectorAll('[data-vr-tab-path]')].find(el=>el.dataset.vrTabPath===${JSON.stringify(path)})?.querySelector('[data-vr-tab-dirty-indicator]')`;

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

// Dirty state decides eviction: unsaved DOCX edits pin their router, TXT/Markdown drafts and rotated
// images may leave the live window without losing a single edit.
export async function runDirtyPaneEviction(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  await freshLaunch(cdp, navigate, "txt");
  await settled(cdp);

  // DOCX with unsaved edits.
  await newFromMenu(cdp, ui, "New DOCX", 2);
  await waitFor(cdp, "docx editor", `!!document.querySelector('${ACTIVE} .paged-editor__pages')`);
  const docxPath = await activePath(cdp);
  await ui.click(`${ACTIVE} .paged-editor__pages`);
  await cdp.send("Input.insertText", { text: "pinned docx edit" });
  await waitFor(cdp, "docx dirty", tabDirty(docxPath));
  let c = await census(cdp);
  assert(c.pinnedDirty === 1 && c.byFormat.docx.pinnedDirty === 1, "docx not reported pinned");

  // Markdown and TXT drafts.
  await newFromMenu(cdp, ui, "New Markdown", 3);
  await waitFor(
    cdp,
    "markdown editor",
    `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
  );
  const mdPath = await activePath(cdp);
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await ui.replace(`${ACTIVE} .cm-content`, "# Evicted notes\n\nmarkdown draft body\n");
  await waitFor(cdp, "markdown dirty", tabDirty(mdPath));
  await newTextTab(cdp, ui, 4);
  const txtPath = await activePath(cdp);
  await ui.replace(`${ACTIVE} .cm-content`, "txt draft body");
  await waitFor(cdp, "txt dirty", tabDirty(txtPath));

  await untitledTabs(cdp, ui, 12, 4);
  const states = await settled(cdp);
  assert(states[docxPath] === "live", `dirty DOCX evicted: ${JSON.stringify(states)}`);
  assert(
    states[mdPath] !== "live" && states[txtPath] !== "live",
    `dirty text drafts held live: ${JSON.stringify(states)}`,
  );
  c = await census(cdp);
  assert(c.byKind["docx-editor"] === 1 && c.pinnedDirty === 1, "docx runtime released while dirty");
  receipt.evicted = { docx: states[docxPath], md: states[mdPath], txt: states[txtPath] };

  // Every shelled draft remounts with its exact bytes and still reads dirty.
  await clickTab(cdp, ui, txtPath);
  await waitFor(
    cdp,
    "txt draft restored on revisit",
    `[...document.querySelectorAll('${ACTIVE} .cm-line')].map(e=>e.textContent).join('\\n')==='txt draft body'&&${tabDirty(txtPath)}`,
  );
  await clickTab(cdp, ui, mdPath);
  await waitFor(
    cdp,
    "markdown draft restored on revisit",
    `document.querySelector('${ACTIVE} h1')?.textContent==='Evicted notes'&&${tabDirty(mdPath)}`,
  );
  await clickTab(cdp, ui, docxPath);
  await waitFor(
    cdp,
    "docx edit intact",
    `document.querySelector('${ACTIVE} .paged-editor__pages')?.textContent.includes('pinned docx edit')&&${tabDirty(docxPath)}`,
  );

  // HTML source edits live in the app-owned HTML registry, so the dirty page may be shelled too.
  await freshLaunch(cdp, navigate, "html");
  await settled(cdp);
  await ui.click('button[title="Toggle source"]');
  await waitFor(cdp, "html source editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  const htmlSource = "<!doctype html><title>Edited</title><p>edited html marker</p>";
  await ui.replace(`${ACTIVE} .cm-content`, htmlSource);
  await waitFor(cdp, "html dirty", tabDirty(PATHS.html));
  await untitledTabs(cdp, ui, 12, 1);
  const htmlStates = await settled(cdp);
  assert(htmlStates[PATHS.html] !== "live", "dirty HTML source held live");
  await clickTab(cdp, ui, PATHS.html);
  await waitFor(
    cdp,
    "html edit recovered",
    `${tabDirty(PATHS.html)}&&document.querySelector('${ACTIVE} iframe')?.getAttribute('srcdoc')?.includes('edited html marker')`,
  );
  receipt.html = { evicted: htmlStates[PATHS.html] };

  // Rotated image: its edit recipe lives outside the pane, so it is evictable and reloads dirty.
  await freshLaunch(cdp, navigate, "image");
  await settled(cdp);
  await ui.click('button[title="Rotate right"]');
  await waitFor(cdp, "image dirty", tabDirty(PATHS.image));
  c = await census(cdp);
  assert(
    c.byFormat.image.evictableDirty === 1 && c.byFormat.image.pinnedDirty === 0,
    `image dirty split ${JSON.stringify(c.byFormat.image)}`,
  );
  await untitledTabs(cdp, ui, 12, 1);
  const imageStates = await settled(cdp);
  assert(imageStates[PATHS.image] !== "live", "rotated image pinned in the live window");
  c = await census(cdp);
  assert(c.byKind["image-viewer"] === undefined, "evicted image kept its viewer");
  await clickTab(cdp, ui, PATHS.image);
  await waitFor(cdp, "rotated image recovered dirty", `${tabDirty(PATHS.image)}`);
  receipt.image = { evicted: imageStates[PATHS.image] };

  // An open block draft is editor-owned state outside the app-owned source: its tab stays live
  // past the window, and the block editor returns with its uncommitted text. (A text draft above
  // may shell; only the block draft protects its tab.)
  await freshLaunch(cdp, navigate, "md");
  await settled(cdp);
  const blockPath = await activePath(cdp);
  const preview = `${ACTIVE} [data-vr-protected-preview="code-raw-fallback"]`;
  const area = '[data-testid="md-code-content"]';
  await waitFor(
    cdp,
    "protected block edit control mounted",
    `!!document.querySelector('${preview} button[title^="Edit"]')`,
  );
  for (let attempt = 0; ; attempt += 1) {
    const point = await evaluateJson(
      cdp,
      "protected hover point",
      `(()=>{const e=document.querySelector('${preview}');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2+${attempt * 3},y:r.y+r.height/2};})()`,
    );
    await mouseMove(cdp, point.x, point.y);
    try {
      await waitFor(
        cdp,
        "protected edit control interactive",
        `getComputedStyle(document.querySelector('${preview} button[title^="Edit"]')).pointerEvents==="auto"`,
        8000,
      );
      break;
    } catch (error) {
      if (attempt >= 3) throw error;
    }
  }
  await ui.click(`${preview} button[title^="Edit"]`);
  await waitFor(cdp, "block draft editor open", `!!document.querySelector('${area}')`);
  const blockText = "uncommitted block draft text";
  await ui.replace(area, blockText);
  await waitFor(
    cdp,
    "block draft text typed",
    `document.querySelector('${area}')?.value===${JSON.stringify(blockText)}&&${tabDirty(blockPath)}`,
  );
  await untitledTabs(cdp, ui, 12, 1);
  const blockStates = await settled(cdp);
  assert(
    blockStates[blockPath] === "live",
    `tab with an open block draft was shelled: ${JSON.stringify(blockStates)}`,
  );
  await clickTab(cdp, ui, blockPath);
  await waitFor(
    cdp,
    "block editor and uncommitted text intact",
    `document.querySelector('${ACTIVE} ${area}')?.value===${JSON.stringify(blockText)}&&${tabDirty(blockPath)}`,
  );
  receipt.blockDraft = { whileAway: blockStates[blockPath] };
  return receipt;
}

async function closeActiveTab(cdp, ui, remaining) {
  await ui.shortcut("w");
  await waitFor(
    cdp,
    `tab closed, ${remaining} left`,
    `document.querySelectorAll('[data-vr-tab-path]').length===${remaining}`,
  );
}

// The census shows what is really allocated: light vs heavy runtimes by format, caller-supplied byte
// estimates, the pinned/evictable dirty split, and a full return to zero once every tab is closed.
export async function runResourceCensusOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  const { server, origin } = await loopbackWebServer();
  try {
    await freshLaunch(cdp, navigate, "txt");
    await settled(cdp);
    let c = await census(cdp);
    assert(
      c.live === 1 && c.heavy === 0 && c.byKind["codemirror-view"] === 1,
      `txt is light: ${JSON.stringify(c)}`,
    );
    assert(c.byFormat.txt.live === 1 && c.byFormat.txt.estimatedBytes === 0, "txt estimate");

    // Many light panes still read as light: eight live TXT editors, zero heavy runtimes.
    await untitledTabs(cdp, ui, 8, 1);
    await settled(cdp);
    c = await census(cdp);
    assert(
      c.byKind["codemirror-view"] === 8 && c.heavy === 0 && c.byFormat.txt.live === 8,
      `eight light panes: ${JSON.stringify(c)}`,
    );
    receipt.light = { editors: c.byKind["codemirror-view"], heavy: c.heavy };

    // Heavy runtimes by format as each viewer opens, attributed to the format that owns them.
    // Each viewer's runtimes are owned by its format; the live heavy window then ages earlier ones out.
    const heavyByFormat = {};
    const snapshot = async (name, ready) => {
      await waitFor(cdp, `${name} runtimes acquired`, ready);
      const snap = await census(cdp);
      heavyByFormat[name] = snap.byFormat[name]?.heavy;
      const sum = Object.values(snap.byFormat).reduce((total, f) => total + f.heavy, 0);
      assert(snap.heavy === sum, `${name}: heavy total ${snap.heavy} != per-format ${sum}`);
      return snap;
    };
    await openFixture(cdp, ui, "pdf", 10);
    let snap = await snapshot(
      "pdf",
      `(()=>{const f=window.__viewrightResourceCensus().byFormat.pdf;return f&&f.live>=2&&f.heavy===f.live})()`,
    );
    assert(snap.byFormat.pdf.heavy >= 2, "pdf document + worker are heavy");
    // Page canvases report width x height x 4 bytes each; the census sums exactly those estimates.
    await waitFor(
      cdp,
      "pdf page canvases acquired",
      `window.__viewrightResourceCensus().byKind['pdf-page-canvas']>=2`,
    );
    const pdfBytes = await evaluateJson(
      cdp,
      "pdf canvas bytes",
      `(()=>{const canvases=[...document.querySelectorAll('${ACTIVE} canvas')];return {count:canvases.length,bytes:canvases.reduce((t,c)=>t+c.width*c.height*4,0),census:window.__viewrightResourceCensus()}})()`,
    );
    assert(
      pdfBytes.count === pdfBytes.census.byKind["pdf-page-canvas"] &&
        pdfBytes.census.byFormat.pdf.estimatedBytes === pdfBytes.bytes &&
        pdfBytes.bytes > 0,
      `pdf estimates ${JSON.stringify(pdfBytes)}`,
    );
    receipt.pdfBytes = pdfBytes.bytes;
    await openFixture(cdp, ui, "image", 11);
    snap = await snapshot(
      "image",
      `window.__viewrightResourceCensus().byFormat.image?.estimatedBytes>0`,
    );
    assert((snap.byFormat.txt?.estimatedBytes ?? 0) === 0, "light txt reported bytes");
    await openFixture(cdp, ui, "html", 12);
    await snapshot("html", `window.__viewrightResourceCensus().byKind['html-iframe']===1`);
    await openFixture(cdp, ui, "mdx", 13);
    snap = await snapshot("mdx", `window.__viewrightResourceCensus().byKind['mdx-iframe']===1`);
    assert(snap.byFormat.mdx.heavy === 1, "mdx iframe not owned as heavy");
    await openWebTab(cdp, ui, `${origin}/live.html`, 14);
    snap = await snapshot("web", `window.__viewrightResourceCensus().byKind['web-iframe']===1`);
    assert(snap.byFormat.web.heavy === 1, "web iframe not owned as heavy");
    assert((snap.byFormat.txt?.heavy ?? 0) === 0, "txt panes counted heavy");
    receipt.heavy = heavyByFormat;
    // Close every viewer tab, back to the eight untitled buffers: heavy runtimes all released.
    for (let remaining = 13; remaining >= 9; remaining -= 1)
      await closeActiveTab(cdp, ui, remaining);
    await settled(cdp);
    await waitFor(cdp, "heavy runtimes released", `window.__viewrightResourceCensus().heavy===0`);

    // Dirty split: unsaved DOCX pins, a rotated image is merely evictable, both visible per format.
    await openFixture(cdp, ui, "image", 10);
    await ui.click('button[title="Rotate right"]');
    await waitFor(cdp, "image dirty", tabDirty(PATHS.image));
    await newFromMenu(cdp, ui, "New DOCX", 11);
    await waitFor(cdp, "docx editor", `!!document.querySelector('${ACTIVE} .paged-editor__pages')`);
    await ui.click(`${ACTIVE} .paged-editor__pages`);
    await cdp.send("Input.insertText", { text: "census" });
    await waitFor(
      cdp,
      "docx pinned in census",
      `window.__viewrightResourceCensus().byFormat.docx?.pinnedDirty===1`,
    );
    c = await census(cdp);
    assert(
      c.byFormat.docx.pinnedDirty === 1 &&
        c.byFormat.docx.evictableDirty === 0 &&
        c.byFormat.image.pinnedDirty === 0 &&
        c.byFormat.image.evictableDirty === 1 &&
        c.pinnedDirty === 1 &&
        c.evictableDirty === 1,
      `dirty split ${JSON.stringify(c)}`,
    );
    receipt.dirty = { pinned: c.pinnedDirty, evictable: c.evictableDirty };
  } finally {
    server.close();
  }
  return receipt;
}

// A stress run asserts no leak: after repeated open/close cycles and a final close-all, nothing is
// live and every acquisition has a matching release.
export async function runResourceCensusLeakFree(cdp, navigate) {
  const ui = workflowActions(cdp);
  await freshLaunch(cdp, navigate, "txt");
  await settled(cdp);
  for (let cycle = 0; cycle < 20; cycle += 1) {
    await openFixture(cdp, ui, "html", 2);
    await waitFor(
      cdp,
      "html iframe live",
      `window.__viewrightResourceCensus().byKind['html-iframe']===1`,
    );
    await closeActiveTab(cdp, ui, 1);
  }
  await openFixture(cdp, ui, "pdf", 2);
  await openFixture(cdp, ui, "image", 3);
  await closeActiveTab(cdp, ui, 2);
  await closeActiveTab(cdp, ui, 1);
  await closeActiveTab(cdp, ui, 0).catch(() => {});
  await waitFor(
    cdp,
    "census drained",
    `(()=>{const c=window.__viewrightResourceCensus();return c.live===0&&c.heavy===0})()`,
  );
  const c = await census(cdp);
  assert(
    c.totals.acquired === c.totals.released && c.totals.acquired >= 20,
    `leak: ${JSON.stringify(c.totals)}`,
  );
  return { totals: c.totals };
}

const WARM_KEY = "vr.session.tab-warm-order";

// Relaunch (same profile) and record the order in which restored background tabs become live.
async function relaunchWarmOrder(cdp, navigate, seed) {
  await evaluate(
    cdp,
    "seed warm order",
    `(()=>{${
      seed === null
        ? `localStorage.removeItem(${JSON.stringify(WARM_KEY)})`
        : `localStorage.setItem(${JSON.stringify(WARM_KEY)},${JSON.stringify(seed)})`
    };return true;})()`,
  );
  await navigate("txt");
  const seen = [];
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline && seen.length < 7) {
    const states = await routerStates(cdp);
    for (const [path, state] of Object.entries(states))
      if (state === "live" && !seen.includes(path)) seen.push(path);
    await sleep(40);
  }
  return seen;
}

// Warming is speculative and any user/state change cancels the rest of the walk, so a relaunch may
// be cut short. Every attempt must follow the expected order as a prefix; at least one must finish.
async function expectWarmSequence(cdp, navigate, seed, expectedAfterLaunch, label) {
  let best = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const seen = await relaunchWarmOrder(cdp, navigate, seed);
    const tail = seen.slice(1);
    assert(
      JSON.stringify(tail) === JSON.stringify(expectedAfterLaunch.slice(0, tail.length)),
      `${label} warm sequence ${JSON.stringify(seen)}`,
    );
    if (tail.length > best.length) best = tail;
    if (tail.length === expectedAfterLaunch.length) return seen;
  }
  throw new Error(`${label}: warm walk never completed, best ${JSON.stringify(best)}`);
}

// Restored tabs warm in saved activation order, then by proximity to the active tab; corrupt or
// stale saved order is ignored; the saved order is unique and bounded.
export async function runTabWarmOrderRestore(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  await freshLaunch(cdp, navigate, "txt");
  await settled(cdp);
  await untitledTabs(cdp, ui, 6, 1);
  const [launch, ...buffers] = await tabPaths(cdp);
  assert(launch === PATHS.txt && buffers.length === 6, "launch file plus six buffers expected");
  const [u1, u2, u3, u4, u5, u6] = buffers;
  for (const path of [u5, u2, u4]) await clickTab(cdp, ui, path);
  await settled(cdp);
  const expectedSaved = [u4, u2, u5, u6, u3, u1, launch];
  await waitFor(
    cdp,
    "activation order persisted",
    `localStorage.getItem(${JSON.stringify(WARM_KEY)})===${JSON.stringify(JSON.stringify(expectedSaved))}`,
  );
  receipt.saved = expectedSaved;

  // After relaunch the launched file owns activation and untitled buffers restore ahead of it.
  // Saved activation order first (active tab excluded).
  let seen = await expectWarmSequence(
    cdp,
    navigate,
    JSON.stringify(expectedSaved),
    [u4, u2, u5, u6, u3, u1],
    "saved-order",
  );
  assert(seen[0] === launch, `launched file not first live: ${JSON.stringify(seen)}`);
  receipt.savedOrder = seen.slice(1);

  // No saved order: alternate forward/backward from the active tab.
  const proximity = [u6, u5, u4, u3, u2, u1];
  seen = await expectWarmSequence(cdp, navigate, null, proximity, "proximity");
  receipt.proximity = seen.slice(1);

  // Corrupt storage is ignored exactly like no storage.
  await expectWarmSequence(cdp, navigate, "{", proximity, "corrupt");

  // Junk entries: non-strings and duplicates dropped, unknown paths skipped, rest by proximity.
  seen = await expectWarmSequence(
    cdp,
    navigate,
    JSON.stringify([u2, 4, u2, "/missing.pdf", u6]),
    [u2, u6, u5, u4, u3, u1],
    "junk",
  );
  receipt.junk = seen.slice(1);

  // The saved order stays a unique list bounded at 64 paths however many tabs were visited.
  await waitFor(
    cdp,
    "restored strip",
    `document.querySelectorAll('[data-vr-tab-path]').length===7`,
  );
  for (let count = 8; count <= 71; count += 1) await newTextTab(cdp, ui, count);
  await settled(cdp);
  const lastActive = await activePath(cdp);
  await waitFor(
    cdp,
    "bounded saved order",
    `(()=>{const v=JSON.parse(localStorage.getItem(${JSON.stringify(WARM_KEY)})||'[]');return v.length===64&&new Set(v).size===64&&v[0]===${JSON.stringify(lastActive)}})()`,
  );
  receipt.bounded = 64;
  return receipt;
}

const TAB_LOG_SCRIPT = `(()=>{
  const log = (window.__qaTabLog = { orders: [], actives: [] });
  const sample = () => {
    const tabs = [...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath);
    const active = document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath ?? null;
    if (tabs.join('|') !== (log.orders.at(-1) ?? []).join('|')) log.orders.push(tabs);
    if (active !== (log.actives.at(-1) ?? null) && active !== null) log.actives.push(active);
  };
  new MutationObserver(sample).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
})();`;

async function relaunchLogged(cdp, navigate, doc) {
  const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: TAB_LOG_SCRIPT,
  });
  try {
    await navigate(doc);
    await waitFor(
      cdp,
      "restore finished",
      `!!document.querySelector('[data-vr-tab-path][aria-selected="true"]')&&!document.body.innerText.includes('Restoring session')`,
    );
    await settled(cdp);
    await sleep(500);
    return await evaluateJson(cdp, "tab log", "window.__qaTabLog");
  } finally {
    await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}

// A tab already shown never moves: each recorded order only adds tabs.
function assertNoReorder(orders, label) {
  for (let i = 1; i < orders.length; i += 1) {
    const shown = new Set(orders[i - 1]);
    const kept = orders[i].filter((path) => shown.has(path));
    assert(
      JSON.stringify(kept) === JSON.stringify(orders[i - 1]),
      `${label}: tab reordered ${JSON.stringify(orders[i - 1])} -> ${JSON.stringify(orders[i])}`,
    );
  }
}

// Launch-time restore: the saved active buffer wins when nothing was launched, a launched file owns
// activation and never moves, buffers restore in saved order, and turning restore off keeps the launch.
export async function runLaunchRestoreOrdering(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipt = {};
  await freshLaunch(cdp, navigate, "txt");
  await settled(cdp);
  await untitledTabs(cdp, ui, 3, 1);
  const [, u1, u2, u3] = await tabPaths(cdp);
  await clickTab(cdp, ui, u2);
  await waitFor(
    cdp,
    "saved active buffer persisted",
    `localStorage.getItem('vr.session.active')===${JSON.stringify(u2)}&&JSON.parse(localStorage.getItem('vr.session.open')).length===3`,
  );

  // Nothing launched: buffers return in saved order with the saved-active one selected.
  let log = await relaunchLogged(cdp, navigate, "empty");
  assertNoReorder(log.orders, "empty launch");
  assert(
    JSON.stringify(log.orders.at(-1)) === JSON.stringify([u1, u2, u3]),
    `restored order ${JSON.stringify(log.orders.at(-1))}`,
  );
  assert(
    log.actives[0] === u2 && log.actives.length === 1,
    `saved active ${JSON.stringify(log.actives)}`,
  );
  receipt.noLaunch = { order: log.orders.at(-1), active: log.actives[0] };

  // A launched file opens next to the restored buffers, owns activation and never moves.
  log = await relaunchLogged(cdp, navigate, "txt");
  assertNoReorder(log.orders, "file launch");
  assert(
    JSON.stringify(log.orders.at(-1)) === JSON.stringify([u1, u2, u3, PATHS.txt]),
    `launch order ${JSON.stringify(log.orders.at(-1))}`,
  );
  for (const order of log.orders.filter((o) => o.includes(PATHS.txt)))
    assert(order.indexOf(PATHS.txt) === order.length - 1, "launched tab moved");
  assert(
    log.actives.at(-1) === PATHS.txt && log.actives.filter((p) => p === PATHS.txt).length === 1,
    `launch not the stable active tab ${JSON.stringify(log.actives)}`,
  );
  receipt.launch = { order: log.orders.at(-1), actives: log.actives };

  // Restore off: the launched file still opens and owns activation.
  await evaluate(
    cdp,
    "turn session restore off",
    `(()=>{const s=JSON.parse(localStorage.getItem('vr.settings.v1')||'{}');s.restoreSession=false;localStorage.setItem('vr.settings.v1',JSON.stringify(s));return true;})()`,
  );
  log = await relaunchLogged(cdp, navigate, "txt");
  assert(
    log.actives.at(-1) === PATHS.txt,
    `launch lost with restore off ${JSON.stringify(log.actives)}`,
  );
  receipt.restoreOff = { active: log.actives.at(-1) };
  await evaluate(
    cdp,
    "restore settings",
    `(()=>{const s=JSON.parse(localStorage.getItem('vr.settings.v1')||'{}');s.restoreSession=true;localStorage.setItem('vr.settings.v1',JSON.stringify(s));return true;})()`,
  );
  return receipt;
}

async function pollLive(cdp, label, expectedPaths, timeoutMs = 8_000) {
  const wanted = JSON.stringify([...expectedPaths].sort());
  const deadline = Date.now() + timeoutMs;
  let last = [];
  while (Date.now() < deadline) {
    last = liveSet(await routerStates(cdp)).sort();
    if (JSON.stringify(last) === wanted) return last;
    await sleep(50);
  }
  throw new Error(`${label}: live set ${JSON.stringify(last)} != ${wanted}`);
}

// Pane reconciliation is deferred until after paint, but must still finish when the window stops
// delivering animation frames (hidden/suspended webview).
export async function runPaneReconcileWithoutFrames(cdp, navigate) {
  const ui = workflowActions(cdp);
  await freshLaunch(cdp, navigate, "txt");
  await settled(cdp);
  await untitledTabs(cdp, ui, 8, 1);
  await settled(cdp);
  const nine = await tabPaths(cdp);
  let live = liveSet(await routerStates(cdp));
  assert(live.length === LIVE_TAB_LIMIT && !live.includes(nine[0]), "normal frames: window bound");

  // Frames stop: no callback is ever delivered.
  await evaluate(
    cdp,
    "suspend animation frames",
    `(()=>{window.__qaRaf=window.requestAnimationFrame;window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};return true;})()`,
  );
  try {
    await newTextTab(cdp, ui, 10);
    await newTextTab(cdp, ui, 11);
    const eleven = await tabPaths(cdp);
    live = await pollLive(cdp, "reconcile without frames", eleven.slice(-LIVE_TAB_LIMIT));
    assert(
      !live.includes(eleven[0]) && !live.includes(eleven[2]),
      "aged-out tabs kept live with frames suspended",
    );
  } finally {
    await evaluate(
      cdp,
      "resume animation frames",
      `(()=>{window.requestAnimationFrame=window.__qaRaf;return true;})()`,
    );
  }
  // Frames resume: the very next switch reconciles through the normal two-frame path.
  const strip = await tabPaths(cdp);
  await clickTab(cdp, ui, strip[0]);
  const resumed = await settled(cdp);
  assert(
    resumed[strip[0]] === "live" && liveSet(resumed).length === LIVE_TAB_LIMIT,
    `resume reconcile ${JSON.stringify(resumed)}`,
  );
  return { liveAfterSuspension: live.length, resumed: liveSet(resumed).length };
}
