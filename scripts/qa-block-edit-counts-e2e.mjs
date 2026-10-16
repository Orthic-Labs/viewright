import {
  describeLiveNode,
  evaluateJson,
  key,
  mouseClick,
  mouseDoubleClick,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Block-edit event-count contract: docs/plans/2026-08-13-block-local-editing-repair.md,
// "Performance contract" table (lines 342-350). Counts come from the QA-only readout
// `window.__viewrightQaPerf` (src/documents/perfEventCounters.ts). Exact plan numbers are asserted
// with ===; plan "at most" bounds are asserted with <=. Counters are read through the page, never
// through module internals.

const ACTIVE = '[data-vr-pane-state="active"]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';
const CODE_PREVIEW = `${ACTIVE} [data-vr-protected-preview="code-raw-fallback"]`;
const CODE_AREA = '[data-testid="md-code-content"]';
const CODE_DONE = '[data-testid="md-code-done"]';
const HTML_RICH = '[role="toolbar"][aria-label="HTML rich edit"]';
const HTML_BLOCK = '[role="toolbar"][aria-label="HTML block edit"]';
const HTML_SAFE = 'iframe[title="HTML preview"]';
const HTML_INTERACTIVE = 'iframe[title="Interactive HTML preview"]';
const HTML_PREVIEW = 'iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]';
const HTML_SOURCE = '[data-vr-pane-state="active"] .cm-content';
const HTML_SOURCE_TOGGLE = 'button[aria-label="Toggle source"]';
const HTML_MODE_SWITCH_ON = 'button[role="switch"][aria-checked="true"]';
const HTML_MODE_SWITCH_OFF = 'button[role="switch"][aria-checked="false"]';
// Same H1 fixture and target as scripts/qa-html-authoring.mjs#runHtmlH1Lifecycle (lines 636-648).
const H1_ORIGINAL = "H1 lifecycle authored";
const H1_BODY =
  '<h1 id="author-target" style="color:rgb(31, 53, 79);background-color:rgb(238, 229, 211)">H1 lifecycle authored</h1>';
const H1_FIXTURE = `<!doctype html><html><head><title>Authoring corpus</title></head><body>${H1_BODY}<p id="neighbor">Untouched &amp; exact.</p><table id="table"><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table></body></html>`;
const MARKDOWN_TEXT = "block edit counted";
const HTML_TEXT = "html block edit counted";
const J = JSON.stringify;
const MOD = process.platform === "darwin" ? 4 : 2;
// The double-click dedupe window in the viewer is 500ms; distinct gestures must clear it.
const DOUBLE_CLICK_GAP_MS = 550;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function session(cdp, navigate) {
  const ui = workflowActions(cdp);
  const read = (label, expression) => evaluateJson(cdp, label, expression);
  const until = (label, expression, timeout) => waitFor(cdp, label, expression, timeout);

  async function readout(label) {
    const value = await read(
      label,
      `window.__viewrightQaPerf ? window.__viewrightQaPerf.read() : null`,
    );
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
  // A late projection from the initial load can land after the view paints. Wait until the
  // rebuild counter is unchanged for three consecutive frames, so a reset cannot absorb it.
  async function settleProjection(label) {
    let last = null;
    let stable = 0;
    for (let frame = 0; stable < 3; frame += 1) {
      assert(frame < 300, `${label}: projectionRebuilds never settled`);
      await waitForAnimationFrames(cdp, label, 1);
      const now = (await readout(label)).perf.projectionRebuilds;
      stable = now === last ? stable + 1 : 0;
      last = now;
    }
  }
  // Settles every counter, not only projectionRebuilds: the HTML half must not reset while a
  // mode switch or late preview work is still changing any dimension.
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
  return { ui, read, until, readout, reset, navigate, settleProjection, settleCounters };
}

// Each expectation is either an exact number (plan "N") or { max } (plan "at most N").
function assertCounts(perf, expectations, label) {
  for (const [name, expected] of Object.entries(expectations)) {
    const actual = perf[name];
    assert(Number.isInteger(actual), `${label}: ${name} is not a counter (saw ${actual})`);
    if (typeof expected === "number") {
      assert(actual === expected, `${label}: ${name} = ${actual}, plan requires ${expected}`);
    } else {
      assert(
        actual <= expected.max,
        `${label}: ${name} = ${actual}, plan allows at most ${expected.max}`,
      );
    }
  }
}

// Plan lines 344-345 require zero for every dimension while the block editor opens and text is typed.
const ZERO_FOR_OPEN_AND_TYPING = {
  sourceWrites: 0,
  historyEntries: 0,
  projectionRebuilds: 0,
  previewGenerations: 0,
  iframeLoads: 0,
  diskWrites: 0,
};

// The plan gives no expected value for remounts or cancelledWork in a block edit. The journey only
// asserts they are readable non-negative integers and reports the observed values.
function assertLifecycleCounters(readout, label) {
  const lifecycle = readout.markdownResources;
  assert(lifecycle, `${label}: markdownResources readout missing (Markdown lifecycle not loaded)`);
  for (const name of ["remounts", "cancelledWork"]) {
    assert(
      Number.isInteger(lifecycle[name]) && lifecycle[name] >= 0,
      `${label}: ${name} is not a counter (saw ${lifecycle[name]})`,
    );
  }
  return { remounts: lifecycle.remounts, cancelledWork: lifecycle.cancelledWork };
}

async function runMarkdownDone(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui, read, until } = s;

  // Clean disposable QA storage so the Markdown fixture starts from the default state.
  await read(
    "reset disposable QA storage",
    `(() => { try { sessionStorage.clear(); localStorage.clear(); } catch {} return true; })()`,
  );
  await s.navigate("md");
  await until("markdown tab active", `!!document.querySelector('${TAB}')`);
  await until("QA counter readout installed", `!!window.__viewrightQaPerf`);

  // Protected code block in the Markdown fixture: the QA stand-in for a block editor. Paragraphs
  // are edited inline in ProseMirror and have no block draft, so Done is only reachable here.
  await until(
    "protected block edit control mounted",
    `!!document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')`,
  );
  const hover = await read(
    "protected hover point",
    `(() => { const e = document.querySelector('${CODE_PREVIEW}'); e.scrollIntoView({block:'center',behavior:'instant'}); const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()`,
  );
  await mouseMove(cdp, hover.x, hover.y);
  await waitForAnimationFrames(cdp, "protected hover paint", 4);
  await until(
    "protected edit control interactive",
    `getComputedStyle(document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')).pointerEvents === "auto"`,
    8000,
  );
  // Settle the initial load's projection first, then reset, so only open and typing are measured.
  await s.settleProjection("markdown initial projection settled");

  // Plan line 346: Cancel/Escape exits a draft with zero counted work and no committed text.
  await s.reset("reset counters before cancel pass");
  await ui.click(`${CODE_PREVIEW} button[title^="Edit"]`);
  await until("cancel pass draft editor open", `!!document.querySelector('${CODE_AREA}')`);
  await ui.replace(CODE_AREA, "discarded draft");
  await s.reset("reset counters before Escape");
  await key(cdp, "Escape", "Escape", 27);
  await until("draft editor closed by Escape", `!document.querySelector('${CODE_AREA}')`);
  await waitForAnimationFrames(cdp, "Escape paint", 3);
  assertCounts(
    (await s.readout("readout after Escape")).perf,
    ZERO_FOR_OPEN_AND_TYPING,
    "Markdown Cancel/Escape",
  );
  assert(
    !(await read(
      "discarded draft absent after Escape",
      `!!document.querySelector('${ACTIVE}')?.textContent.includes("discarded draft")`,
    )),
    "Markdown Cancel/Escape: discarded draft reached the rendered document",
  );

  await s.reset("reset counters before block editor");
  await ui.click(`${CODE_PREVIEW} button[title^="Edit"]`);
  await until("block draft editor open", `!!document.querySelector('${CODE_AREA}')`);
  // Plan line 344: opening the block editor causes zero work. Measured separately from typing.
  assertCounts(
    (await s.readout("readout after open")).perf,
    ZERO_FOR_OPEN_AND_TYPING,
    "Markdown block editor open",
  );

  await ui.replace(CODE_AREA, MARKDOWN_TEXT);
  await until(
    "draft textarea shows typed text",
    `document.querySelector('${CODE_AREA}')?.value === ${J(MARKDOWN_TEXT)}`,
  );

  // Plan line 345: draft typing causes zero work. Read before Done so the Done assertions below
  // measure only the commit.
  const beforeDone = await s.readout("readout before Done");
  assertCounts(beforeDone.perf, ZERO_FOR_OPEN_AND_TYPING, "Markdown draft typing");

  await s.reset("reset counters before Markdown Done");
  await ui.click(CODE_DONE);
  await until("block draft editor closed", `!document.querySelector('${CODE_AREA}')`);
  // The commit is synchronous, but projection repaints after React commits; wait for the new text.
  await until(
    "committed block text rendered",
    `document.querySelector('${ACTIVE}')?.textContent.includes(${J(MARKDOWN_TEXT)})`,
  );
  await waitForAnimationFrames(cdp, "Markdown Done paint", 3);

  const done = await s.readout("readout after Markdown Done");
  // Plan line 347 (Markdown Done): source writes 1, history 1, projection at most 1, disk 0.
  assertCounts(
    done.perf,
    { sourceWrites: 1, historyEntries: 1, projectionRebuilds: { max: 1 }, diskWrites: 0 },
    "Markdown Done",
  );
  const lifecycle = assertLifecycleCounters(done, "Markdown Done");
  return { perf: done.perf, lifecycle };
}

// Child-document probe for the sandboxed Interactive frame, copied from
// scripts/qa-html-authoring.mjs#runHtmlH1LifecycleFixture (lines 812-853). The parent cannot read
// the Interactive document, so this resolves the frame's execution context through CDP.
export function makeFrameCdp(cdp, interactive) {
  return {
    async send(method, params) {
      if (method !== "Runtime.evaluate") throw Error(`Unexpected frame probe: ${method}`);
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector: interactive,
      });
      if (!nodeId) return { result: { value: false } };
      const { node } = await describeLiveNode(cdp, nodeId);
      if (!node.frameId) return { result: { value: false } };
      const { targetInfos } = await cdp.send("Target.getTargets");
      const target = targetInfos.find((t) => t.type === "iframe" && t.targetId === node.frameId);
      let sessionId;
      try {
        let contextId;
        if (target) {
          ({ sessionId } = await cdp.send("Target.attachToTarget", {
            targetId: target.targetId,
            flatten: true,
          }));
          const contexts = [];
          const stop = cdp.on("Runtime.executionContextCreated", ({ context }) => {
            if (context.auxData?.frameId === node.frameId && context.auxData?.isDefault)
              contexts.push(context);
          });
          try {
            await cdp.send("Runtime.enable", {}, sessionId);
            contextId = contexts.at(-1)?.id;
          } finally {
            stop();
          }
          if (!contextId) return { result: { value: false } };
        } else {
          ({ executionContextId: contextId } = await cdp.send("Page.createIsolatedWorld", {
            frameId: node.frameId,
            worldName: "qa-block-edit-counts",
          }));
        }
        return await cdp.send(method, { ...params, contextId }, sessionId);
      } finally {
        if (sessionId) await cdp.send("Target.detachFromTarget", { sessionId });
      }
    },
  };
}

