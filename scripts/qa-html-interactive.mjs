import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  describeLiveNode,
  evaluateJson,
  mouseClick,
  mouseDoubleClick,
  qaArtifactDir,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Observes an opaque-origin child through CDP; all edits & activation use native input.
async function observeChild(cdp, expression) {
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: '[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]',
  });
  if (!nodeId) return null;
  const { node } = await describeLiveNode(cdp, nodeId);
  const frameId = node.frameId;
  if (!frameId) return null;
  const targets = await cdp.send("Target.getTargets");
  const target = targets.targetInfos.find((t) => t.type === "iframe" && t.targetId === frameId);
  let contextId, sessionId;
  try {
    if (target) {
      sessionId = (
        await cdp.send("Target.attachToTarget", { targetId: target.targetId, flatten: true })
      ).sessionId;
      const contexts = [];
      const stop = cdp.on("Runtime.executionContextCreated", ({ context }) => {
        if (context.auxData?.frameId === frameId && context.auxData?.isDefault)
          contexts.push(context);
      });
      try {
        await cdp.send("Runtime.enable", {}, sessionId);
        contextId = contexts.at(-1)?.id;
      } finally {
        stop();
      }
      if (!contextId) throw Error("Missing interactive child context");
    } else {
      contextId = (
        await cdp.send("Page.createIsolatedWorld", {
          frameId,
          worldName: "qa-interactive-observer",
        })
      ).executionContextId;
    }
    const result = await cdp.send(
      "Runtime.evaluate",
      {
        contextId,
        expression: `JSON.stringify(${expression})`,
        returnByValue: true,
      },
      sessionId,
    );
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return JSON.parse(result.result.value);
  } finally {
    if (sessionId) await cdp.send("Target.detachFromTarget", { sessionId });
  }
}

