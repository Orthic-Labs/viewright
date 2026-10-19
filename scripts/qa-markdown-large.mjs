import { performance } from "node:perf_hooks";
import {
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
  keyTap,
  insertText,
  interceptRequests,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const SIZES = [10_000, 50_000, 250_000];
function fixture(size) {
  let source =
    "---\ntitle: Large E2E document\n---\n\n# Large document\n\nQA stable anchor with **bold** & [link](#large-document).\n\n";
  for (let i = 0; source.length < size; i++)
    source += `## Section ${i}\n\nA realistic paragraph with *emphasis*, \\*literal\\* text & Unicode café.\n\n- First item ${i}\n- Second item ${i}\n\n> Quoted content ${i}.\n\n| Name | Value |\n| --- | ---: |\n| Row ${i} | ${i} |\n\n\`\`\`js\nconst value${i} = ${i};\n\`\`\`\n\n`;
  return source.slice(0, size);
}

export async function runMarkdownLarge(cdp, navigate) {
  const ui = workflowActions(cdp),
    editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const live = 'button[aria-label="Show live editor"]';
  await cdp.send("Performance.enable");
  let path = "";
  const suffix = "\n\n    protected code\n      second line\n";
  const interception = await interceptRequests(
    cdp,
    [{ urlPattern: "*/@fs/*large-e2e-*.md", requestStage: "Request" }],
    ({ url }) => {
      const name = decodeURIComponent(new URL(url).pathname.split("/").at(-1));
      const size = Number(/^large-e2e-(\d+)\.md$/.exec(name)?.[1]);
      if (!SIZES.includes(size)) return { action: "continue" };
      return {
        action: "fulfill",
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
        body: fixture(size - suffix.length),
      };
    },
  );
  const logical = () =>
    `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(path)}).logicalSource`;
  async function exact(text, label) {
    try {
      await waitFor(cdp, label, `${logical()}===${JSON.stringify(text)}`, 8_000);
    } catch (error) {
      const actual = await evaluateJson(
        cdp,
        "bounded large-source mismatch",
        `(()=>{const s=${logical()};return {length:s.length,prefix:s.slice(0,250),suffix:s.slice(-250),selection:window.getSelection()?.toString().slice(0,200),focus:document.activeElement?.getAttribute('aria-label')};})()`,
      );
      throw Error(
        `${error.message}: expected length ${text.length}, observed ${JSON.stringify(actual)}`,
      );
    }
  }
  async function save(text) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "large exact saved bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(text)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
      30_000,
    );
  }
  async function showLive() {
    if (
      await evaluateJson(
        cdp,
        "large source visible",
        `!!document.querySelector(${JSON.stringify(live)})`,
      )
    )
      await ui.click(live);
    await waitFor(
      cdp,
      "large rendered editor visible",
      `!!document.querySelector(${JSON.stringify(editor)})`,
      30_000,
    );
  }
  async function open(size) {
    const started = performance.now();
    await navigate(`corpus&file=large-e2e-${size}.md`);
    await showLive();
    await waitFor(
      cdp,
      "large opened document paints",
      `(()=>{const e=document.querySelector(${JSON.stringify(editor)});return e?.querySelector('h1')?.textContent==='Large document'&&!!e.querySelector('table')&&!!e.querySelector('pre');})()`,
      30_000,
    );
    path = await evaluateJson(
      cdp,
      "large opened document identity",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
    );
    return performance.now() - started;
  }
  async function undo(text) {
    await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    await exact(text, "one native undo exact large source");
  }
  async function redo(text) {
    await ui.redo();
    await exact(text, "one native redo exact large source");
  }
  const receipts = [];
  for (const size of SIZES) {
    const text = fixture(size - suffix.length) + suffix,
      renderMs = await open(size);
    await exact(text, "opened exact large fixture bytes");
    const metricsBefore = await cdp.send("Performance.getMetrics");
    const p = `${editor} p`;
    await ui.click(p);
    await key(cdp, "Home", "Home", 36);
    const started = performance.now();
    await insertText(cdp, "x");
    const at = text.indexOf("QA stable anchor"),
      edited = text.slice(0, at) + "x" + text.slice(at);
    await exact(edited, "native stable-offset typing preserves every other byte");
    const inputRoundTripMs = performance.now() - started;
    await undo(text);
    await redo(edited);
    await save(edited);
    await keyTap(cdp, { key: "a", code: "KeyA", commands: ["selectAll"], modifiers: process.platform === "darwin" ? 4 : 2 });
    await waitForAnimationFrames(cdp, "large selection settles", 3);
    await waitFor(
      cdp,
      "complete rendered document selection",
      `window.__viewrightQaMarkdown.renderedSelection(${JSON.stringify(path)}).selection.type==='all'`,
    );
    const replacement = text.endsWith("\n") ? "x\n" : "x";
    await cdp.send("Input.dispatchKeyEvent", {
      type: "char",
      text: "x",
      key: "x",
      code: "KeyX",
      windowsVirtualKeyCode: 88,
    });
    await exact(replacement, "native select-all & character input replace complete large document");
    await undo(edited);
    await redo(replacement);
    await undo(edited);
    await save(edited);
    await ui.shortcut("n");
    await waitFor(
      cdp,
      "large document loses active ownership",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath!==${JSON.stringify(path)}`,
    );
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "large document regains ownership",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath===${JSON.stringify(path)}`,
    );
    await exact(edited, "tab switch preserves large document");
    // #351: tab-switch budget (mirrors DEFAULT_PERFORMANCE_BUDGETS in markdown/perf/performanceBudget.ts;
    // the large fixtures get a size-scaled allowance).
    await waitFor(
      cdp,
      "markdown warm tab-switch measure",
      `performance.getEntriesByName('md:tab-switch:warm','measure').length>0`,
    );
    const scale = size >= 250_000 ? 5 : size >= 50_000 ? 2 : 1;
    const switches = await evaluateJson(
      cdp,
      "markdown tab-switch measures",
      `performance.getEntriesByType('measure').filter(e=>e.name.startsWith('md:tab-switch:')).map(e=>({name:e.name,duration:e.duration}))`,
    );
    const over = switches.filter(
      (e) => e.duration > (e.name.endsWith("warm") ? 150 : 400) * scale,
    );
    if (!switches.some((e) => e.name.endsWith("warm")) || over.length)
      throw Error(`tab-switch budget: ${JSON.stringify({ switches, over })}`);
    // #355: forced reduced motion zeroes Markdown transitions regardless of the OS value.
    const motion = await evaluateJson(
      cdp,
      "markdown reduced motion override",
      `(()=>{const r=document.documentElement,prev=r.getAttribute('data-motion');r.setAttribute('data-motion','reduce');const el=document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc p')||document.querySelector('[data-vr-pane-state="active"] .vr-pm-markdown-doc');const d=getComputedStyle(el).transitionDuration;r.setAttribute('data-motion',prev||'system');return d;})()`,
    );
    if (!/^0s(, 0s)*$/.test(motion)) throw Error(`reduced motion not applied: ${motion}`);
    await navigate(`corpus&file=large-e2e-${size}.md`);
    await showLive();
    await exact(edited, "fresh reopen preserves exact large bytes");
    await save(edited);
    const disk = await evaluateJson(
      cdp,
      "large saved hash",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    const metricsAfter = await cdp.send("Performance.getMetrics");
    const metric = (result, name) => result.metrics.find((m) => m.name === name)?.value ?? null;
    const receipt = {
      size,
      status: "pass",
      renderMs,
      inputRoundTripMs,
      heapBefore: metric(metricsBefore, "JSHeapUsedSize"),
      heapAfter: metric(metricsAfter, "JSHeapUsedSize"),
      domNodesAfter: metric(metricsAfter, "Nodes"),
      sha256: disk.sourceSha256,
      outcomes: [
        "native-typing",
        "whole-document-selection",
        "single-undo-redo",
        "exact-save",
        "tab-ownership",
        "fresh-reopen",
      ],
    };
    receipts.push(receipt);
    console.log(JSON.stringify({ event: "large_document_completed", ...receipt }));
  }
  await interception.stop();
  await navigate("md");
  return {
    status: "pass",
    fixtures: receipts,
    measurement:
      "CDP input round trip & file-open navigation to painted content; separate from core CPU budgets",
  };
}
