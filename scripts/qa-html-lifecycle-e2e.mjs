import { evaluate, evaluateJson, mouseClick, mouseDoubleClick, waitFor, waitForAnimationFrames } from "./qa-browser-functional-helpers.mjs";
import { makeFrameCdp } from "./qa-block-edit-counts-e2e.mjs";
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// HTML block-edit lifecycle journeys: stale undo refusal, draft Cancel/Done counting, and boundary
// editor release. Counts come from `window.__viewrightQaPerf` (src/documents/perfEventCounters.ts)
// and the disk bytes come from the fake native host (`window.__nativeHost.files`), never from app
// module internals. Same H1 fixture and target as scripts/qa-block-edit-counts-e2e.mjs.

const ACTIVE = '[data-vr-pane-state="active"]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';
const HTML_RICH = '[role="toolbar"][aria-label="HTML rich edit"]';
const HTML_SAFE = 'iframe[title="HTML preview"]';
const HTML_INTERACTIVE = 'iframe[title="Interactive HTML preview"]';
const HTML_PREVIEW = 'iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]';
const HTML_MODE_SWITCH_ON = 'button[role="switch"][aria-checked="true"]';
const HTML_MODE_SWITCH_OFF = 'button[role="switch"][aria-checked="false"]';
const PATH = "D:\\lifecycle\\page.html";
const H1_ORIGINAL = "H1 lifecycle authored";
const H1_BODY =
  '<h1 id="author-target" style="color:rgb(31, 53, 79);background-color:rgb(238, 229, 211)">H1 lifecycle authored</h1>';
const FIXTURE = `<!doctype html><html><head><title>Lifecycle corpus</title></head><body>${H1_BODY}<p id="neighbor">Untouched &amp; exact.</p></body></html>`;
const EXTERNAL_TEXT = "external edit";
const EXTERNAL = FIXTURE.replace(H1_ORIGINAL, EXTERNAL_TEXT);
const DRAFT_TEXT = "draft lifecycle typed";
const DONE_TEXT = "draft lifecycle committed";
const J = JSON.stringify;
const MOD = process.platform === "darwin" ? 4 : 2;
const DOUBLE_CLICK_GAP_MS = 550;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Counter families the lifecycle asserts. Exact numbers are plan values; `{ max }` is "at most".
function assertCounts(perf, expectations, label) {
  for (const [name, expected] of Object.entries(expectations)) {
    const actual = perf[name];
    assert(Number.isInteger(actual), `${label}: ${name} is not a counter (saw ${actual})`);
    if (typeof expected === "number") {
      assert(actual === expected, `${label}: ${name} = ${actual}, expected ${expected}`);
    } else {
      assert(actual <= expected.max, `${label}: ${name} = ${actual}, allowed at most ${expected.max}`);
    }
  }
}

async function boot(cdp, navigate) {
  const ui = workflowActions(cdp);
  await evaluateJson(
    cdp,
    "reset browser state",
    `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} return true; })()`,
  );
  const handle = await installNativeHost(cdp, { files: { [PATH]: FIXTURE }, initialPaths: [PATH] });
  await navigate("empty");
  await waitFor(
    cdp,
    "app or legal gate mounted",
    `!!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')`,
  );
  if (await evaluateJson(cdp, "legal gate shown", `!!document.querySelector('.rk-legal-gate')`)) {
    await ui.click('.rk-legal-gate input[type="radio"][value="individual"]');
    await ui.click('.rk-legal-gate input[type="checkbox"]');
    await ui.button("Agree & continue", ".rk-legal-gate");
  }
  await waitFor(cdp, "html tab active", `!!document.querySelector('${TAB}') && !!document.querySelector('${ACTIVE} ${HTML_PREVIEW}')`);
  return { ui, handle };
}

function session(cdp, ui) {
  const read = (label, expression) => evaluateJson(cdp, label, expression);
  const until = (label, expression, timeout) => waitFor(cdp, label, expression, timeout);
  const host = (label, expression) =>
    evaluateJson(cdp, label, `(() => { const n = window.__nativeHost; return ${expression}; })()`);
  async function readout(label) {
    const value = await read(label, `window.__viewrightQaPerf ? window.__viewrightQaPerf.read() : null`);
    assert(value, `${label}: window.__viewrightQaPerf is not installed in this build`);
    return value;
  }
  async function reset(label) {
    const done = await read(
      label,
      `(() => { const h = window.__viewrightQaPerf; if (!h) return false; h.reset(); return true; })()`,
    );
    assert(done, `${label}: window.__viewrightQaPerf is not installed in this build`);
  }
  // Waits until every counter is unchanged for three frames, so late preview work cannot leak past a reset.
  async function settleCounters(label) {
    let last = null;
    let stable = 0;
    for (let frame = 0; stable < 3; frame += 1) {
      assert(frame < 300, `${label}: counters never settled`);
      await waitForAnimationFrames(cdp, label, 1);
      const now = JSON.stringify((await readout(label)).perf);
      stable = now === last ? stable + 1 : 0;
      last = now;
    }
  }
  return { read, until, host, readout, reset, settleCounters };
}

