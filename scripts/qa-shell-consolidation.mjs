import {
  evaluateJson,
  key,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { runAppLifecycle } from "./qa-app-lifecycle.mjs";
import { runQualityJourneys } from "./qa-quality-journeys.mjs";
import { checkTabOverview } from "./qa-tab-overview.mjs";
import { checkTabReorder } from "./qa-tab-reorder.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';

// Native Markdown protected-block route. This deliberately exercises the real editor, source
// switch, close guard, disk adapter, and reopen path; it does not seed the block-draft registry.
export async function runNativeBlockDraftLifecycle(cdp, navigate) {
  const ui = workflowActions(cdp);
  const alert = '[role="alertdialog"][aria-label="Unsaved block edit"]';
  const closeAlert = '[role="alertdialog"][aria-label="Save changes?"]';
  const source = `${ACTIVE} .cm-content`;
  const tab = '[data-vr-tab-path][aria-selected="true"]';

  await navigate("md");
  await waitFor(cdp, "Markdown protected block route", `!!document.querySelector('${ACTIVE}')`);
  const path = await evaluateJson(
    cdp,
    "Markdown draft identity",
    `document.querySelector('${tab}')?.dataset.vrTabPath`,
  );
  // The shared `md` QA fixture contains no indented (raw-fallback) code block. Author the
  // protected block through the real source editor and save it, as the protected-authoring
  // journey does, so the live editor renders it as a protected preview.
  const original = await evaluateJson(
    cdp,
    "Markdown original source",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const fixture = "# Protected corpus\n\n    first\n      second\n\nUntouched café 😀.\n";
  await waitFor(
    cdp,
    "Markdown view toggle for fixture",
    `!!document.querySelector('button[aria-label="Show raw Markdown source"]') || !!document.querySelector('${source}')`,
  );
  await openSource();
  await ui.replace(source, fixture);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "Markdown protected fixture saved",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(fixture)}`,
  );
  await openEditor();
  await waitFor(
    cdp,
    "Markdown protected block fixture",
    `!!document.querySelector('[data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]')`,
  );
  const baseline = await evaluateJson(
    cdp,
    "Markdown draft baseline source",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );

  async function openCode() {
    await waitFor(
      cdp,
      "Markdown protected preview mounted",
      `(() => {const el=document.querySelector('${ACTIVE} [data-vr-protected-preview="code-raw-fallback"]');const r=el?.getBoundingClientRect();return !!el&&!el.closest('[aria-hidden="true"]')&&!!r&&r.width>0&&r.height>0;})()`,
    );
    await waitForAnimationFrames(cdp, "Markdown protected preview paint", 4);
    await waitFor(
      cdp,
      "Markdown protected edit control mounted",
      `!!document.querySelector('${ACTIVE} [data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]')`,
    );
    const point = await evaluateJson(
      cdp,
      "Markdown protected block hover point",
      `(() => {const e=document.querySelector('[data-vr-protected-preview="code-raw-fallback"]');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await mouseMove(cdp, point.x, point.y);
    await waitFor(
      cdp,
      "Markdown protected edit action",
      `getComputedStyle(document.querySelector('${ACTIVE} [data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]')).pointerEvents === "auto"`,
    );
    await ui.click(
      `${ACTIVE} [data-vr-protected-preview="code-raw-fallback"] button[title^="Edit"]`,
    );
    await waitFor(
      cdp,
      "Markdown code draft editor",
      `!!document.querySelector('[data-testid="md-code-content"]')`,
    );
  }
  async function openSource() {
    const sourceOpen = await evaluateJson(
      cdp,
      "Markdown source state",
      `document.querySelector('button[aria-label="Show raw Markdown source"]')?.getAttribute('aria-pressed') === 'true'`,
    );
    if (!sourceOpen) await ui.click('button[aria-label="Show raw Markdown source"]');
    await waitFor(
      cdp,
      "Markdown source after draft decision",
      `(() => {const el=document.querySelector('${source}');const r=el?.getBoundingClientRect();return !!el&&!el.closest('[aria-hidden="true"]')&&!!r&&r.width>0&&r.height>0;})()`,
    );
  }
  async function openEditor() {
    const editorOpen = await evaluateJson(
      cdp,
      "Markdown live view state",
      `document.querySelector('button[aria-label="Show live editor"]')?.getAttribute('aria-pressed') === 'true'`,
    );
    if (!editorOpen) await ui.click('button[aria-label="Show live editor"]');
    await waitFor(
      cdp,
      "Markdown live editor after source decision",
      `(() => {const el=document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]');const r=el?.getBoundingClientRect();return !!el&&!el.closest('[aria-hidden="true"]')&&!!r&&r.width>0&&r.height>0;})()`,
    );
  }
  async function closeDraft(choice) {
    // A dirty tab shows its dot instead of the close button until the pointer is over the tab.
    const tabPoint = await evaluateJson(
      cdp,
      "dirty tab hover point",
      `(() => {const r=document.querySelector('${tab}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await mouseMove(cdp, tabPoint.x, tabPoint.y);
    await waitForAnimationFrames(cdp, "dirty tab hover", 2);
    await ui.click(`${tab} .vr-tab-x`);
    await waitFor(cdp, "Markdown draft close chooser", `!!document.querySelector('${closeAlert}')`);
    await ui.button(choice, closeAlert);
  }

  // View change: Stay preserves local draft, Discard changes view without source mutation.
  await openCode();
  await ui.replace('[data-testid="md-code-content"]', "draft-stay-discard");
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await waitFor(cdp, "block draft view chooser", `!!document.querySelector('${alert}')`);
  const choices = await evaluateJson(
    cdp,
    "block draft view choices",
    `Array.from(document.querySelectorAll('${alert} button')).map((el) => el.textContent.trim())`,
  );
  if (!choices.includes("Stay") || !choices.includes("Discard") || !choices.includes("Done"))
    throw new Error(`Block draft chooser missing choices: ${JSON.stringify(choices)}`);
  await ui.button("Stay", alert);
  await waitFor(
    cdp,
    "block draft Stay keeps editor",
    `document.querySelector('[data-testid="md-code-content"]')?.value.includes('draft-stay-discard')`,
  );
  const draftTabCount = await evaluateJson(
    cdp,
    "draft tab count before switch",
    `document.querySelectorAll('[data-vr-tab-path]').length`,
  );
  await ui.shortcut("n");
  await waitFor(
    cdp,
    "draft tab switch opens scratch tab",
    `document.querySelectorAll('[data-vr-tab-path]').length > ${draftTabCount} && document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath !== ${JSON.stringify(path)}`,
  );
  await ui.click(`[data-vr-tab-path=${JSON.stringify(path)}]`);
  await waitFor(
    cdp,
    "draft tab switch restores editor",
    `document.querySelector('${tab}')?.dataset.vrTabPath === ${JSON.stringify(path)} && document.querySelector('[data-testid="md-code-content"]')?.value.includes('draft-stay-discard')`,
  );
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await waitFor(cdp, "block draft discard chooser", `!!document.querySelector('${alert}')`);
  await ui.button("Discard", alert);
  await openSource();
  const afterDiscard = await evaluateJson(
    cdp,
    "block draft discard source",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  if (afterDiscard !== baseline)
    throw new Error("Discarded Markdown block draft changed disk source");

  // Close guard: Cancel retains editor; Don't save closes without source mutation.
  await openEditor();
  await openCode();
  await ui.replace('[data-testid="md-code-content"]', "draft-close-discard");
  await closeDraft("Cancel");
  await waitFor(
    cdp,
    "close Cancel keeps block draft",
    `document.querySelector('[data-testid="md-code-content"]')?.value.includes('draft-close-discard')`,
  );
  await closeDraft("Don't save");
  await waitFor(
    cdp,
    "discarded draft closes tab",
    `!Array.from(document.querySelectorAll('[data-vr-tab-path]')).some((el) => el.dataset.vrTabPath === ${JSON.stringify(path)})`,
  );
  if (
    (await evaluateJson(
      cdp,
      "close discard source",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
    )) !== baseline
  )
    throw new Error("Close Don't save changed Markdown source");

  // Close Save resolves the draft, persists exact source, and makes reopen observable.
  await ui.shortcut("t", 10);
  await waitFor(
    cdp,
    "reopened Markdown tab",
    `document.querySelector('${tab}')?.dataset.vrTabPath === ${JSON.stringify(path)}`,
  );
  await openCode();
  await ui.replace('[data-testid="md-code-content"]', "draft-close-save");
  await closeDraft("Save");
  await waitFor(
    cdp,
    "saved draft closes tab",
    `!Array.from(document.querySelectorAll('[data-vr-tab-path]')).some((el) => el.dataset.vrTabPath === ${JSON.stringify(path)})`,
  );
  const saved = await evaluateJson(
    cdp,
    "saved Markdown draft source",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  if (saved === baseline || !saved.includes("draft-close-save"))
    throw new Error("Close Save did not persist Markdown draft");
  await ui.shortcut("t", 10);
  await waitFor(
    cdp,
    "reopened saved Markdown draft",
    `document.querySelector('${tab}')?.dataset.vrTabPath === ${JSON.stringify(path)}`,
  );
  await openSource();
  await waitFor(
    cdp,
    "exact reopened Markdown source",
    `document.querySelector(${JSON.stringify(source)})?.textContent?.includes('draft-close-save')`,
  );
  // Restore the shared fixture so later journeys see the original Markdown on disk.
  await ui.replace(source, original);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "Markdown fixture restored",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(original)}`,
  );
  return {
    status: "pass",
    path,
    choices,
    assertions: [
      "draft-view-stay-preserves-editor",
      "draft-tab-switch-preserves-editor",
      "draft-view-discard-keeps-exact-source",
      "close-cancel-preserves-editor",
      "close-dont-save-keeps-exact-source",
      "close-save-persists-draft",
      "reopen-exposes-saved-source",
    ],
  };
}

// One browser journey owns shell-level outcomes that were previously asserted by
// isolated component tests. `navigate` is supplied by qa-browser-functional so this
// module remains reusable by focused runners without starting a server or browser.
export async function runShellConsolidation(cdp, navigate, { runExisting = true } = {}) {
  const receipts = {};
  const ui = workflowActions(cdp);
  const shortcutModifiers = process.platform === "darwin" ? 4 : 2;
  async function toggleSidebarShortcut() {
    await key(cdp, "\\", "Backslash", 220, shortcutModifiers);
  }

  await navigate("txt");
  await waitFor(
    cdp,
    "shell baseline active text pane",
    `!!document.querySelector('${ACTIVE} .cm-editor') && !!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  receipts.baseline = await evaluateJson(
    cdp,
    "shell baseline identity and content",
    `(() => {
      const tab = document.querySelector('[data-vr-tab-path][aria-selected="true"]');
      const pane = document.querySelector('${ACTIVE}');
      const editor = pane?.querySelector('.cm-content');
      return {
        tabPath: tab?.dataset.vrTabPath ?? null,
        panePath: pane?.getAttribute('data-vr-document-path') ?? null,
        tabList: !!document.querySelector('[role="tablist"][aria-label="Open documents"]'),
        tabCount: document.querySelectorAll('[role="tablist"][aria-label="Open documents"] [role="tab"]').length,
        selectedCount: document.querySelectorAll('[role="tablist"][aria-label="Open documents"] [role="tab"][aria-selected="true"]').length,
        hasEditor: !!editor,
        content: editor?.textContent ?? null,
      };
    })()`,
  );
  if (
    !receipts.baseline.tabPath ||
    receipts.baseline.panePath !== receipts.baseline.tabPath ||
    !receipts.baseline.tabList ||
    receipts.baseline.tabCount < 1 ||
    receipts.baseline.selectedCount !== 1 ||
    !receipts.baseline.hasEditor
  )
    throw new Error(`Active tab/pane identity mismatch: ${JSON.stringify(receipts.baseline)}`);

  async function openPalette() {
    await waitFor(
      cdp,
      "mounted app before command palette shortcut",
      `!!document.querySelector('.vr-app-root')&&!!document.querySelector('[data-vr-sidebar-titlebar] button[aria-label="File"]')`,
    );
    await waitForAnimationFrames(cdp, "mounted app paint before command palette", 3);
    await key(cdp, "p", "KeyP", 80, 10);
    try {
      await waitFor(
        cdp,
        "command palette opens",
        `!!document.querySelector('[role="dialog"][aria-label="Command palette"]')`,
      );
    } catch (error) {
      const paletteState = await evaluateJson(
        cdp,
        "command palette shortcut diagnostics",
        `(() => ({
          palette: !!document.querySelector('[role="dialog"][aria-label="Command palette"]'),
          help: !!document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]'),
          dialogs: [...document.querySelectorAll('[role="dialog"]')].map((el) => el.getAttribute('aria-label')),
          active: document.activeElement?.outerHTML?.slice(0, 180) ?? null,
        }))()`,
      );
      throw new Error(
        `${error.message}: command palette shortcut state ${JSON.stringify(paletteState)}`,
      );
    }
  }

  // Browser QA has no seeded DOCX path. Create one through the real New menu so command
  // capabilities are evaluated against an actual mounted DOCX editor, not an empty route.
  async function openNewDocx() {
    await navigate("txt");
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    try {
      await waitFor(
        cdp,
        "DOCX editor mounted for command palette",
        `!!document.querySelector('${ACTIVE} .paged-editor__pages') && !!document.querySelector('button[title="Insert table"]') && (document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath.startsWith('untitled:') || document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath.endsWith('.docx'))`,
        8_000,
      );
    } catch (error) {
      const state = await evaluateJson(
        cdp,
        "DOCX readiness diagnostics",
        `(() => {const tab=document.querySelector('[data-vr-tab-path][aria-selected="true"]');const pane=document.querySelector('${ACTIVE}');return {path:tab?.dataset.vrTabPath??null,pages:!!pane?.querySelector('.paged-editor__pages'),insertTable:!!document.querySelector('button[title="Insert table"]'),body:(pane?.innerText??'').slice(0,240)};})()`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(state)}`);
    }
  }

  await openPalette();
  const paletteIconAudit = await evaluateJson(
    cdp,
    "command palette option icons",
    `(() => {const options=[...document.querySelectorAll('[role="dialog"][aria-label="Command palette"] [role="option"]')];return {count:options.length,allHaveIcon:options.length>0&&options.every(el=>!!el.querySelector('[aria-hidden="true"]'))};})()`,
  );
  if (!paletteIconAudit.allHaveIcon)
    throw new Error(
      `Command palette option icon audit failed: ${JSON.stringify(paletteIconAudit)}`,
    );
  await ui.replace('input[aria-label="Search files and commands"]', "open url");
  await waitFor(
    cdp,
    "command palette filters Open URL",
    `document.querySelectorAll('[role="dialog"][aria-label="Command palette"] [role="option"]').length===1&&document.querySelector('[role="dialog"][aria-label="Command palette"] [role="option"]')?.textContent.includes('Open URL')`,
  );
  await ui.replace('input[aria-label="Search files and commands"]', "keyboard shortcuts");
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "command palette opens keyboard help",
    `!!document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(
    cdp,
    "keyboard help closes",
    `!document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')`,
  );
  // Help restores focus while the palette's 80ms exit timer is still pending; wait for its
  // unmount before sending the next global Ctrl/Cmd+Shift+P toggle.
  await waitFor(
    cdp,
    "command palette closes after keyboard help",
    `!document.querySelector('[role="dialog"][aria-label="Command palette"]')`,
  );
  await openPalette();
  await ui.replace('input[aria-label="Search files and commands"]', "copy document contents");
  await waitFor(
    cdp,
    "command palette exposes text copy",
    `document.querySelector('[role="dialog"][aria-label="Command palette"] [role="option"]')?.textContent.includes('Copy document contents')`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(
    cdp,
    "command palette closes",
    `!document.querySelector('[role="dialog"][aria-label="Command palette"]')`,
  );
  await openNewDocx();
  await openPalette();
  await ui.replace('input[aria-label="Search files and commands"]', "copy document contents");
  await waitFor(
    cdp,
    "command palette omits DOCX whole-document copy",
    `![...document.querySelectorAll('[role="dialog"][aria-label="Command palette"] [role="option"]')].some(el=>el.textContent.includes('Copy document contents'))`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await navigate("md");
  await openPalette();
  await ui.replace('input[aria-label="Search files and commands"]', "export");
  await waitFor(
    cdp,
    "command palette exposes Markdown exports",
    `(() => {const labels=[...document.querySelectorAll('[role="dialog"][aria-label="Command palette"] [role="option"]')].map(el=>el.textContent);return labels.some(x=>x.includes('Export as HTML'))&&labels.some(x=>x.includes('Export as plain text'))&&labels.length===2;})()`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await navigate("mdx");
  await waitFor(
    cdp,
    "MDX route for command palette exports",
    `!!document.querySelector('iframe[title="MDX preview"]')`,
  );
  await openPalette();
  await ui.replace('input[aria-label="Search files and commands"]', "export");
  await waitFor(
    cdp,
    "command palette exposes MDX exports",
    `(() => {const labels=[...document.querySelectorAll('[role="dialog"][aria-label="Command palette"] [role="option"]')].map(el=>el.textContent);return labels.some(x=>x.includes('Export as HTML'))&&labels.some(x=>x.includes('Export as plain text'))&&labels.length===2;})()`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await openNewDocx();
  await openPalette();
  await ui.replace('input[aria-label="Search files and commands"]', "save as");
  await waitFor(
    cdp,
    "command palette exposes DOCX Save As",
    `document.querySelector('[role="dialog"][aria-label="Command palette"] [role="option"]')?.textContent.includes('Save As')`,
  );
  await ui.replace('input[aria-label="Search files and commands"]', "print");
  await waitFor(
    cdp,
    "command palette exposes DOCX Print",
    `document.querySelector('[role="dialog"][aria-label="Command palette"] [role="option"]')?.textContent.includes('Print')`,
  );
  await key(cdp, "Escape", "Escape", 27);
  receipts.commandPalette = {
    status: "pass",
    optionCount: paletteIconAudit.count,
    everyOptionHasIcon: true,
    openUrl: true,
    keyboardHelp: true,
    textCopy: true,
    binaryCopyOmitted: true,
    markdownExports: true,
    mdxExports: true,
    docxSaveAsAndPrint: true,
  };

  await navigate("txt");
  await waitFor(cdp, "toast text editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await ui.replace(`${ACTIVE} .cm-content`, "Shell toast dismissal QA");
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "saved toast is visible",
    `!!document.querySelector('.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]')`,
  );
  const toastAudit = await evaluateJson(
    cdp,
    "saved toast live region",
    `(() => {const row=document.querySelector('.vr-toast-row:not(.vr-toast-exit)');const live=row?.closest('[aria-live]')??row?.parentElement;return {text:row?.textContent?.trim()??'',dismissible:!!row?.querySelector('button[aria-label="Dismiss notification"]'),live:live?.getAttribute('aria-live')??null};})()`,
  );
  if (!toastAudit.dismissible || toastAudit.live !== "polite")
    throw new Error(`Saved toast accessibility failed: ${JSON.stringify(toastAudit)}`);
  await ui.click('.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]');
  await waitFor(cdp, "saved toast dismisses", `!document.querySelector('.vr-toast-row')`);
  receipts.toastDismiss = { status: "pass", live: "polite", dismissed: true };

  let tabPaths = await evaluateJson(
    cdp,
    "shell tab identities",
    `[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath)`,
  );
  if (tabPaths.length < 2) {
    await ui.shortcut("n");
    await waitFor(
      cdp,
      "second tab for shell keyboard outcomes",
      `document.querySelectorAll('[data-vr-tab-path]').length >= 2`,
    );
    tabPaths = await evaluateJson(
      cdp,
      "shell keyboard tab identities",
      `[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath)`,
    );
  }
  if (tabPaths.length > 1) {
    const target = tabPaths.find((path) => path !== receipts.baseline.tabPath);
    await ui.click(`[data-vr-tab-path=${JSON.stringify(target)}]`);
    await waitFor(
      cdp,
      "pointer tab activation",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(target)}&&document.querySelector('${ACTIVE}')?.getAttribute('data-vr-document-path')===${JSON.stringify(target)}`,
    );
    receipts.tabActivation = { status: "pass", target };
    const targetIndex = tabPaths.indexOf(target);
    const nextPath = tabPaths[(targetIndex + 1) % tabPaths.length];
    await key(cdp, "ArrowRight", "ArrowRight", 39);
    await waitFor(
      cdp,
      "ArrowRight activates next tab",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(nextPath)}&&document.querySelectorAll('[data-vr-tab-path][tabindex="0"]').length===1&&document.querySelector('[data-vr-tab-path][tabindex="0"]')?.dataset.vrTabPath===${JSON.stringify(nextPath)}`,
    );
    await key(cdp, "Home", "Home", 36);
    await waitFor(
      cdp,
      "Home activates first tab",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(tabPaths[0])}&&document.querySelector('[data-vr-tab-path][tabindex="0"]')?.dataset.vrTabPath===${JSON.stringify(tabPaths[0])}`,
    );
    await key(cdp, "End", "End", 35);
    await waitFor(
      cdp,
      "End activates last tab",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(tabPaths.at(-1))}&&document.querySelector('[data-vr-tab-path][tabindex="0"]')?.dataset.vrTabPath===${JSON.stringify(tabPaths.at(-1))}`,
    );
    receipts.tabKeyboard = {
      status: "pass",
      arrowRight: nextPath,
      home: tabPaths[0],
      end: tabPaths.at(-1),
      rovingTabindex: true,
    };
  }

  // Exercise real tab close and sidebar shell controls through pointer input, leaving no
  // additional buffer behind for following journeys.
  await ui.shortcut("n");
  await waitFor(
    cdp,
    "new shell text tab",
    `document.querySelectorAll('[data-vr-tab-path]').length > ${tabPaths.length}`,
  );
  const scratchPath = await evaluateJson(
    cdp,
    "scratch tab identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath`,
  );
  const retainedTab = tabPaths.find((path) => path !== scratchPath) ?? tabPaths[0];
  await ui.click(`[data-vr-tab-path=${JSON.stringify(retainedTab)}]`);
  await waitFor(
    cdp,
    "middle-click retains another active tab",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(retainedTab)}`,
  );
  const scratchPoint = await evaluateJson(
    cdp,
    "scratch middle-click point",
    `(() => {const el=[...document.querySelectorAll('[data-vr-tab-path]')].find((node) => node.dataset.vrTabPath === ${JSON.stringify(scratchPath)});if (!el) return null;el.scrollIntoView({block:'nearest',inline:'center'});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {x,y,visible:r.width>0&&r.height>0&&x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight,hit:hit?.outerHTML?.slice(0,180)??null,targetHit:!!hit&&(hit===el||el.contains(hit))};})()`,
  );
  if (!scratchPoint?.visible || !scratchPoint.targetHit)
    throw new Error(`Scratch tab is not pointer reachable: ${JSON.stringify(scratchPoint)}`);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: scratchPoint.x,
    y: scratchPoint.y,
    button: "middle",
    buttons: 4,
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: scratchPoint.x,
    y: scratchPoint.y,
    button: "middle",
    buttons: 0,
    clickCount: 1,
  });
  await waitFor(
    cdp,
    "middle-click removes scratch tab",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath===${JSON.stringify(scratchPath)})&&document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(retainedTab)}`,
  );
  receipts.middleClickClose = { status: "pass", closed: scratchPath, retainedActive: retainedTab };

  await ui.shortcut("n");
  await waitFor(
    cdp,
    "new shell text tab for close button",
    `document.querySelectorAll('[data-vr-tab-path]').length > ${tabPaths.length}`,
  );
  const closeButtonPath = await evaluateJson(
    cdp,
    "close button tab identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath`,
  );
  await ui.click(`[data-vr-tab-path=${JSON.stringify(closeButtonPath)}] .vr-tab-x`);
  try {
    await waitFor(
      cdp,
      "close button resolves native chooser or removes clean tab",
      `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath===${JSON.stringify(closeButtonPath)}) || !!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
      8_000,
    );
  } catch (error) {
    const state = await evaluateJson(
      cdp,
      "close button diagnostics",
      `(() => ({target:${JSON.stringify(closeButtonPath)},tabs:[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => ({path:el.dataset.vrTabPath,selected:el.getAttribute('aria-selected'),dirty:!!el.querySelector('[data-vr-tab-dirty-indicator]')})),dialogs:[...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map((el) => ({label:el.getAttribute('aria-label'),text:el.textContent?.trim().slice(0,180)})),body:document.body?.innerText?.slice(-500)}))()`,
    );
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  }
  if (
    await evaluateJson(
      cdp,
      "close button chooser state",
      `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
    )
  )
    await ui.button("Don't save", '[role="alertdialog"][aria-label="Save changes?"]');
  await waitFor(
    cdp,
    "close button removes shell tab",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath===${JSON.stringify(closeButtonPath)})`,
  );

  const expanded = await evaluateJson(
    cdp,
    "sidebar expanded state",
    `!!document.querySelector('[data-vr-sidebar="expanded"]')`,
  );
  if (!expanded) {
    await ui.click('button[aria-label^="Show sidebar"]');
    await waitFor(
      cdp,
      "sidebar expand",
      `!!document.querySelector('[data-vr-sidebar="expanded"]')`,
    );
  }
  await ui.click('button[aria-label="Collapse sidebar"]');
  await waitFor(cdp, "sidebar collapse", `!!document.querySelector('[data-vr-sidebar="rail"]')`);
  const railActions = await evaluateJson(
    cdp,
    "collapsed sidebar actions",
    `(() => {const rail=document.querySelector('[data-vr-sidebar="rail"]');return !rail.querySelector('[data-vr-sidebar-explorer]')&&['Show sidebar','New document','Recent files','Settings'].every((label) => !![...rail.querySelectorAll('button')].find((el) => (el.getAttribute('aria-label')||el.title)===label || (el.getAttribute('aria-label')||'').startsWith(label+' (')));})()`,
  );
  if (!railActions) throw new Error("Collapsed sidebar lost required actions");
  await ui.click('button[aria-label="New document"]');
  await waitFor(cdp, "collapsed sidebar New menu", `!!document.querySelector('[role="menuitem"]')`);
  const railNewMenu = await evaluateJson(
    cdp,
    "collapsed sidebar New menu actions",
    `[...document.querySelectorAll('[role="menuitem"]')].map(el=>el.textContent.trim())`,
  );
  if (!railNewMenu.includes("Open URL…") || !railNewMenu.includes("From clipboard"))
    throw new Error(
      `Collapsed New menu missing URL/clipboard actions: ${JSON.stringify(railNewMenu)}`,
    );
  await key(cdp, "Escape", "Escape", 27);
  const stripOwnsActions = await evaluateJson(
    cdp,
    "tab strip owns no sidebar actions",
    `(() => {const strip=document.querySelector('[role="tablist"][aria-label="Open documents"]')?.parentElement;return !!strip&&!strip.querySelector('button[aria-label^="Show sidebar"]')&&!strip.querySelector('button[title="New document"]');})()`,
  );
  if (!stripOwnsActions) throw new Error("Sidebar actions leaked into tab strip");
  await ui.click('button[aria-label^="Show sidebar"]');
  await waitFor(cdp, "sidebar expand", `!!document.querySelector('[data-vr-sidebar="expanded"]')`);
  await toggleSidebarShortcut();
  await waitFor(
    cdp,
    "native sidebar shortcut collapse",
    `!!document.querySelector('[data-vr-sidebar="rail"]')`,
  );
  await toggleSidebarShortcut();
  await waitFor(
    cdp,
    "native sidebar shortcut expand",
    `!!document.querySelector('[data-vr-sidebar="expanded"]')`,
  );
  await toggleSidebarShortcut();
  await waitFor(
    cdp,
    "persisted sidebar collapse state",
    `!!document.querySelector('[data-vr-sidebar="rail"]')`,
  );
  await waitFor(
    cdp,
    "collapsed sidebar preference persisted",
    `localStorage.getItem('vr.sidebar.pinned') === '0'`,
  );
  await navigate("txt");
  await waitFor(
    cdp,
    "sidebar collapse survives reload",
    `!!document.querySelector('[data-vr-sidebar="rail"]')`,
  );
  await toggleSidebarShortcut();
  await waitFor(
    cdp,
    "persisted sidebar expand state",
    `!!document.querySelector('[data-vr-sidebar="expanded"]')`,
  );
  await waitFor(
    cdp,
    "expanded sidebar preference persisted",
    `localStorage.getItem('vr.sidebar.pinned') === '1'`,
  );
  await waitFor(
    cdp,
    "expanded sidebar controls mounted before reload",
    `(() => {const el=document.querySelector('button[aria-label="Collapse sidebar"]');const r=el?.getBoundingClientRect();return !!el&&!!r&&r.width>0&&r.height>0;})()`,
  );
  await navigate("txt");
  await waitFor(
    cdp,
    "sidebar expand survives reload",
    `!!document.querySelector('[data-vr-sidebar="expanded"]')`,
  );
  const sidebarLayout = await evaluateJson(
    cdp,
    "expanded sidebar sections and shell geometry",
    `(() => {const aside=document.querySelector('[data-vr-sidebar="expanded"]');const title=aside?.querySelector('[data-vr-sidebar-titlebar]');const explorer=aside?.querySelector('[data-vr-sidebar-explorer]');const footer=aside?.querySelector('[data-vr-sidebar-footer-brand]')?.parentElement;const footerStyle=footer?getComputedStyle(footer):null;const sections=[...aside?.querySelectorAll('.vr-x-sec-h .vr-x-sec-label')??[]].map(el=>el.textContent?.trim());const titleRect=title?.getBoundingClientRect();const explorerRect=explorer?.getBoundingClientRect();const footerRect=footer?.getBoundingClientRect();return {hasExplorer:!!explorer,sections,titleHeight:titleRect?.height??0,titleTop:titleRect?.top??0,explorerTop:explorerRect?.top??0,footerTop:footerRect?.top??0,footerBrand:!!footer,footerText:footer?.textContent?.trim()??'',footerBorderTopWidth:footerStyle?.borderTopWidth??'',footerBorderTopStyle:footerStyle?.borderTopStyle??''};})()`,
  );
  if (
    !sidebarLayout.hasExplorer ||
    !sidebarLayout.sections.includes("Recent") ||
    !sidebarLayout.sections.includes("Locations") ||
    sidebarLayout.titleHeight !== 52 ||
    sidebarLayout.titleTop !== 0 ||
    !sidebarLayout.footerBrand ||
    !sidebarLayout.footerText.includes("ViewRight") ||
    sidebarLayout.footerBorderTopStyle === "none" ||
    sidebarLayout.footerBorderTopWidth === "0px" ||
    sidebarLayout.footerTop <= sidebarLayout.explorerTop
  )
    throw new Error(`Expanded sidebar layout failed: ${JSON.stringify(sidebarLayout)}`);
  await ui.click('button[aria-label="Search documents"]');
  await waitFor(
    cdp,
    "sidebar search opens",
    `!!document.querySelector('[aria-label="Document name"]')`,
  );
  const recentSearchTerm = await evaluateJson(
    cdp,
    "recent search fixture term",
    `document.querySelector('[data-vr-recent-path] .vr-x-name')?.textContent?.trim()?.slice(0,4) || ''`,
  );
  if (recentSearchTerm) {
    await ui.replace('[aria-label="Document name"]', recentSearchTerm);
    await waitFor(
      cdp,
      "sidebar search finds recent",
      `document.querySelectorAll('[data-vr-document-search-path]').length > 0`,
    );
    await ui.click("[data-vr-document-search-path]");
    await waitFor(
      cdp,
      "sidebar search activates matching document",
      `!!document.querySelector('[data-vr-document-search-path][aria-current="true"]') || !!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
    );
  }
  await ui.click('button[aria-label="Close document search"]');
  await waitFor(
    cdp,
    "sidebar search closes",
    `!document.querySelector('[aria-label="Document name"]')`,
  );
  await ui.click('button[aria-label="Settings"]');
  await waitFor(
    cdp,
    "settings dialog opens",
    `!!document.querySelector('[role="dialog"][aria-label="Settings"]')`,
  );
  await ui.button("About", '[role="dialog"]');
  let thirdPartyFocused = false;
  for (let i = 0; i < 32; i += 1) {
    await key(cdp, "Tab", "Tab", 9);
    thirdPartyFocused = await evaluateJson(
      cdp,
      "settings legal-link focus",
      `document.activeElement?.closest('[data-setting-id]')?.textContent?.includes('Third-party Notices')===true`,
    );
    if (thirdPartyFocused) break;
  }
  if (!thirdPartyFocused) throw new Error("Settings legal link did not receive focus");
  await key(cdp, "Tab", "Tab", 9);
  const focusWrapsForward = await evaluateJson(
    cdp,
    "settings focus wraps forward",
    `document.activeElement?.textContent?.trim()==='About'`,
  );
  await key(cdp, "Tab", "Tab", 9, 8);
  const focusWrapsBackward = await evaluateJson(
    cdp,
    "settings focus wraps backward",
    `document.activeElement?.closest('[data-setting-id]')?.textContent?.includes('Third-party Notices')===true`,
  );
  if (!focusWrapsForward || !focusWrapsBackward) throw new Error("Settings focus escaped dialog");
  await ui.click('button[aria-label="Close settings"]');
  receipts.settingsFocus = { status: "pass", wrapsForward: true, wrapsBackward: true };
  await ui.button("New", "aside");
  const expandedNewMenu = await evaluateJson(
    cdp,
    "expanded sidebar New menu actions",
    `[...document.querySelectorAll('[role="menuitem"]')].map(el=>el.textContent.trim())`,
  );
  if (!expandedNewMenu.includes("Open URL…") || !expandedNewMenu.includes("From clipboard"))
    throw new Error(
      `Expanded New menu missing URL/clipboard actions: ${JSON.stringify(expandedNewMenu)}`,
    );
  await ui.button("Open URL…");
  const urlDialog = '[role="dialog"]';
  const urlInput = 'input[placeholder^="e.g. localhost:5173"]';
  const localMarkdownPath = "D:\\ViewRight QA\\source-notes.md";
  await ui.replace(urlInput, "not a url");
  await ui.button("Open", urlDialog);
  await waitFor(
    cdp,
    "invalid Open URL is rejected visibly",
    `document.querySelector('${urlDialog}')?.textContent.includes('Enter a URL, localhost preview, bare domain, or local file path.')`,
  );
  await ui.replace(urlInput, localMarkdownPath);
  await ui.button("Open", urlDialog);
  await waitFor(
    cdp,
    "Open URL local path renders active Markdown document",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(localMarkdownPath)}&&!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
  );
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await waitFor(
    cdp,
    "Open URL local path reaches active source pane",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(localMarkdownPath)}&&!!document.querySelector('${ACTIVE} .cm-content')`,
  );
  receipts.openUrl = {
    status: "pass",
    rejectedInvalidInput: true,
    openedLocalPath: true,
    renderedMarkdown: true,
    openedSource: true,
    expandedNewMenu: expandedNewMenu,
  };
  await navigate("txt");
  const mruPaths = await evaluateJson(
    cdp,
    "MRU fixture tabs",
    `[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath)`,
  );
  if (mruPaths.length > 1) {
    const [previous, active] = mruPaths;
    await ui.click(`[data-vr-tab-path=${JSON.stringify(previous)}]`);
    await ui.click(`[data-vr-tab-path=${JSON.stringify(active)}]`);
    await ui.click('[data-vr-tab-path][aria-selected="true"] .vr-tab-x');
    await waitFor(
      cdp,
      "closing active tab selects MRU document",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(previous)}&&document.querySelector('${ACTIVE}')?.getAttribute('data-vr-document-path')===${JSON.stringify(previous)}`,
    );
    receipts.mru = { status: "pass", closed: active, selected: previous };
  }
  receipts.shellControls = {
    status: "pass",
    scratchClosed: true,
    sidebarRoundTrip: true,
    railActions: true,
    sidebarLayout,
    sidebarSearchRoundTrip: true,
    sidebarSearchMatch: !!recentSearchTerm,
    toggleEventRoundTrip: true,
    collapsedNewMenu: railNewMenu,
  };

  if (runExisting) {
    // checkTabOverview owns a five-tab fixture (one Markdown + four clean text
    // buffers). Reset clean tabs so its exact type-filter receipt is deterministic.
    for (;;) {
      const currentCount = await evaluateJson(
        cdp,
        "overview fixture current tab count",
        `document.querySelectorAll('[data-vr-tab-path]').length`,
      );
      if (!currentCount) break;
      if (
        !(await evaluateJson(
          cdp,
          "overview fixture active close control",
          `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] .vr-tab-x')`,
        ))
      )
        break;
      await ui.click('[data-vr-tab-path][aria-selected="true"] .vr-tab-x');
      await waitFor(
        cdp,
        "overview fixture tab close",
        `document.querySelectorAll('[data-vr-tab-path]').length < ${currentCount}`,
      );
    }
    await navigate("md");
    await waitFor(cdp, "overview Markdown fixture", `!!document.querySelector('${ACTIVE}')`);
    const overviewTabCount = await evaluateJson(
      cdp,
      "overview fixture tab count",
      `document.querySelectorAll('[data-vr-tab-path]').length`,
    );
    for (let i = overviewTabCount; i < 5; i += 1) {
      await ui.shortcut("n");
      await waitFor(
        cdp,
        `overview fixture tab ${i + 1}`,
        `document.querySelectorAll('[data-vr-tab-path]').length === ${i + 1}`,
      );
    }
    receipts.overview = await checkTabOverview(cdp);
    // Compare in unscrolled strip coordinates: opening the 5th tab scrolls the strip to reveal it.
    const overviewPrecedesTabs = await evaluateJson(
      cdp,
      "tab overview order",
      `(() => {const overview=document.querySelector('button[aria-label="Show all tabs"]');const tabs=document.querySelector('[role="tablist"][aria-label="Open documents"]');if(!overview||!tabs)return false;const first=tabs.querySelector('[data-vr-tab-path]');if(!first)return false;const a=overview.getBoundingClientRect(),b=first.getBoundingClientRect();const strip=tabs.closest('.vr-tabs')??tabs;return {ok:!!(overview.compareDocumentPosition(tabs)&Node.DOCUMENT_POSITION_FOLLOWING)&&(a.right<=b.left+strip.scrollLeft+4||a.bottom<=b.top+strip.scrollTop+4),domOrder:!!(overview.compareDocumentPosition(tabs)&Node.DOCUMENT_POSITION_FOLLOWING),overview:{left:a.left,right:a.right,top:a.top,bottom:a.bottom},firstTab:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},scrollLeft:strip.scrollLeft,stripWidth:strip.clientWidth,viewport:innerWidth};})()`,
    );
    if (!overviewPrecedesTabs?.ok)
      throw new Error(`Tab overview is not before tab list: ${JSON.stringify(overviewPrecedesTabs)}`);
    receipts.reorder = await checkTabReorder(cdp);
    receipts.quality = await runQualityJourneys(cdp, navigate);
  }
  await navigate("html");
  await waitFor(
    cdp,
    "HTML source route for source search",
    `!!document.querySelector('iframe[title*="HTML preview"]')`,
  );
  await ui.click('button[aria-label="Toggle source"]');
  await waitFor(
    cdp,
    "HTML source editor for source search",
    `!!document.querySelector('${ACTIVE} .cm-content')`,
  );
  await ui.shortcut("f");
  await ui.replace('input[aria-label="Find text"]', "preview");
  await waitFor(
    cdp,
    "source search decorations",
    `document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length > 0`,
  );
  await waitFor(
    cdp,
    "FindBar count and live region",
    `!!document.querySelector('[data-vr-find-placement][role="search"] input[aria-label="Find text"]')&&!!document.querySelector('[data-vr-find-placement] [role="status"][aria-live="polite"]')`,
  );
  const hasReplace = await evaluateJson(
    cdp,
    "FindBar replace control",
    `!!document.querySelector('[data-vr-find-placement] button[title="Show replace field"]')`,
  );
  if (!hasReplace) throw new Error("Source FindBar did not expose replace control");
  const sourceSearchFocusedBeforeReplace = await evaluateJson(
    cdp,
    "source find retains FindBar focus",
    `document.activeElement?.getAttribute('aria-label') === 'Find text'`,
  );
  if (!sourceSearchFocusedBeforeReplace) throw new Error("Source search stole FindBar focus");
  await ui.click('[data-vr-find-placement] button[title="Show replace field"]');
  await waitFor(
    cdp,
    "FindBar replace field",
    `!!document.querySelector('[data-vr-find-replace-row] input[aria-label="Replace with"]')`,
  );
  await ui.click('[data-vr-find-placement] button[title="Hide replace field"]');
  await waitFor(
    cdp,
    "FindBar replace field closes",
    `!document.querySelector('[data-vr-find-replace-row] input[aria-label="Replace with"]')`,
  );
  await ui.click('[data-vr-find-placement] button[title="Show replace field"]');
  await waitFor(
    cdp,
    "FindBar replace field reopens",
    `!!document.querySelector('[data-vr-find-replace-row] input[aria-label="Replace with"]')`,
  );
  receipts.sourceSearch = {
    status: "pass",
    marks: await evaluateJson(
      cdp,
      "source marks",
      `document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length`,
    ),
    findBarRetainsFocus: sourceSearchFocusedBeforeReplace,
    findBarLiveRegion: true,
    hasReplace,
    replaceToggleRoundTrip: true,
  };
  await navigate("txt");
  await waitFor(cdp, "TXT editor remount", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await waitForAnimationFrames(cdp, "TXT editor paint", 6);
  await ui.click(`${ACTIVE} .cm-content`);
  await waitForAnimationFrames(cdp, "TXT editor focus paint", 3);
  await waitFor(
    cdp,
    "surface switch closes FindBar",
    `!document.querySelector('input[aria-label="Find text"]')`,
  );
  await ui.shortcut("f");
  await waitFor(
    cdp,
    "TXT floating FindBar",
    `document.querySelector('[data-vr-find-placement="floating"] input[aria-label="Find text"]')&&!document.querySelector('[data-vr-find-placement="toolbar"] input[aria-label="Find text"]')`,
  );
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(
    cdp,
    "TXT FindBar closes",
    `!document.querySelector('input[aria-label="Find text"]')`,
  );
  receipts.findSurface = { status: "pass", htmlToTxtClosed: true, txtPlacement: "floating" };
  const editorPoint = await evaluateJson(
    cdp,
    "editable context-menu point",
    `(() => {const el=document.querySelector('${ACTIVE} .cm-content');if(!el)return null;el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {x,y,valid:!!hit&&(hit===el||el.contains(hit)),hit:hit?.outerHTML?.slice(0,200)??null};})()`,
  );
  if (!editorPoint?.valid)
    throw new Error(`Editable context-menu point is not reachable: ${JSON.stringify(editorPoint)}`);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: editorPoint.x,
    y: editorPoint.y,
    button: "right",
    buttons: 2,
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: editorPoint.x,
    y: editorPoint.y,
    button: "right",
    buttons: 0,
    clickCount: 1,
  });
  await waitFor(cdp, "editable document context menu", `!!document.querySelector('[role="menu"]')`);
  const editMenu = await evaluateJson(
    cdp,
    "editable context menu items",
    `document.querySelector('[role="menu"]')?.textContent ?? ''`,
  );
  if (!editMenu.includes("Cut") || !editMenu.includes("Paste"))
    throw new Error(`Editable context menu incomplete: ${editMenu}`);
  await key(cdp, "Escape", "Escape", 27);
  const chromePoint = await evaluateJson(
    cdp,
    "chrome context-menu point",
    `(() => {const el=document.querySelector('[data-vr-sidebar="expanded"] [data-vr-sidebar-titlebar]');if(!el)return null;el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {x,y,valid:!!hit&&(hit===el||el.contains(hit)),hit:hit?.outerHTML?.slice(0,200)??null};})()`,
  );
  if (!chromePoint?.valid)
    throw new Error(`Chrome context-menu point is not reachable: ${JSON.stringify(chromePoint)}`);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: chromePoint.x,
    y: chromePoint.y,
    button: "right",
    buttons: 2,
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: chromePoint.x,
    y: chromePoint.y,
    button: "right",
    buttons: 0,
    clickCount: 1,
  });
  await waitFor(
    cdp,
    "chrome context menu remains closed",
    `!document.querySelector('[role="menu"]')`,
  );
  await navigate("html");
  await waitFor(
    cdp,
    "HTML preview for context-menu suppression",
    `!!document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]')`,
  );
  const iframePoint = await evaluateJson(
    cdp,
    "HTML preview context-menu point",
    `(() => {const el=document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]');if(!el)return null;el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {x,y,valid:!!hit&&(hit===el||el.contains(hit)),hit:hit?.outerHTML?.slice(0,200)??null};})()`,
  );
  if (!iframePoint?.valid)
    throw new Error(
      `HTML preview context-menu point is not reachable: ${JSON.stringify(iframePoint)}`,
    );
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: iframePoint.x,
    y: iframePoint.y,
    button: "right",
    buttons: 2,
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: iframePoint.x,
    y: iframePoint.y,
    button: "right",
    buttons: 0,
    clickCount: 1,
  });
  await waitFor(
    cdp,
    "HTML preview context menu remains native",
    `!document.querySelector('[role="menu"]')`,
  );
  receipts.contextMenu = {
    status: "pass",
    editableItems: ["Cut", "Paste"],
    chromeSuppressed: true,
    htmlPreviewSuppressed: true,
  };
  receipts.blockDraftLifecycle = await runNativeBlockDraftLifecycle(cdp, navigate);
  if (runExisting)
    receipts.lifecycle = await runAppLifecycle(cdp, navigate, { restoreMarkdown: true });

  // Leave a deterministic, observable shell state for callers and prove selected tab,
  // active pane and editor content still agree after all journeys have run.
  await navigate("txt");
  await waitFor(
    cdp,
    "shell final active text pane",
    `!!document.querySelector('${ACTIVE} .cm-editor') && !!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  receipts.final = await evaluateJson(
    cdp,
    "shell final identity and content",
    `(() => {
      const tab = document.querySelector('[data-vr-tab-path][aria-selected="true"]');
      const pane = document.querySelector('${ACTIVE}');
      const editor = pane?.querySelector('.cm-content');
      return {
        tabPath: tab?.dataset.vrTabPath ?? null,
        panePath: pane?.getAttribute('data-vr-document-path') ?? null,
        content: editor?.textContent ?? null,
        dirty: !!tab?.querySelector('[data-vr-tab-dirty-indicator]'),
      };
    })()`,
  );
  if (!receipts.final.tabPath || receipts.final.panePath !== receipts.final.tabPath)
    throw new Error(`Final active tab/pane identity mismatch: ${JSON.stringify(receipts.final)}`);

  const workflows = runExisting
    ? [
        "active-pane-content-identity",
        "command-palette-search-and-format-capabilities",
        "toast-save-and-dismiss",
        "tab-overview-search-filter-activation-bulk-close",
        "tab-reorder-pointer-order-and-cleanup",
        "mru-close-selects-previous-document",
        "sidebar-open-url-validation-and-local-path",
        "settings-dialog-focus-wrap",
        "editable-context-menu-and-chrome-suppression",
        "markdown-protected-block-draft-view-and-close-choices",
        "text-disk-edit-cancel-save-close-reopen",
        "settings-persistence-and-rendered-geometry",
        "html-preview-source-find-transition",
        "untitled-and-brokered-app-lifecycle",
        "final-active-pane-content-identity",
      ]
    : [
        "active-pane-content-identity",
        "command-palette-search-and-format-capabilities",
        "toast-save-and-dismiss",
        "mru-close-selects-previous-document",
        "sidebar-open-url-validation-and-local-path",
        "settings-dialog-focus-wrap",
        "editable-context-menu-and-chrome-suppression",
        "markdown-protected-block-draft-view-and-close-choices",
        "html-preview-source-find-transition",
        "final-active-pane-content-identity",
      ];
  const result = {
    status: "pass",
    workflows,
    receipts,
  };
  console.log(
    JSON.stringify({ event: "journey_completed", journey: "shell-consolidation", ...result }),
  );
  return result;
}

// Focused lane for primary runs: exercises only newly added shell assertions. Existing
// lifecycle/quality/reorder receipts are intentionally skipped here.
export async function runShellExtensions(cdp, navigate) {
  return runShellConsolidation(cdp, navigate, { runExisting: false });
}
