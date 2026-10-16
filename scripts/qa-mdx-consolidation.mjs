import { setTimeout as sleep } from "node:timers/promises";
import {
  describeLiveNode,
  evaluate,
  evaluateJson,
  key,
  mouseClick,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE_TAB = '[data-vr-tab-path][aria-selected="true"]';
const PREVIEW = 'iframe[title="MDX preview"]';
const SOURCE = '[data-vr-pane-state="active"] .cm-content';
const SHOW_SOURCE = 'button[aria-label="Show MDX source"]';
const SHOW_PREVIEW = 'button[aria-label="Show MDX preview"]';

const INITIAL_SOURCE = `# MDX consolidation

Needle one. Needle two.

<button onClick={(event) => { event.currentTarget.textContent = "Clicked"; }}>Press</button>
`;

// Read-only observer for the opaque MDX child. The parent cannot use contentDocument because the
// iframe deliberately has no allow-same-origin capability; CDP attaches to its isolated target.
async function observeMdx(cdp, expression) {
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: `[data-vr-pane-state="active"] ${PREVIEW}`,
  });
  if (!nodeId) return null;
  const { node } = await describeLiveNode(cdp, nodeId);
  const frameId = node.frameId;
  if (!frameId) return null;

  const targets = await cdp.send("Target.getTargets");
  const target = targets.targetInfos.find(
    (entry) => entry.type === "iframe" && entry.targetId === frameId,
  );
  let sessionId;
  let contextId;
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
      if (!contextId) throw Error("Missing MDX child context");
    } else {
      contextId = (
        await cdp.send("Page.createIsolatedWorld", {
          frameId,
          worldName: "qa-mdx-observer",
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

async function waitForMdx(cdp, label, predicate, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await observeMdx(cdp, `(${predicate})`);
    if (state) return state;
    await sleep(150);
  }
  throw Error(`Timed out waiting for ${label}`);
}

async function mdxButtonPoint(cdp) {
  return evaluateJson(
    cdp,
    "MDX native button bounds",
    `(() => {
      const frame = document.querySelector(${JSON.stringify(PREVIEW)});
      const r = frame.getBoundingClientRect();
      return {x: r.left, y: r.top};
    })()`,
  );
}

export async function runMdxConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = [];
  const findModifiers = process.platform === "darwin" ? 4 : 2;

  await navigate("mdx");
  await waitFor(cdp, "MDX active tab", `!!document.querySelector(${JSON.stringify(ACTIVE_TAB)})`);
  await waitFor(cdp, "MDX preview frame", `!!document.querySelector(${JSON.stringify(PREVIEW)})`);
  const sandbox = await evaluateJson(
    cdp,
    "MDX opaque sandbox attributes",
    `(() => { const value = document.querySelector(${JSON.stringify(PREVIEW)})?.getAttribute("sandbox") ?? ""; return value.split(/\\s+/).filter(Boolean); })()`,
  );
  if (!sandbox.includes("allow-scripts") || sandbox.includes("allow-same-origin"))
    throw Error(`MDX iframe sandbox is not opaque: ${JSON.stringify(sandbox)}`);

  const path = await evaluateJson(
    cdp,
    "MDX fixture path",
    `document.querySelector(${JSON.stringify(ACTIVE_TAB)}).dataset.vrTabPath`,
  );
  if (path !== "D:\\ViewRight QA\\runtime.mdx") throw Error(`Unexpected MDX fixture path: ${path}`);

  const baseline = await evaluateJson(
    cdp,
    "MDX exact fixture bytes",
    `window.__viewrightQaText.read(${JSON.stringify(path)})`,
  );
  if (baseline?.content !== INITIAL_SOURCE)
    throw Error("MDX fixture source changed before journey");
  const initialSha = baseline.sourceSha256;

  await waitForMdx(
    cdp,
    "MDX rendered heading and button",
    `(() => document.body?.textContent?.includes("Needle one.") && document.querySelector("button")?.textContent === "Press")()`,
  );

  // The sandboxed frame receives the app theme as --vr-* custom properties read from the live
  // app tokens (replaces mdxTheme.test.ts: token mapping, frame application).
  const appTheme = await evaluateJson(
    cdp,
    "app theme tokens",
    `(() => { const s = getComputedStyle(document.documentElement); return { paper: s.getPropertyValue("--paper").trim(), copper: s.getPropertyValue("--copper").trim() }; })()`,
  );
  if (!appTheme.paper || !appTheme.copper) throw Error("app theme tokens are empty");
  await waitForMdx(
    cdp,
    "MDX frame themed from the app tokens",
    `(() => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue("--vr-fg").trim() === ${JSON.stringify(appTheme.paper)} && s.getPropertyValue("--vr-link").trim() === ${JSON.stringify(appTheme.copper)}; })()`,
    15_000,
  );
  receipts.push("MDX frame custom properties follow the live app theme tokens");

  const frameIdentity = await evaluate(
    cdp,
    "remember MDX frame",
    `(() => { window.__qaMdxFrame = document.querySelector(${JSON.stringify(PREVIEW)}); return true; })()`,
  );
  if (!frameIdentity) throw Error("MDX frame was not mounted");

  const button = await observeMdx(
    cdp,
    `(() => { const el = document.querySelector("button"); if (!el) return null; const r = el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,text:el.textContent}; })()`,
  );
  if (!button || button.text !== "Press")
    throw Error(`MDX button did not paint: ${JSON.stringify(button)}`);
  await waitForAnimationFrames(cdp, "MDX button paint", 3);
  const frame = await mdxButtonPoint(cdp);
  await mouseClick(cdp, frame.x + button.x, frame.y + button.y);
  await waitForMdx(
    cdp,
    "MDX JSX button execution",
    `document.querySelector("button")?.textContent === "Clicked"`,
  );
  receipts.push("sandboxed JSX rendered and native click executed onClick");

  async function openSource() {
    if (
      !(await evaluateJson(
        cdp,
        "MDX source state",
        `!!document.querySelector(${JSON.stringify(SOURCE)})`,
      ))
    )
      await ui.click(SHOW_SOURCE);
    await waitFor(cdp, "MDX source editor", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  }
  async function openPreview() {
    if (
      await evaluateJson(
        cdp,
        "MDX preview state",
        `!!document.querySelector(${JSON.stringify(SHOW_PREVIEW)})`,
      )
    )
      await ui.click(SHOW_PREVIEW);
    await waitFor(cdp, "MDX preview mode", `!!document.querySelector(${JSON.stringify(PREVIEW)})`);
  }
  async function waitForSourceText(fragment, label) {
    await waitFor(
      cdp,
      label,
      `document.querySelector(${JSON.stringify(SOURCE)})?.textContent.includes(${JSON.stringify(fragment)})`,
    );
    // Source changes debounce compilation by 150 ms. Let React commit the mirrored source before
    // the view switch, so error-card assertions observe same edit that native input produced.
    await sleep(250);
  }
  async function waitForErrorCard(label, fragment) {
    const deadline = Date.now() + 45_000;
    let state = null;
    while (Date.now() < deadline) {
      state = await evaluateJson(
        cdp,
        `${label} diagnostic`,
        `(() => ({ cards: [...document.querySelectorAll('[data-vr-mdx-error-card]')].map((card) => card.textContent || ''), source: document.querySelector(${JSON.stringify(SOURCE)})?.textContent || null, iframe: !!document.querySelector(${JSON.stringify(PREVIEW)}), bodyTail: (document.body?.innerText || '').slice(-600) }))()`,
      );
      if (state.cards.some((text) => text.includes(fragment))) return state;
      await sleep(250);
    }
    throw Error(`Timed out waiting for ${label}: ${JSON.stringify(state)}`);
  }
  async function closeFind() {
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "MDX Find closed",
      `!document.querySelector('input[aria-label="Find text"]')`,
    );
  }
  async function openFind(term) {
    await ui.shortcut("f", findModifiers);
    await waitFor(
      cdp,
      "MDX Find input",
      `!!document.querySelector('input[aria-label="Find text"]')`,
    );
    await ui.replace('input[aria-label="Find text"]', term);
    await waitFor(
      cdp,
      `MDX Find result for ${term}`,
      `document.querySelector('[data-vr-find-placement]')?.textContent.includes("1 / 1")`,
    );
  }
  async function save(expected) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "MDX exact save",
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content === ${JSON.stringify(expected)} && !document.querySelector(${JSON.stringify(`${ACTIVE_TAB} [data-vr-tab-dirty-indicator]`)})`,
      8_000,
    );
    return evaluateJson(
      cdp,
      "MDX saved bytes and SHA",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
  }

  await openSource();
  if (
    !(await evaluateJson(
      cdp,
      "MDX source keeps preview mounted",
      `document.querySelector(${JSON.stringify(PREVIEW)}) === window.__qaMdxFrame`,
    ))
  )
    throw Error("Opening MDX source remounted preview frame");
  await openFind("Needle two.");
  await waitFor(
    cdp,
    "MDX source Find match",
    `document.querySelectorAll('[data-vr-pane-state="active"] .cm-vr-searchMatch').length === 1`,
  );
  await closeFind();
  receipts.push("source drawer Find selected one CodeMirror match while preview stayed mounted");

  await openPreview();
  await openFind("Needle one.");
  await waitForMdx(
    cdp,
    "MDX preview Find match",
    `document.querySelectorAll('[class~="__vr_find"]').length === 1`,
  );
  await closeFind();
  receipts.push("preview Find selected one in-frame mark");

  await openSource();
  await ui.replace(SOURCE, INITIAL_SOURCE);
  const saved = await save(INITIAL_SOURCE);
  if (saved.sourceSha256 !== initialSha || saved.content !== INITIAL_SOURCE)
    throw Error("MDX save changed exact fixture bytes or SHA");
  receipts.push("native source save preserved exact MDX bytes and SHA");

  // Caret-anchored slash insert menu in the MDX source editor: open, filter, Escape, insert.
  const SLASH_POPUP = ".cm-tooltip-autocomplete";
  const slashLabels = `[...document.querySelectorAll(${JSON.stringify(`${SLASH_POPUP} .cm-completionLabel`)})].map(e=>e.textContent)`;
  await ui.click(SOURCE);
  await key(cdp, "End", "End", 35, findModifiers);
  await cdp.send("Input.insertText", { text: "\n\n/" });
  await waitFor(
    cdp,
    "MDX slash menu opens at the caret",
    `(()=>{const l=${slashLabels};return l.includes("Heading")&&l.includes("Table");})()`,
  );
  await cdp.send("Input.insertText", { text: "hea" });
  await waitFor(
    cdp,
    "MDX slash menu filters as you type",
    `(()=>{const l=${slashLabels};return l.includes("Heading")&&!l.includes("Table");})()`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(cdp, "MDX slash Escape closes menu", `!document.querySelector(${JSON.stringify(SLASH_POPUP)})`);
  await ui.replace(SOURCE, INITIAL_SOURCE);
  await ui.click(SOURCE);
  await key(cdp, "End", "End", 35, findModifiers);
  await cdp.send("Input.insertText", { text: "\n\n/hea" });
  await waitFor(cdp, "MDX slash menu reopens", `${slashLabels}.includes("Heading")`);
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "MDX slash Enter inserts the heading and removes the trigger",
    `(()=>{const t=document.querySelector(${JSON.stringify(SOURCE)})?.textContent||"";return t.includes("## Heading")&&!t.includes("/hea");})()`,
  );
  await ui.replace(SOURCE, INITIAL_SOURCE);
  receipts.push("MDX slash menu opened at the caret, filtered, closed on Escape and inserted on Enter");

  const invalidSyntax = "# MDX consolidation\n\n{\n";
  await ui.replace(SOURCE, invalidSyntax);
  await waitForSourceText("{", "MDX invalid syntax source input");
  await openPreview();
  const syntaxCard = await waitForErrorCard(
    "MDX syntax diagnostic",
    "Unexpected end of file in expression",
  );
  if (!syntaxCard.cards.some((text) => /line \d+/.test(text)))
    throw Error(
      `MDX syntax diagnostic omitted source location: ${JSON.stringify(syntaxCard.cards)}`,
    );
  await openSource();
  await ui.replace(SOURCE, INITIAL_SOURCE);
  await openPreview();
  await waitForMdx(
    cdp,
    "MDX syntax recovery",
    `document.querySelector("button")?.textContent === "Press"`,
  );
  receipts.push("syntax diagnostic surfaced in app error card and recovered to rendered source");

  const bareImport = `import React from "react";\n\n${INITIAL_SOURCE}`;
  await openSource();
  await ui.replace(SOURCE, bareImport);
  await waitForSourceText('import React from "react";', "MDX bare-import source input");
  await openPreview();
  await waitForErrorCard("MDX bare import error card", "Bare import not allowed");
  await openSource();
  await ui.replace(SOURCE, INITIAL_SOURCE);
  await openPreview();
  await waitForMdx(
    cdp,
    "MDX bare import recovery",
    `document.querySelector("button")?.textContent === "Press"`,
  );
  const reopened = await save(INITIAL_SOURCE);
  if (reopened.sourceSha256 !== initialSha || reopened.content !== INITIAL_SOURCE)
    throw Error("MDX recovery save changed exact fixture bytes or SHA");
  await navigate("mdx");
  await waitFor(cdp, "MDX fresh reopen", `!!document.querySelector(${JSON.stringify(PREVIEW)})`);
  await waitForMdx(
    cdp,
    "MDX fresh reopen render",
    `document.querySelector("button")?.textContent === "Press"`,
  );
  const fresh = await evaluateJson(
    cdp,
    "MDX fresh reopen bytes and SHA",
    `window.__viewrightQaText.read(${JSON.stringify(path)})`,
  );
  if (fresh.content !== INITIAL_SOURCE || fresh.sourceSha256 !== initialSha)
    throw Error("MDX fresh reopen changed exact saved bytes or SHA");
  receipts.push("fresh reopen rerendered source with exact saved bytes and SHA");

  const receipt = {
    status: "pass",
    journey: "mdx-consolidation",
    fixture: path,
    outcomes: receipts,
    sourceSha256: fresh.sourceSha256,
  };
  console.log(JSON.stringify({ event: "journey_completed", ...receipt }));
  return receipt;
}