// Opens the Interactive view and waits until the authored H1 is painted in the frame.
async function interactiveReady(cdp, s, text, label) {
  await s.until(
    `${label} parent`,
    `!!document.querySelector('${ACTIVE} ${HTML_INTERACTIVE}') && !document.querySelector(${J(HTML_RICH)}) && !document.querySelector('[data-testid="html-safe-block-editor"]') && document.querySelector('${HTML_PREVIEW}')?.getAttribute('srcdoc')?.includes(${J(text)})`,
  );
}

// Enters the Safe block editor on the authored H1 by a real double-click in the Interactive frame.
async function enterSafeH1(cdp, s) {
  const frameCdp = makeFrameCdp(cdp, HTML_INTERACTIVE);
  await interactiveReady(cdp, s, H1_ORIGINAL, "Interactive H1");
  await s.settleCounters("Interactive settled");
  const point = await evaluateJson(
    frameCdp,
    "Interactive H1 in-frame point",
    `(() => { const h = document.querySelector('h1#author-target'); h.scrollIntoView({block:'center',behavior:'instant'}); const r = h.getBoundingClientRect(); return {x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2}; })()`,
  );
  const frame = await evaluateJson(cdp, "Interactive frame bounds", `document.querySelector(${J(HTML_INTERACTIVE)}).getBoundingClientRect().toJSON()`);
  await sleep(DOUBLE_CLICK_GAP_MS);
  await mouseDoubleClick(cdp, frame.left + point.x, frame.top + point.y);
  await s.until(
    "Safe H1 editor mounted",
    `(() => { const d = document.querySelector('${HTML_SAFE}')?.contentDocument; const h = d?.querySelector('h1#author-target'); return !!h && h.isContentEditable && !!document.querySelector(${J(HTML_RICH)}); })()`,
  );
}

// Types a replacement into the Safe H1 draft. Typing is draft-only: no commit may occur here.
async function typeIntoSafeDraft(cdp, text) {
  const caret = await evaluateJson(
    cdp,
    "Safe draft caret",
    `(() => { const f = document.querySelector('${HTML_SAFE}'); const e = f.contentDocument.querySelector('.ProseMirror'); e.focus(); const a = f.getBoundingClientRect(), b = e.getBoundingClientRect(); return {x: a.left + b.left + 10, y: a.top + b.top + b.height / 2}; })()`,
  );
  await mouseClick(cdp, caret.x, caret.y);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", commands: ["selectAll"], modifiers: MOD });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
  await cdp.send("Input.insertText", { text });
}

const draftShows = (text) =>
  `(document.querySelector('${HTML_SAFE}')?.contentDocument?.querySelector('.ProseMirror')?.textContent === ${J(text)})`;

