import { evaluateJson, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

export async function checkTabReorder(cdp) {
  const ui = workflowActions(cdp);
  const viewport = await evaluateJson(
    cdp,
    "reorder viewport",
    `({width:innerWidth,height:innerHeight})`,
  );
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const orderExpression = `[...document.querySelectorAll('[data-vr-tab-path]')].map(el=>el.dataset.vrTabPath)`;
  const baseline = await evaluateJson(cdp, "reorder baseline", orderExpression);
  for (let i = 1; i <= 4; i++) {
    await ui.shortcut("n");
    await waitFor(
      cdp,
      "reorder buffer created",
      `document.querySelectorAll('[data-vr-tab-path]').length === ${baseline.length + i}`,
    );
  }
  const original = await evaluateJson(cdp, "reorder original paths", orderExpression);
  const [a, b, c, d] = original.slice(-4);
  async function geometry(path) {
    return evaluateJson(
      cdp,
      "rendered tab geometry",
      `(()=>{const el=[...document.querySelectorAll('[data-vr-tab-path]')].find(e=>e.dataset.vrTabPath===${JSON.stringify(path)});const r=el.getBoundingClientRect();const list=el.closest('.vr-tabs').getBoundingClientRect();if(r.left<list.left||r.right>list.right)throw Error('Reorder tab outside visible strip');return {left:r.left,width:r.width,x:r.left+20,y:r.top+r.height/2};})()`,
    );
  }
  async function drag(from, to, after = false, jitter = false) {
    const start = await geometry(from),
      target = await geometry(to);
    const x = jitter ? start.x + 8 : target.left + target.width * (after ? 0.8 : 0.2);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: start.x, y: start.y });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: start.x,
      y: start.y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    for (let i = 1; i <= 6; i++)
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: start.x + ((x - start.x) * i) / 6,
        y: start.y,
        button: "left",
        buttons: 1,
      });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y: start.y,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
  }
  async function assertOrder(paths, selected) {
    await waitFor(
      cdp,
      "drag order & selected pane",
      `JSON.stringify(${orderExpression})===${JSON.stringify(JSON.stringify(paths))} && document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(selected)} && document.querySelector('#vr-main-content')?.dataset.vrDocumentPath===${JSON.stringify(selected)} && !!document.querySelector('[data-vr-pane-state="active"] .cm-editor')`,
    );
  }
  await drag(b, d);
  await assertOrder([...baseline, a, c, b, d], d);
  await drag(b, d, true);
  await assertOrder([...baseline, a, c, d, b], d);
  await drag(a, a, false, true);
  await assertOrder([...baseline, a, c, d, b], a);
  for (const path of [a, c, d, b]) {
    await ui.click(`[data-vr-tab-path=${JSON.stringify(path)}]`);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "reorder buffer closed",
      `!(${orderExpression}).includes(${JSON.stringify(path)})`,
    );
  }
  await waitFor(
    cdp,
    "reorder cleanup restores baseline",
    `JSON.stringify(${orderExpression})===${JSON.stringify(JSON.stringify(baseline))}`,
  );
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    ...viewport,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const receipt = {
    status: "pass",
    workflows: ["rightward-before-target", "rightward-after-last", "own-slot-jitter-activates"],
    buffers: 4,
    cleanup: "exact baseline order",
  };
  console.log(
    JSON.stringify({ event: "journey_completed", journey: "native-tab-reorder", ...receipt }),
  );
  return receipt;
}