export async function runHtmlInteractive(cdp, navigate) {
  const ui = workflowActions(cdp);
  const source = '[data-vr-pane-state="active"] .cm-content';
  const toggle = 'button[aria-label="Toggle source"]';
  await navigate("html");
  await waitFor(
    cdp,
    "interactive source control",
    `!!document.querySelector(${JSON.stringify(toggle)})`,
  );
  const path = await evaluateJson(
    cdp,
    "interactive identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "interactive baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const origin = await evaluateJson(cdp, "isolated fixture origin", "location.origin");
  writeFileSync(
    resolve(qaArtifactDir(), "dist/qa-interactive.js"),
    "document.getElementById('remote').textContent='Local HTTP script ready';",
  );
  const fixture = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=${origin}/qa-forbidden-redirect"><style>#count{color:rgb(20,80,30)}body{min-height:2200px}</style><style>#action{border:3px solid rgb(90,40,20)}</style></head><body><h1>Interactive story</h1><button id="action" onclick="document.getElementById('count').textContent=String(++window.count)">Increment</button><p id="count">0</p><p id="remote">Waiting</p><p id="isolation">Waiting</p><script>window.count=0;try{parent.document.body;document.getElementById('isolation').textContent='Unsafe parent access'}catch{document.getElementById('isolation').textContent='Parent isolated'}</script><script src="${origin}/qa-interactive.js"></script></body></html>`;
  async function save(expected) {
    await ui.click('[data-vr-tab-path][aria-selected="true"]');
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "interactive exact saved bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(expected)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
  }
  if (
    !(await evaluateJson(cdp, "source open", `!!document.querySelector(${JSON.stringify(source)})`))
  )
    await ui.click(toggle);
  await ui.replace(source, fixture);
  await save(fixture);
  await ui.click(toggle);
  if (
    !(await evaluateJson(
      cdp,
      "interactive active",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    ))
  )
    await ui.click('button[role="switch"][aria-checked="false"]');
  async function state() {
    return observeChild(
      cdp,
      `(()=>{const count=document.querySelector('#count'),action=document.querySelector('#action');return {text:document.body?.innerText,count:count?.textContent,color:count&&getComputedStyle(count).color,border:action&&getComputedStyle(action).borderTopWidth,viewport:[...document.querySelectorAll('meta[name="viewport"]')].map(e=>e.content),refresh:!!document.querySelector('meta[http-equiv="refresh"]'),url:location.href,button:action&&(()=>{const r=action.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()};})()`,
    );
  }
  async function until(label, predicate) {
    for (let n = 0; n < 80; n++) {
      const result = await state();
      if (result && predicate(result)) return result;
      await sleep(150);
    }
    throw Error(`Timed out ${label}: ${JSON.stringify(await state())}`);
  }
  const ready = await until(
    "scripts paint & confinement",
    (s) =>
      s.text?.includes("Local HTTP script ready") &&
      s.text.includes("Parent isolated") &&
      s.count === "0",
  );
  if (
    ready.refresh ||
    ready.viewport.length !== 1 ||
    ready.viewport[0] !== "width=device-width, initial-scale=1" ||
    ready.color !== "rgb(20, 80, 30)" ||
    ready.border !== "3px"
  )
    throw Error(`Interactive initial outcome ${JSON.stringify(ready)}`);
  const frame = await evaluateJson(
    cdp,
    "interactive frame native pointer bounds",
    `(()=>{const r=document.querySelector('iframe[title="Interactive HTML preview"]').getBoundingClientRect();return{x:r.x,y:r.y};})()`,
  );
  await mouseClick(cdp, frame.x + ready.button.x, frame.y + ready.button.y);
  await until("inline handler visibly increments", (s) => s.count === "1");
  await ui.click(toggle);
  const edited = fixture
    .replace("rgb(20,80,30)", "rgb(40,30,120)")
    .replace("3px solid", "5px solid");
  await ui.replace(source, edited);
  await until(
    "multiple style blocks update without restarting scripts",
    (s) => s.count === "1" && s.color === "rgb(40, 30, 120)" && s.border === "5px",
  );
  await save(edited);
  await ui.click(toggle);
  await navigate("html");
  await waitFor(
    cdp,
    "fresh interactive document ready",
    `!!document.querySelector(${JSON.stringify(toggle)})`,
  );
  if (
    !(await evaluateJson(
      cdp,
      "fresh interactive mode",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    ))
  )
    await ui.click('button[role="switch"][aria-checked="false"]');
  await until(
    "fresh reopen uses saved CSS & reruns scripts",
    (s) =>
      s.count === "0" &&
      s.color === "rgb(40, 30, 120)" &&
      s.border === "5px" &&
      s.text.includes("Local HTTP script ready") &&
      s.text.includes("Parent isolated"),
  );
  await ui.click(toggle);
  const authoredViewport = edited.replace(
    "<head>",
    '<head><meta name="viewport" content="width=320">',
  );
  await ui.replace(source, authoredViewport);
  await save(authoredViewport);
  await ui.click(toggle);
  await until(
    "authored viewport survives live rebuild without duplication",
    (s) =>
      s.viewport.length === 1 &&
      s.viewport[0] === "width=320" &&
      s.text?.includes("Local HTTP script ready"),
  );
  await ui.click(toggle);
  const developmentSource =
    '<!doctype html><html><head></head><body><div id="vr-boot">Loading…</div><script src="/boot.js"></script><script type="module" src="/src/main.tsx"></script></body></html>';
  await ui.replace(source, developmentSource);
  await save(developmentSource);
  await ui.click(toggle);
  await until(
    "unsupported source shows useful development-server notice",
    (s) =>
      s.text?.includes("Development server required") &&
      s.text.includes("localhost URL in ViewRight") &&
      !s.text.includes("Loading…"),
  );
  // A page script appends a node that source never contained. Its stamped container (#host) keeps
  // data-vr-edit-path, so the double-click reaches the parent, which cannot map the runtime text
  // back to source and refuses with the Source action. Interactive is restored, Safe never opens.
  const runtimeSource = `<!doctype html><html><head></head><body><div id="host"><p>from source</p></div><script>const p=document.createElement('p');p.id='runtime';p.textContent='made by script';document.getElementById('host').append(p)</script></body></html>`;
  await ui.click(toggle);
  await ui.replace(source, runtimeSource);
  await save(runtimeSource);
  await ui.click(toggle);
  await until("runtime script paragraph paints", (s) => s.text?.includes("made by script"));
  // Aim at the text itself, near the left edge: the paragraph spans the pane, and its centre sits
  // under the "Saved" toast, which would take the click.
  const runtime = await observeChild(
    cdp,
    `(()=>{const r=document.querySelector('#runtime').getBoundingClientRect();return{x:r.x+Math.min(20,r.width/2),y:r.y+r.height/2};})()`,
  );
  const runtimeFrame = await evaluateJson(
    cdp,
    "runtime frame native pointer bounds",
    `(()=>{const r=document.querySelector('[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]').getBoundingClientRect();return{x:r.x,y:r.y};})()`,
  );
  await mouseDoubleClick(cdp, runtimeFrame.x + runtime.x, runtimeFrame.y + runtime.y);
  await waitFor(
    cdp,
    "runtime-only block refusal toast with Edit in Source",
    `[...document.querySelectorAll('.vr-toast-row')].some((row)=>row.querySelector('span')?.textContent==='This content can only be edited in Source'&&[...row.querySelectorAll('button')].some((button)=>button.textContent.trim()==='Edit in Source'))`,
  );
  await waitFor(
    cdp,
    "refused runtime edit restores Interactive without opening Safe",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]')&&!document.querySelector(${JSON.stringify(source)})`,
  );
  await ui.click(".vr-toast-row button:not([aria-label])");
  await waitFor(
    cdp,
    "Edit in Source opens the page source drawer",
    `!!document.querySelector(${JSON.stringify(source)})`,
  );
  if (
    !(await evaluateJson(
      cdp,
      "runtime refusal leaves document source unchanged",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(runtimeSource)}`,
    ))
  )
    throw Error("Runtime-only block refusal changed the document source");
  await ui.click(toggle);
  await ui.click(toggle);
  await ui.replace(source, baseline);
  await save(baseline);
  await ui.click(toggle);
  // Content outside every stamped block (a <span> directly under <body>) has no editable target, so a
  // double-click offers the same Source notice; a form control stays silent. blockSelectionToast
  // suppresses an identical message for 6 s, so let the previous step's toast age out first.
  const outsideSource = `<!doctype html><html><head></head><body><span id="loose">loose text outside blocks</span><input id="field" value="field value" style="display:block;margin-top:40px;width:200px"></body></html>`;
  const sourceToastProbe = `[...document.querySelectorAll('.vr-toast-row')].some((row)=>row.querySelector('span')?.textContent==='This content can only be edited in Source')`;
  await ui.click(toggle);
  await ui.replace(source, outsideSource);
  await save(outsideSource);
  await ui.click(toggle);
  await sleep(6500);
  await waitFor(cdp, "earlier Source notice has cleared", `!(${sourceToastProbe})`);
  const outsideFrame = await evaluateJson(
    cdp,
    "outside-block frame native pointer bounds",
    `(()=>{const r=document.querySelector('[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]').getBoundingClientRect();return{x:r.x,y:r.y};})()`,
  );
  const field = await observeChild(
    cdp,
    `(()=>{const r=document.querySelector('#field').getBoundingClientRect();return{x:r.x+Math.min(20,r.width/2),y:r.y+r.height/2};})()`,
  );
  await mouseDoubleClick(cdp, outsideFrame.x + field.x, outsideFrame.y + field.y);
  await sleep(1500);
  if (await evaluateJson(cdp, "form control double-click stays silent", sourceToastProbe))
    throw Error("Double-clicking a form control showed the Edit in Source notice");
  const loose = await observeChild(
    cdp,
    `(()=>{const r=document.querySelector('#loose').getBoundingClientRect();return{x:r.x+Math.min(20,r.width/2),y:r.y+r.height/2};})()`,
  );
  await mouseDoubleClick(cdp, outsideFrame.x + loose.x, outsideFrame.y + loose.y);
  await waitFor(
    cdp,
    "text outside any editable block offers Edit in Source",
    `[...document.querySelectorAll('.vr-toast-row')].some((row)=>row.querySelector('span')?.textContent==='This content can only be edited in Source'&&[...row.querySelectorAll('button')].some((button)=>button.textContent.trim()==='Edit in Source'))`,
  );
  await ui.click(toggle);
  await ui.replace(source, baseline);
  await save(baseline);
  await ui.click(toggle);
  return {
    status: "pass",
    outcomes: [
      "native-inline-handler",
      "loopback-http-script",
      "opaque-parent-isolation",
      "meta-refresh-blocked",
      "default-responsive-viewport",
      "multiple-style-hot-apply",
      "script-state-preserved",
      "exact-save",
      "fresh-reopen",
      "authored-viewport-preserved",
      "unsupported-source-actionable-notice",
      "runtime-block-refusal-offers-source",
      "outside-block-text-offers-source",
      "form-control-double-click-silent",
    ],
  };
}