// Journey 1: a draft Cancel writes nothing, adds no history, and triggers no preview refresh.
// Journey 1b (same run): a draft Done adds exactly one history entry and one preview generation.
export async function runHtmlDraftCancelAndDone(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  try {
    const s = session(cdp, ui);
    await s.until("QA counter readout installed", `!!window.__viewrightQaPerf`);
    await enterSafeH1(cdp, s);
    await typeIntoSafeDraft(cdp, DRAFT_TEXT);
    await s.until("draft shows typed text", draftShows(DRAFT_TEXT));
    await s.settleCounters("draft typed settled");

    // Cancel: discard the draft and close the editor.
    await s.reset("reset before Cancel");
    await ui.click(`${HTML_RICH} button[aria-label="Cancel"]`);
    await s.until("editor closed after Cancel", `!document.querySelector(${J(HTML_RICH)})`);
    await s.settleCounters("after Cancel settled");
    const cancelled = (await s.readout("readout after Cancel")).perf;
    assertCounts(
      cancelled,
      { sourceWrites: 0, historyEntries: 0, previewGenerations: 0, iframeLoads: 0, diskWrites: 0 },
      "HTML draft Cancel",
    );
    // Boundary editor release (DOM-visible part): the editor, its ProseMirror root and its frame
    // document content must all be gone after Cancel. Live ProseMirror and observer counts are not
    // in the QA readout yet; see the report for the needed counter.
    const released = await s.read(
      "boundary editor released after Cancel",
      `(() => { const d = document.querySelector('${HTML_SAFE}')?.contentDocument; return !document.querySelector('[data-testid="html-safe-block-editor"]') && !d?.querySelector('.ProseMirror'); })()`,
    );
    assert(released === true, "HTML boundary editor still mounted after Cancel");
    const afterCancel = await s.host("disk after Cancel", `n.files[${J(PATH)}]`);
    assert(afterCancel === FIXTURE, "HTML draft Cancel changed disk bytes");

    // Done: a second draft commits once.
    await enterSafeH1(cdp, s);
    await typeIntoSafeDraft(cdp, DONE_TEXT);
    await s.until("second draft shows typed text", draftShows(DONE_TEXT));
    await s.settleCounters("second draft settled");
    await s.reset("reset before Done");
    await ui.click(`${HTML_RICH} button[aria-label="Done"]`);
    await interactiveReady(cdp, s, DONE_TEXT, "Interactive after Done");
    await waitForAnimationFrames(cdp, "Done paint", 3);
    await s.settleCounters("after Done settled");
    const done = (await s.readout("readout after Done")).perf;
    assertCounts(
      done,
      { sourceWrites: 1, historyEntries: 1, previewGenerations: 1, iframeLoads: { max: 1 }, diskWrites: 0 },
      "HTML draft Done",
    );
    // One refresh per revision: after the Done settle nothing else may refresh the preview.
    await s.reset("reset after Done");
    await sleep(1500);
    const idle = (await s.readout("idle after Done")).perf;
    assertCounts(idle, { previewGenerations: 0, iframeLoads: 0, sourceWrites: 0 }, "HTML idle after Done");
    return { status: "pass", cancelled, done };
  } finally {
    await handle.dispose();
  }
}

// Journey 2: an undo after the page changed on disk is refused. The inverse no longer matches the
// current source, so no bytes change, no preview refresh runs, and no history entry is recreated.
export async function runHtmlStaleUndoRefused(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  try {
    const s = session(cdp, ui);
    await s.until("QA counter readout installed", `!!window.__viewrightQaPerf`);
    await enterSafeH1(cdp, s);
    await typeIntoSafeDraft(cdp, DONE_TEXT);
    await s.until("draft shows typed text", draftShows(DONE_TEXT));
    await ui.click(`${HTML_RICH} button[aria-label="Done"]`);
    await interactiveReady(cdp, s, DONE_TEXT, "Interactive after Done");
    await s.settleCounters("after Done settled");
    assertCounts((await s.readout("history before external edit")).perf, { historyEntries: 1 }, "history before edit");

    // Another program rewrites the same block. The app reloads the clean page from disk.
    await evaluate(cdp, "external edit", `window.__nativeHost.writeDisk(${J(PATH)}, ${J(EXTERNAL)})`);
    await s.until("external bytes reloaded into preview", `window.__nativeHost.files[${J(PATH)}]===${J(EXTERNAL)} && document.querySelector('${HTML_PREVIEW}')?.getAttribute('srcdoc')?.includes(${J(EXTERNAL_TEXT)})`);
    await s.settleCounters("after external edit settled");

    await s.reset("reset before stale undo");
    await ui.click(TAB);
    await ui.shortcut("z", MOD);
    await s.settleCounters("after stale undo settled");

    const disk = await s.host("disk after stale undo", `n.files[${J(PATH)}]`);
    assert(disk === EXTERNAL, "stale undo changed disk bytes");
    const perf = (await s.readout("readout after stale undo")).perf;
    assertCounts(perf, { sourceWrites: 0, historyEntries: 0, previewGenerations: 0, iframeLoads: 0, diskWrites: 0 }, "stale undo");

    // Observed, not asserted: the code path returns false silently, so no notice is expected yet.
    const notices = await s.read(
      "notices after stale undo",
      `[...document.querySelectorAll('[role="alert"],[role="status"]')].map((e) => e.textContent.trim()).filter(Boolean)`,
    );
    return { status: "pass", observedNotices: notices, diskBytesUnchanged: true };
  } finally {
    await handle.dispose();
  }
}