async function runHtmlSafeDone(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui, read, until } = s;
  const frameCdp = makeFrameCdp(cdp, HTML_INTERACTIVE);
  const child = `document.querySelector('${HTML_SAFE}')?.contentDocument`;
  const srcdoc = `document.querySelector('${HTML_PREVIEW}')?.getAttribute('srcdoc')`;
  const closed = `!document.querySelector(${J(HTML_RICH)}) && !document.querySelector(${J(HTML_BLOCK)}) &&
    !document.querySelector('.ProseMirror,[data-testid="html-safe-block-editor"]') &&
    !((${child})?.querySelector('.ProseMirror'))`;

  // Fixture launch: same sequence as scripts/qa-html-authoring.mjs#runHtmlFixture (lines 1023-1072).
  await s.navigate("html");
  await until("html tab active", `!!document.querySelector('${TAB}')`);
  const path = await read("HTML path", `document.querySelector('${TAB}').dataset.vrTabPath`);
  await until("source toggle ready", `!!document.querySelector(${J(HTML_SOURCE_TOGGLE)})`);
  if (!(await read("source open", `!!document.querySelector(${J(HTML_SOURCE)})`)))
    await ui.click(HTML_SOURCE_TOGGLE);
  await ui.replace(HTML_SOURCE, H1_FIXTURE);
  await ui.click(TAB);
  await ui.shortcut("s");
  await until(
    "HTML exact saved bytes",
    `window.__viewrightQaText.read(${J(path)})?.content === ${J(H1_FIXTURE)} && !document.querySelector('${TAB} [data-vr-tab-dirty-indicator]')`,
    8000,
  );
  await ui.click(HTML_SOURCE_TOGGLE);
  await until(
    "H1 fixture source closed & preview ready",
    `!document.querySelector(${J(HTML_SOURCE)}) && document.querySelector('${HTML_PREVIEW}')?.getAttribute('srcdoc')?.includes(${J(H1_ORIGINAL)})`,
  );
  // Leave Safe, then turn Interactive on, as the H1 journey does before its Interactive double-click.
  if (await read("interactive mode", `!!document.querySelector(${J(HTML_INTERACTIVE)})`))
    await ui.click(HTML_MODE_SWITCH_ON);
  await ui.click(HTML_MODE_SWITCH_OFF);

  async function interactiveReady(text, label) {
    await waitFor(
      cdp,
      `${label} parent`,
      `${closed} && !!document.querySelector(${J(HTML_INTERACTIVE)}) &&
      ${srcdoc}?.includes(${J(text)}) && !document.querySelector(${J(HTML_SOURCE)})`,
    );
    await waitFor(
      frameCdp,
      `${label} child painted`,
      `(() => {
      const h=document.querySelector('h1#author-target'),r=h?.getBoundingClientRect();
      return document.readyState==='complete' && h?.textContent===${J(text)} &&
        r?.width>0 && r.height>0 && !h.isContentEditable && !document.querySelector('.ProseMirror');
    })()`,
    );
  }
  await interactiveReady(H1_ORIGINAL, "Interactive H1 settled");
  await s.settleCounters("Interactive H1 counters settled");
  // Reset after the Interactive view has settled, before the double-click that enters Safe.
  await s.reset("reset counters before Safe H1 entry");

  // Double-click the authored heading inside the Interactive frame. The app switches to Safe by
  // itself on this gesture, so no mode toggle is needed here.
  await sleep(DOUBLE_CLICK_GAP_MS);
  const point = await evaluateJson(
    frameCdp,
    "Interactive H1 in-frame point",
    `(() => {
      const h=document.querySelector('h1#author-target');h.scrollIntoView({block:'center',behavior:'instant'});
      const r=h.getBoundingClientRect();return {x:r.left+Math.min(20,r.width/2),y:r.top+r.height/2};
    })()`,
  );
  const frame = await evaluateJson(
    cdp,
    "Interactive frame bounds",
    `document.querySelector(${J(HTML_INTERACTIVE)}).getBoundingClientRect().toJSON()`,
  );
  await mouseDoubleClick(cdp, frame.left + point.x, frame.top + point.y);
  await until(
    "Safe H1 in-frame editor mounted",
    `(() => {
      const d=(${child}), h=d?.querySelector('h1#author-target');
      const roots=d?.querySelectorAll('.ProseMirror');
      return !!h && roots?.length===1 && roots[0]===h && h.isContentEditable &&
        h.querySelectorAll('.ProseMirror').length===0 && !!document.querySelector(${J(HTML_RICH)});
    })()`,
  );

  // Select the block's text inside the Safe editor, then type. Typing is draft-only.
  const caret = await evaluateJson(
    cdp,
    "Safe editor caret",
    `(() => {const f=document.querySelector('${HTML_SAFE}');const e=f.contentDocument.querySelector('.ProseMirror');e.focus();const a=f.getBoundingClientRect(),b=e.getBoundingClientRect();return {x:a.left+b.left+10,y:a.top+b.top+b.height/2};})()`,
  );
  await mouseClick(cdp, caret.x, caret.y);
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "a",
    code: "KeyA",
    commands: ["selectAll"],
    modifiers: MOD,
  });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
  await cdp.send("Input.insertText", { text: HTML_TEXT });
  await until(
    "HTML draft shows typed text",
    `(${child})?.querySelector('.ProseMirror')?.textContent === ${J(HTML_TEXT)}`,
  );

  // Plan lines 344-345: entering the Safe editor and typing cause zero counted work.
  assertCounts(
    (await s.readout("readout after Safe open + typing")).perf,
    ZERO_FOR_OPEN_AND_TYPING,
    "HTML Safe editor open + draft typing",
  );

  await s.reset("reset counters before HTML Done");
  await ui.click(`${HTML_RICH} button[aria-label="Done"]`);
  // Done returns to Interactive with the committed text in the preview.
  await interactiveReady(HTML_TEXT, "Interactive returns after HTML Done");
  await waitForAnimationFrames(cdp, "HTML Done paint", 3);

  const done = await s.readout("readout after HTML Done");
  // Plan line 348 (HTML Done): source writes 1, history 1, exactly 1 preview generation,
  // at most 1 iframe load, disk 0.
  assertCounts(
    done.perf,
    {
      sourceWrites: 1,
      historyEntries: 1,
      previewGenerations: 1,
      iframeLoads: { max: 1 },
      diskWrites: 0,
    },
    "HTML Done",
  );
  // The Markdown resource lifecycle module is not loaded in an HTML-only session; its counters
  // are checked in the Markdown half.
  const lifecycle = done.markdownResources ? assertLifecycleCounters(done, "HTML Done") : null;
  return { perf: done.perf, lifecycle };
}

export async function runBlockEditEventCounts(cdp, navigate) {
  const markdown = await runMarkdownDone(cdp, navigate);
  const html = await runHtmlSafeDone(cdp, navigate);
  return { status: "pass", markdown, html };
}
