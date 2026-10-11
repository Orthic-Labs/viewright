import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import {
  describeLiveNode,
  evaluateJson,
  key,
  mouseClick,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Observe loopback content through its real iframe target. Page.Runtime cannot read this document
// directly because it is cross-origin with ViewRight, so this keeps assertions on rendered child DOM.
async function observeChild(cdp, expression) {
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: '[data-vr-pane-state="active"] iframe[title="Live URL preview"]',
  });
  if (!nodeId) return null;
  const { node } = await describeLiveNode(cdp, nodeId);
  const frameId = node.frameId;
  if (!frameId) return null;
  const targets = await cdp.send("Target.getTargets");
  const target = targets.targetInfos.find(
    (entry) => entry.type === "iframe" && entry.targetId === frameId,
  );
  let contextId;
  let sessionId;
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
        for (let attempt = 0; attempt < 10 && !contexts.length; attempt += 1) await sleep(25);
        contextId = contexts.at(-1)?.id;
      } finally {
        stop();
      }
    }
    if (!contextId) {
      contextId = (
        await cdp.send("Page.createIsolatedWorld", {
          frameId,
          worldName: "qa-live-url-observer",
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

export async function runWebConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const fixtureHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:16px sans-serif;padding:24px}button{padding:8px 12px}</style></head><body><h1>Loopback preview</h1><button id="increment" type="button">Increment</button><p id="count">0</p><p id="isolation">Waiting</p><script>window.count=0;document.querySelector('#increment').addEventListener('click',()=>{window.count+=1;document.querySelector('#count').textContent=String(window.count)});try{void parent.document.body;document.querySelector('#isolation').textContent='Unsafe parent access'}catch{document.querySelector('#isolation').textContent='Parent isolated'}</script></body></html>`;
  const server = createServer((request, response) => {
    if (new URL(request.url ?? "/", "http://127.0.0.1").pathname !== "/live.html") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
    });
    response.end(fixtureHtml);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Loopback fixture did not bind");
  const fixtureUrl = `http://127.0.0.1:${address.port}/live.html`;
  try {
    await navigate("txt");
    const appOrigin = await evaluateJson(cdp, "ViewRight app origin", "location.origin");
    async function openUrl(value) {
      // NewOpenMenu closes with an 80ms transition after its item invokes onOpenUrl. A repeated
      // native journey must wait for that real close, otherwise New toggles the still-closing menu
      // closed and the second Open URL item is absent.
      await waitFor(cdp, "previous New menu close", `!document.querySelector('[role="menu"]')`);
      const sidebarCollapsed = await evaluateJson(
        cdp,
        "sidebar state before Open URL",
        `!!document.querySelector('aside button[aria-label^="Show sidebar"]')`,
      );
      if (sidebarCollapsed) {
        await ui.click('aside button[aria-label^="Show sidebar"]');
        await waitFor(
          cdp,
          "sidebar expanded for Open URL",
          `!!document.querySelector('aside[data-vr-sidebar="expanded"] button[title="New document"]')`,
        );
      }
      await ui.button("New", "aside");
      await waitFor(cdp, "New menu opened", `!!document.querySelector('[role="menu"]')`);
      await ui.button("Open URL…");
      await ui.replace('input[placeholder^="e.g. localhost:5173"]', value);
      await ui.button("Open", '[role="dialog"][aria-label="Open URL"]');
      await waitFor(
        cdp,
        "Open URL submission settled",
        `(()=>{const dialog=document.querySelector('[role="dialog"][aria-label="Open URL"]');return !dialog||dialog.textContent.includes("Enter a URL")})()`,
      );
      // Invalid app-origin normalization can leave OpenUrlDialog mounted with inline validation.
      // Close that real prompt through its native Escape path before the next sidebar action.
      const promptState = await evaluateJson(
        cdp,
        "Open URL submit lifecycle",
        `(()=>{const dialog=document.querySelector('[role="dialog"][aria-label="Open URL"]');return {open:!!dialog,error:dialog?.textContent||""}})()`,
      );
      if (promptState.open) {
        await key(cdp, "Escape", "Escape", 27);
        await waitFor(
          cdp,
          "Open URL prompt dismissed",
          `!document.querySelector('[role="dialog"][aria-label="Open URL"]')`,
        );
      }
    }

    await openUrl(appOrigin);
    await waitFor(
      cdp,
      "self-origin live preview rejection",
      `document.body.innerText.includes("ViewRight cannot frame its own app origin")`,
    );
    const pathsAfterSelfOrigin = await evaluateJson(
      cdp,
      "self-origin did not create a web tab",
      `[...document.querySelectorAll("[data-vr-tab-path]")].map((tab) => tab.dataset.vrTabPath)`,
    );
    if (pathsAfterSelfOrigin.some((path) => path.includes(appOrigin)))
      throw new Error(`Self-origin created a web tab: ${JSON.stringify(pathsAfterSelfOrigin)}`);
    if (
      await evaluateJson(
        cdp,
        "self-origin error overlay",
        `!!document.querySelector('button[aria-label="Close error"]')`,
      )
    ) {
      await ui.click('button[aria-label="Close error"]');
      await waitFor(
        cdp,
        "self-origin error overlay dismissed",
        `!document.querySelector('button[aria-label="Close error"]')`,
      );
    }

    await openUrl(fixtureUrl);
    await waitFor(
      cdp,
      "live URL iframe",
      `!!document.querySelector('[data-vr-pane-state="active"] iframe[title="Live URL preview"]')`,
    );
    const initial = await observeChild(
      cdp,
      `(()=>{const button=document.querySelector('#increment');return {url:location.href,count:document.querySelector('#count')?.textContent,isolation:document.querySelector('#isolation')?.textContent,viewport:[...document.querySelectorAll('meta[name="viewport"]')].map((node)=>node.content),button:(()=>{const r=button?.getBoundingClientRect();return r&&{x:r.x+r.width/2,y:r.y+r.height/2}})()}})()`,
    );
    if (
      !initial ||
      initial.url !== fixtureUrl ||
      initial.count !== "0" ||
      initial.isolation !== "Parent isolated" ||
      initial.viewport.length !== 1 ||
      initial.viewport[0] !== "width=device-width, initial-scale=1" ||
      !initial.button
    )
      throw new Error(`Unexpected live URL initial state: ${JSON.stringify(initial)}`);
    const sandbox = await evaluateJson(
      cdp,
      "live URL sandbox",
      `document.querySelector('[data-vr-pane-state="active"] iframe[title="Live URL preview"]')?.getAttribute("sandbox")`,
    );
    if (sandbox !== "allow-scripts allow-same-origin allow-forms allow-popups")
      throw new Error(`Unexpected live URL sandbox: ${sandbox}`);

    const frame = await evaluateJson(
      cdp,
      "live URL iframe pointer bounds",
      `(()=>{const r=document.querySelector('[data-vr-pane-state="active"] iframe[title="Live URL preview"]').getBoundingClientRect();return{x:r.x,y:r.y}})()`,
    );
    await mouseClick(cdp, frame.x + initial.button.x, frame.y + initial.button.y);
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const current = await observeChild(cdp, `document.querySelector('#count')?.textContent`);
      if (current === "1") break;
      if (attempt === 79) throw new Error(`Live URL native pointer did not increment: ${current}`);
      await sleep(100);
    }

    async function assertViewport(label, expectedPressed, expectedWidth) {
      await ui.click(`button[aria-label="${label}"]`);
      await waitFor(
        cdp,
        `${label} live URL viewport`,
        `document.querySelector('button[aria-label="${label}"]')?.getAttribute("aria-pressed")==="true"`,
      );
      const geometry = await evaluateJson(
        cdp,
        `${label} live URL geometry`,
        `(()=>{const frame=document.querySelector('[data-vr-pane-state="active"] iframe[title="Live URL preview"]');return {pressed:frame&&document.querySelector('button[aria-label="${label}"]')?.getAttribute("aria-pressed"),width:frame?.parentElement?.style.width||"",iframeWidth:frame?.getBoundingClientRect().width}})()`,
      );
      if (geometry.pressed !== expectedPressed || geometry.width !== expectedWidth)
        throw new Error(`Unexpected ${label} live URL geometry: ${JSON.stringify(geometry)}`);
    }
    await assertViewport("Mobile", "true", "390px");
    await assertViewport("Tablet", "true", "768px");
    await assertViewport("Desktop", "true", "");

    await ui.click('button[aria-label="Reload preview"]');
    let afterReload = null;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      afterReload = await observeChild(
        cdp,
        `({url:location.href,count:document.querySelector('#count')?.textContent})`,
      );
      if (afterReload?.url === fixtureUrl && afterReload.count === "0") break;
      await sleep(100);
    }
    if (afterReload?.url !== fixtureUrl || afterReload.count !== "0")
      throw new Error(`Live URL reload did not reset child state: ${JSON.stringify(afterReload)}`);

    await openUrl(appOrigin);
    await waitFor(
      cdp,
      "self-origin rejection after live preview",
      `document.body.innerText.includes("ViewRight cannot frame its own app origin")`,
    );
    return {
      status: "pass",
      outcomes: [
        "local-http-live-url",
        "native-cross-origin-input",
        "sandboxed-parent-isolation",
        "self-origin-block",
        "viewport-desktop-tablet-mobile",
        "reload-resets-rendered-child",
      ],
    };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}
