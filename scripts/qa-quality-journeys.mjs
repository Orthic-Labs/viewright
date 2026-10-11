import { setTimeout as sleep } from "node:timers/promises";
import {
  describeLiveNode,
  evaluateJson,
  key,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { checkTabReorder } from "./qa-tab-reorder.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

async function renderedContrast(cdp, selector) {
  return evaluateJson(
    cdp,
    "computed text contrast",
    `(() => {
      const el=document.querySelector(${JSON.stringify(selector)});
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');
      const parents=[];for(let p=el;p;p=p.parentElement)parents.unshift(p);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,1,1);for(const p of parents){ctx.fillStyle=getComputedStyle(p).backgroundColor;ctx.fillRect(0,0,1,1);}
      const bg=[...ctx.getImageData(0,0,1,1).data];ctx.fillStyle=getComputedStyle(el).color;ctx.fillRect(0,0,1,1);const fg=[...ctx.getImageData(0,0,1,1).data];
      const lum=v=>v.slice(0,3).map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}).reduce((a,c,i)=>a+c*[.2126,.7152,.0722][i],0);const a=lum(bg),b=lum(fg);
      return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),bg,fg};
    })()`,
  );
}

const ACTIVE = '[data-vr-pane-state="active"]';
const DIRTY = `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`;

export async function runQualityJourneys(cdp, navigate, { onlyHtmlFind = false } = {}) {
  const ui = workflowActions(cdp);
  const receipts = {};
  async function route(doc) {
    await navigate(doc);
    await waitFor(cdp, `${doc} document ready`, `!!document.querySelector('${ACTIVE}')`);
  }
  async function settings(section) {
    if (
      !(await evaluateJson(
        cdp,
        "Settings visibility",
        `!!document.querySelector('[aria-label="Close settings"]')`,
      ))
    ) {
      if (
        await evaluateJson(
          cdp,
          "sidebar collapsed",
          `!!document.querySelector('button[aria-label^="Show sidebar"]')`,
        )
      )
        await ui.click('button[aria-label^="Show sidebar"]');
      await ui.click('button[aria-label="Settings"]');
    }
    await ui.button(section, '[role="dialog"]');
  }
  async function closeSettings() {
    await ui.click('button[aria-label="Close settings"]');
  }
  async function editorIs(text) {
    await waitFor(
      cdp,
      `rendered source equals ${text.slice(0, 50)}`,
      `document.querySelector('${ACTIVE} .cm-content')?.textContent === ${JSON.stringify(text)}`,
    );
  }
  async function closeDirty(choice) {
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "dirty close prompts",
      `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
    );
    await ui.button(choice, '[role="alertdialog"]');
  }
  async function readPreview() {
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
        if (!contextId) throw new Error(`Missing live default context for HTML frame ${frameId}`);
      } finally {
        stop();
      }
    } else {
      contextId = (
        await cdp.send("Page.createIsolatedWorld", { frameId, worldName: "qa-observer" })
      ).executionContextId;
    }
    try {
      const result = await cdp.send(
        "Runtime.evaluate",
        {
          ...(contextId ? { contextId } : {}),
          expression: `JSON.stringify({ready:document.readyState,painted:[...document.body?.children??[]].some(e=>{const r=e.getBoundingClientRect();return !['SCRIPT','STYLE'].includes(e.tagName)&&r.width>0&&r.height>0;}),root:{display:getComputedStyle(document.documentElement).display,visibility:getComputedStyle(document.documentElement).visibility,html:document.documentElement.outerHTML.slice(0,1600)},viewport:{width:innerWidth,height:innerHeight},bodyStyle:document.body&&{display:getComputedStyle(document.body).display,visibility:getComputedStyle(document.body).visibility},markRects:[...document.querySelectorAll(".__vr_find")].map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}),text:document.body?.innerText?.slice(0,300),visible:[...document.querySelectorAll(".__vr_find")].every(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=="hidden";}),matches:document.querySelectorAll('.__vr_find').length,active:document.querySelectorAll('.__vr_find_active').length})`,
          returnByValue: true,
        },
        sessionId,
      );
      const value = JSON.parse(result.result.value);
      value.observer = { frameId, targetId: target?.targetId, contextId };
      return value;
    } finally {
      if (sessionId) await cdp.send("Target.detachFromTarget", { sessionId });
    }
  }
  async function previewReady(text) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const state = await readPreview();
      if (state?.ready === "complete" && state.painted && state.text.includes(text)) return state;
      await sleep(250);
    }
    const targets = await cdp.send("Target.getTargets");
    const dom = await evaluateJson(
      cdp,
      "HTML child failure",
      `({frames:[...document.querySelectorAll('iframe')].map(e=>({title:e.title,src:e.src,srcdoc:e.srcdoc?.slice(0,180),length:e.srcdoc?.length,sandbox:e.sandbox.value}))})`,
    );
    throw new Error(
      `HTML child did not render ${text}: ${JSON.stringify({ targets, dom, last: await readPreview() })}`,
    );
  }
  async function reopen() {
    await ui.shortcut("t", 10);
  }

  if (!onlyHtmlFind) {
    console.log(JSON.stringify({ event: "journey_started", journey: "text-disk-lifecycle" }));
    await route("txt");
    const path = await evaluateJson(
      cdp,
      "text identity",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
    );
    const original = await evaluateJson(
      cdp,
      "original QA disk",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
    );
    const saved = "Persisted E2E edit: café 日本語 😀";
    await ui.replace(`${ACTIVE} .cm-content`, saved);
    await waitFor(cdp, "edited text dirty", DIRTY);
    await closeDirty("Cancel");
    await editorIs(saved);
    await waitFor(
      cdp,
      "cancel retains dirty state & original disk",
      `${DIRTY} && window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(original)}`,
    );
    await closeDirty("Save");
    await waitFor(
      cdp,
      "save-on-close commits disk & closes tab",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(saved)} && ![...document.querySelectorAll('[data-vr-tab-path]')].some(el => el.dataset.vrTabPath === ${JSON.stringify(path)})`,
    );
    await reopen();
    await editorIs(saved);
    await waitFor(cdp, "reopened saved file is clean", `!(${DIRTY})`);
    await ui.replace(`${ACTIVE} .cm-content`, "discard this edit");
    await waitFor(cdp, "discard candidate dirty", DIRTY);
    await closeDirty("Don't save");
    await waitFor(
      cdp,
      "discard closes file without disk mutation",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(saved)} && ![...document.querySelectorAll('[data-vr-tab-path]')].some(el => el.dataset.vrTabPath === ${JSON.stringify(path)})`,
    );
    await reopen();
    await editorIs(saved);
    await waitFor(cdp, "discarded buffer cannot reappear", `!(${DIRTY})`);
    await route("txt"); // Reload module/editor state, retain boundary disk.
    await editorIs(saved);
    receipts.textDisk = {
      status: "pass",
      path,
      persisted: saved,
      sourceSha256: await evaluateJson(
        cdp,
        "saved SHA",
        `window.__viewrightQaText.read(${JSON.stringify(path)}).sourceSha256`,
      ),
    };
    console.log(
      JSON.stringify({
        event: "journey_completed",
        journey: "text-disk-lifecycle",
        ...receipts.textDisk,
      }),
    );
    await ui.replace(`${ACTIVE} .cm-content`, original);
    await waitFor(cdp, "baseline text edit reaches app state", DIRTY);
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "restore text fixture through save",
      `!(${DIRTY}) && window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(original)}`,
    );

    receipts.tabReorder = await checkTabReorder(cdp);

    console.log(JSON.stringify({ event: "journey_started", journey: "keyboard-overflow-tabs" }));
    const baseline = await evaluateJson(
      cdp,
      "tab baseline",
      `document.querySelectorAll('[data-vr-tab-path]').length`,
    );
    for (let i = 1; i <= 20; i++) {
      await ui.shortcut("n");
      await waitFor(
        cdp,
        `buffer ${i} created`,
        `document.querySelectorAll('[data-vr-tab-path]').length === ${baseline + i}`,
      );
    }
    const paths = await evaluateJson(
      cdp,
      "tab order",
      `[...document.querySelectorAll('[data-vr-tab-path]')].map(el => el.dataset.vrTabPath)`,
    );
    await key(cdp, "1", "Digit1", 49, 2);
    async function selected(index) {
      await waitFor(
        cdp,
        `tab ${index} owns live pane`,
        `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(paths[index])} && document.querySelector('#vr-main-content')?.dataset.vrDocumentPath === ${JSON.stringify(paths[index])} && !!document.querySelector('${ACTIVE} .cm-editor')`,
      );
    }
    await selected(0);
    for (let cycle = 0; cycle < 2; cycle++) {
      for (let i = 1; i <= paths.length; i++) {
        await key(cdp, "Tab", "Tab", 9, 2);
        await selected(i % paths.length);
      }
    }
    await key(cdp, "Tab", "Tab", 9, 10);
    await selected(paths.length - 1);
    await key(cdp, "3", "Digit3", 51, 2);
    await selected(2);
    await key(cdp, "9", "Digit9", 57, 2);
    await selected(paths.length - 1);
    const overflow = await evaluateJson(
      cdp,
      "overflow scroll geometry",
      `(() => {const list=document.querySelector('.vr-tabs');const tab=list.querySelector('[aria-selected="true"]');const a=list.getBoundingClientRect(),b=tab.getBoundingClientRect();return {overflow:list.scrollWidth>list.clientWidth,selectedVisible:b.left>=a.left-1&&b.right<=a.right+1};})()`,
    );
    if (!overflow.overflow || !overflow.selectedVisible)
      throw new Error(`Overflow navigation failed: ${JSON.stringify(overflow)}`);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "keyboard close removes last buffer",
      `JSON.stringify([...document.querySelectorAll('[data-vr-tab-path]')].map(el=>el.dataset.vrTabPath)) === ${JSON.stringify(JSON.stringify(paths.slice(0, -1)))}`,
    );
    // Untitled buffers are discarded, intentionally excluded from reopen history. Earlier journey
    // steps leave untitled tabs ahead of the file-backed fixture, so address it by identity.
    const fileIndex = paths.findIndex((path) => !path.startsWith("untitled:"));
    if (fileIndex < 0 || fileIndex > 7)
      throw new Error(`File-backed tab index unusable: ${fileIndex}`);
    await key(cdp, String(fileIndex + 1), `Digit${fileIndex + 1}`, 49 + fileIndex, 2);
    await selected(fileIndex);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "file-backed tab closes",
      `!document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath.includes('scratch') && ![...document.querySelectorAll('[data-vr-tab-path]')].some(el => el.dataset.vrTabPath === ${JSON.stringify(paths[fileIndex])})`,
    );
    await reopen();
    await selected(fileIndex);
    const restored = [...paths.slice(0, -1).filter((_, i) => i !== fileIndex), paths[fileIndex]];
    await waitFor(
      cdp,
      "file reopen appends exact original identity",
      `JSON.stringify([...document.querySelectorAll('[data-vr-tab-path]')].map(el=>el.dataset.vrTabPath)) === ${JSON.stringify(JSON.stringify(restored))}`,
    );
    for (let remaining = restored.length; remaining > 1; remaining--) {
      await key(cdp, "1", "Digit1", 49, 2);
      await ui.shortcut("w");
      await waitFor(
        cdp,
        "stress buffer cleanup",
        `document.querySelectorAll('[data-vr-tab-path]').length === ${remaining - 1}`,
      );
    }
    await waitFor(
      cdp,
      "file survives stress cleanup",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(path)}`,
    );
    receipts.keyboardTabs = {
      status: "pass",
      tabs: paths.length,
      forwardSwitches: paths.length * 2,
      overflow,
    };
    console.log(
      JSON.stringify({
        event: "journey_completed",
        journey: "keyboard-overflow-tabs",
        ...receipts.keyboardTabs,
      }),
    );

    console.log(
      JSON.stringify({
        event: "journey_started",
        journey: "settings-persistence-and-rendered-geometry",
      }),
    );
    await route("md");
    if (
      await evaluateJson(
        cdp,
        "Markdown source visible",
        `!!document.querySelector('button[aria-label="Show live editor"]')`,
      )
    )
      await ui.click('button[aria-label="Show live editor"]');
    await waitFor(
      cdp,
      "Markdown live content",
      `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
    );
    await settings("Editor");
    await ui.click('button[aria-label="Spell check off"]');
    await ui.click('button[aria-label="Large source editor size (14px)"]');
    await settings("Privacy");
    await ui.click('button[aria-label="Session restore off"]');
    await settings("About");
    await ui.click('[role="switch"][aria-label="Automatic update checks"]');
    await settings("Typography");
    await ui.click('button[aria-label="High reading contrast"]');
    await closeSettings();
    await route("md");
    if (
      await evaluateJson(
        cdp,
        "Markdown source visible after reload",
        `!!document.querySelector('button[aria-label="Show live editor"]')`,
      )
    )
      await ui.click('button[aria-label="Show live editor"]');
    const persisted = await evaluateJson(
      cdp,
      "persisted preferences",
      `JSON.parse(localStorage.getItem('vr.settings.v1'))`,
    );
    if (
      persisted.spellcheck !== false ||
      persisted.restoreSession !== false ||
      persisted.sourceFontSizePx !== 14 ||
      persisted.contrast !== "high" ||
      persisted.autoCheckUpdates !== true
    )
      throw new Error(`Preferences failed reload: ${JSON.stringify(persisted)}`);
    await settings("About");
    await waitFor(
      cdp,
      "automatic checks persist after reload",
      `document.querySelector('[role="switch"][aria-label="Automatic update checks"]')?.getAttribute("aria-checked") === "true"`,
    );
    await ui.click('[role="switch"][aria-label="Automatic update checks"]');
    await settings("Editor");
    await waitFor(
      cdp,
      "restored editor choices selected",
      `document.querySelector('button[aria-label="Spell check off"]')?.classList.contains('bg-panel-2') && document.querySelector('button[aria-label="Large source editor size (14px)"]')?.classList.contains('bg-panel-2')`,
    );
    await settings("Privacy");
    await waitFor(
      cdp,
      "restored privacy choice selected",
      `document.querySelector('button[aria-label="Session restore off"]')?.classList.contains('bg-panel-2')`,
    );
    await settings("Typography");
    await waitFor(
      cdp,
      "restored contrast choice selected",
      `document.querySelector('button[aria-label="High reading contrast"]')?.classList.contains('bg-panel-2')`,
    );
    await closeSettings();
    await ui.click('button[aria-label="Show raw Markdown source"]');
    await waitFor(
      cdp,
      "source size affects actual editor",
      `!!document.querySelector('${ACTIVE} .cm-content') && parseFloat(getComputedStyle(document.querySelector('${ACTIVE} .cm-content')).fontSize) === 14`,
    );
    await ui.click('button[aria-label="Show live editor"]');

    const themes = [];
    for (const theme of ["Paper", "Black & Grey", "Copper", "Obsidian"]) {
      await settings("Theme");
      await ui.click(`button[aria-label="Theme: ${theme}"]`);
      await waitForAnimationFrames(cdp, "theme paint", 3);
      const themeRows = await evaluateJson(
        cdp,
        "theme controls actual bounds",
        `(() => {const rows=[...document.querySelectorAll('[data-theme-row]')];const parent=document.querySelector('[data-settings-body]').getBoundingClientRect();return rows.map(el=>{const r=el.getBoundingClientRect();return {name:el.dataset.themeRow,left:r.left,right:r.right,top:r.top,bottom:r.bottom,inside:r.left>=parent.left&&r.right<=parent.right,width:r.width};});})()`,
      );
      if (
        themeRows.length !== 3 ||
        themeRows.some((row) => !row.inside || row.width < 200) ||
        themeRows.some((row, i) => i && row.top < themeRows[i - 1].bottom)
      )
        throw new Error(`Theme controls overlap/clip: ${JSON.stringify(themeRows)}`);
      await settings("Typography");
      const contrast = await renderedContrast(cdp, 'button[aria-label="High reading contrast"]');
      if (contrast.ratio < 4.5)
        throw new Error(
          `${theme} selected reading control contrast fails: ${JSON.stringify(contrast)}`,
        );
      await closeSettings();
      const chromeSelector = ".vr-chrome .text-copper";
      await waitFor(
        cdp,
        "accent chrome control visible",
        `!!document.querySelector(${JSON.stringify(chromeSelector)})`,
      );
      const chrome = await renderedContrast(cdp, chromeSelector);
      const point = await evaluateJson(
        cdp,
        "chrome hover bounds",
        `(() => {const r=document.querySelector(${JSON.stringify(chromeSelector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
      );
      await mouseMove(cdp, point.x, point.y);
      await waitForAnimationFrames(cdp, "chrome hover paint", 3);
      const hover = await renderedContrast(cdp, chromeSelector);
      if (chrome.ratio < 4.5 || hover.ratio < 4.5)
        throw new Error(`${theme} chrome contrast fails: ${JSON.stringify({ chrome, hover })}`);
      themes.push({ theme, contrast, chrome, hover, themeRows });
    }

    await ui.click('button[aria-label="Text size"]');
    await ui.button("Reading column");
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "reading appearance popover dismissed",
      `!document.querySelector("#vr-aa-popover")`,
    );
    const geometry = [];
    for (const width of [1500, 900]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await waitForAnimationFrames(cdp, "reading geometry paint", 4);
      const reading = await evaluateJson(
        cdp,
        "actual prose and protected block layout",
        `(() => {
      const doc=document.querySelector('${ACTIVE} .vr-pm-markdown-doc');const r=doc.getBoundingClientRect();const style=getComputedStyle(doc);const prose=doc.querySelector('p').getBoundingClientRect();
      const blocks=[...doc.querySelectorAll(':scope > .vr-pm-protected-block, .vr-pm-code-fence, .vr-pm-table-scroll')].map(el=>{const b=el.getBoundingClientRect();return {kind:el.className,width:b.width,left:b.left,right:b.right,contained:b.left>=r.left-1&&b.right<=r.right+1,overflow:getComputedStyle(el).overflowX,scrollable:el.scrollWidth>el.clientWidth};});
      return {width:innerWidth,pageContained:document.documentElement.scrollWidth<=innerWidth,proseWidth:prose.width,docWidth:r.width,paddingLeft:parseFloat(style.paddingLeft),paddingRight:parseFloat(style.paddingRight),blocks,duplicateTableEditor:!!doc.querySelector('.vr-markdown-table-block-editor'),tableCount:doc.querySelectorAll('table').length};
    })()`,
      );
      if (
        !reading.pageContained ||
        Math.abs(reading.paddingLeft - reading.paddingRight) > 1 ||
        reading.proseWidth > 702 ||
        !reading.blocks.length ||
        reading.blocks.some(
          (b) => !b.contained || (b.scrollable && !["auto", "scroll"].includes(b.overflow)),
        ) ||
        reading.duplicateTableEditor ||
        reading.tableCount !== 1
      )
        throw new Error(`Reading layout fails: ${JSON.stringify(reading)}`);
      geometry.push(reading);
    }
    const blockHover = await evaluateJson(
      cdp,
      "protected hover target",
      `(() => {const e=document.querySelector('[data-vr-protected-preview="code-raw-fallback"]');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await mouseMove(cdp, blockHover.x, blockHover.y);
    await waitFor(
      cdp,
      "protected edit action accepts pointer",
      `getComputedStyle(document.querySelector('[data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]')).pointerEvents === "auto"`,
    );
    await ui.click('[data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]');
    await waitFor(
      cdp,
      "protected code editor mounted",
      `!!document.querySelector('[data-testid="md-code-content"]')`,
    );
    const protectedEditor = await evaluateJson(
      cdp,
      "protected editor surface bounds",
      `(() => {const el=document.querySelector('[data-testid="md-code-content"]');const shell=el.closest('.vr-protected-editor-shell');const doc=document.querySelector('${ACTIVE} .vr-pm-markdown-doc');const a=el.getBoundingClientRect(),b=doc.getBoundingClientRect();return {contained:a.left>=b.left&&a.right<=b.right,surfaceMatches:(()=>{const c=document.createElement("canvas").getContext("2d");c.fillStyle=getComputedStyle(shell).backgroundColor;const actual=c.fillStyle;c.fillStyle=getComputedStyle(doc).getPropertyValue("--reader-surface").trim();return actual===c.fillStyle;})(),background:getComputedStyle(shell).backgroundColor,reader:getComputedStyle(doc).getPropertyValue('--reader-surface').trim(),fg:getComputedStyle(el).color};})()`,
    );
    if (!protectedEditor.contained || !protectedEditor.surfaceMatches)
      throw new Error(`Protected editor clipped: ${JSON.stringify(protectedEditor)}`);
    const editorContrast = await renderedContrast(cdp, '[data-testid="md-code-content"]');
    if (editorContrast.ratio < 4.5)
      throw new Error(`Protected editor contrast fails: ${JSON.stringify(editorContrast)}`);
    await ui.click('[data-testid="md-code-cancel"]');
    receipts.protectedEditor = { status: "pass", ...protectedEditor, contrast: editorContrast };
    // Switch back to full-width via actual toolbar; prove geometry expands on wide viewport.
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1500,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await ui.click('button[aria-label="Text size"]');
    await ui.button("Full width");
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "full-width appearance popover dismissed",
      `!document.querySelector("#vr-aa-popover")`,
    );
    await waitFor(
      cdp,
      "full-width prose expands beyond reading column",
      `document.querySelector('${ACTIVE} .vr-pm-markdown-doc p')?.getBoundingClientRect().width > 702`,
    );
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 900,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await route("md");
    // Restore preferences for independent existing suite; exercise Reset rather than inject settings.
    await settings("Typography");
    await ui.button("Reset to defaults");
    await closeSettings();
    receipts.settingsLayout = {
      status: "pass",
      persisted: {
        spellcheck: persisted.spellcheck,
        restoreSession: persisted.restoreSession,
        sourceFontSizePx: persisted.sourceFontSizePx,
        contrast: persisted.contrast,
        autoCheckUpdates: persisted.autoCheckUpdates,
      },
      themes,
      geometry,
    };
    console.log(
      JSON.stringify({
        event: "journey_completed",
        journey: "settings-persistence-and-rendered-geometry",
        ...receipts.settingsLayout,
      }),
    );
  }
  console.log(JSON.stringify({ event: "journey_started", journey: "html-find-source-roundtrip" }));
  await route("html");
  await waitFor(
    cdp,
    "HTML preview mounted",
    `!!document.querySelector('iframe[title*="HTML preview"]')`,
  );
  await waitFor(
    cdp,
    "HTML authored preview built",
    `document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc')?.includes('Local HTML preview')`,
  );
  await waitForAnimationFrames(cdp, "HTML authored preview paint", 6);
  const htmlPath = await evaluateJson(
    cdp,
    "HTML disk path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const htmlOriginal = await evaluateJson(
    cdp,
    "HTML baseline",
    `window.__viewrightQaText.read(${JSON.stringify(htmlPath)}).content`,
  );
  async function find(term, count) {
    await ui.shortcut("f");
    await ui.replace('input[aria-label="Find text"]', term);
    await waitFor(
      cdp,
      "Find count matches rendered surface",
      `document.querySelector('[data-vr-find-placement]')?.textContent.includes('1 / ${count}')`,
    );
  }
  await previewReady("Local HTML preview");
  await find("preview", 2);
  await ui.click('button[aria-label="Toggle source"]');
  await waitFor(
    cdp,
    "surface change closes stale preview Find",
    `!document.querySelector('input[aria-label="Find text"]') && !!document.querySelector('${ACTIVE} .cm-content')`,
  );
  await ui.replace(`${ACTIVE} .cm-content`, "<h1>Journey needle</h1><p>needle café</p>");
  await find("needle", 2);
  await waitFor(
    cdp,
    "source highlights visible",
    `document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length === 2`,
  );
  await ui.click('button[aria-label="Toggle source"]');
  await waitFor(
    cdp,
    "source-to-preview clears Find",
    `!document.querySelector('input[aria-label="Find text"]')`,
  );
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "HTML committed at boundary",
    `window.__viewrightQaText.read(${JSON.stringify(htmlPath)}).content.includes('Journey needle') && !(${DIRTY})`,
  );
  await previewReady("Journey needle");
  await find("needle", 2);
  const preview = await readPreview();
  if (
    preview.matches !== 2 ||
    preview.active !== 1 ||
    !preview.visible ||
    !preview.text.includes("Journey needle")
  )
    throw new Error(
      `Rendered HTML Find failed: ${JSON.stringify({ preview, parent: await evaluateJson(cdp, "HTML iframe layout", `(()=>{const e=document.querySelector('iframe[title="Interactive HTML preview"]');const r=e.getBoundingClientRect();return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},styles:{display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility},parents:[e.parentElement,e.parentElement.parentElement].map(p=>({class:p.className,display:getComputedStyle(p).display,rect:p.getBoundingClientRect().toJSON()}))};})()`) })}`,
    );
  await key(cdp, "Escape", "Escape", 27);
  await ui.click('button[aria-label="Toggle source"]');
  await ui.replace(`${ACTIVE} .cm-content`, htmlOriginal);
  await waitFor(cdp, "baseline HTML edit reaches app state", DIRTY);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "HTML baseline restored by real save",
    `!(${DIRTY}) && window.__viewrightQaText.read(${JSON.stringify(htmlPath)}).content === ${JSON.stringify(htmlOriginal)}`,
  );
  receipts.htmlFind = { status: "pass", preview, sourceMatches: 2, staleFindClosed: true };
  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: "html-find-source-roundtrip",
      ...receipts.htmlFind,
    }),
  );
  return receipts;
}
