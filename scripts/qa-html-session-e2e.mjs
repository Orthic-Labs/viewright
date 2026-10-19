import { evaluate, evaluateJson, mouseClick, waitFor } from "./qa-browser-functional-helpers.mjs";
import { makeFrameCdp } from "./qa-block-edit-counts-e2e.mjs";
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// HTML site sessions (useHtmlSession): sub-page dirty tracking, discard, save chooser, pending-save
// tab protection and on-disk conflict "keep". A fake native host serves a two-page site; the user
// follows a real link inside the preview to the sub-page, edits its source, and the journeys
// observe dirty markers, dialogs, router liveness and the bytes that reach the virtual disk.

const ENTRY = "D:\\site\\index.html";
const SUB = "D:\\site\\page2.html";
const ACTIVE = '[data-vr-pane-state="active"]';
const TAB_SELECTED = '[data-vr-tab-path][aria-selected="true"]';
const TAB_DIRTY = `!!document.querySelector('${TAB_SELECTED} [data-vr-tab-dirty-indicator]')`;
const PREVIEW = 'iframe[title="Interactive HTML preview"]';
const q = JSON.stringify;

// The link covers the whole preview so a real pointer click lands on it wherever the frame lays out.
const LINK =
  '<a id="go" href="page2.html" style="position:fixed;left:0;top:0;width:100%;height:100%;display:block">Page two</a>';
const entryHtml = (heading) =>
  `<!doctype html><html><body><h1>${heading}</h1>${LINK}</body></html>`;
const ENTRY_SOURCE = entryHtml("home");
const SUB_SOURCE = "<!doctype html><html><body><h1>page2</h1></body></html>";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sourceText = `(()=>{const el=[...document.querySelectorAll('${ACTIVE} .cm-content')].find(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});return el?[...el.querySelectorAll('.cm-line')].map(e=>e.textContent).join(String.fromCharCode(10)):null;})()`;
const addressText = `([...document.querySelectorAll('button')].map(b=>b.textContent.trim()).find(t=>t.startsWith('D:\\\\site\\\\'))||null)`;

async function boot(cdp, navigate, files = {}, hostConfig = {}) {
  const ui = workflowActions(cdp);
  await evaluateJson(
    cdp,
    "reset browser state",
    `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} return true; })()`,
  );
  const handle = await installNativeHost(cdp, {
    files: { [ENTRY]: ENTRY_SOURCE, [SUB]: SUB_SOURCE, ...files },
    initialPaths: [ENTRY],
    ...hostConfig,
  });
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
  await waitFor(cdp, "entry preview", `!!document.querySelector('${ACTIVE} ${PREVIEW}')`);
  await waitFor(cdp, "entry address", `${addressText}===${q(ENTRY)}`);
  return { ui, handle };
}

const host = (cdp, label, expression) =>
  evaluateJson(cdp, label, `(() => { const n = window.__nativeHost; return ${expression}; })()`);

async function followLink(cdp, label) {
  await waitFor(
    cdp,
    `${label} preview rendered`,
    `!!document.querySelector('${ACTIVE} ${PREVIEW}')`,
  );
  // Let the sandboxed frame finish loading its bridge before a pointer lands on the link.
  await evaluate(cdp, "frame settle", `new Promise((r) => setTimeout(r, 600))`);
  const rect = await evaluateJson(
    cdp,
    `${label} preview rect`,
    `(() => { const r = document.querySelector('${ACTIVE} ${PREVIEW}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
  );
  await mouseClick(cdp, rect.x, rect.y);
  await waitFor(cdp, `${label} sub-page address`, `String(${addressText}).startsWith(${q(SUB)})`);
}

async function openSource(cdp, ui) {
  if (!(await evaluateJson(cdp, "drawer open", `(${sourceText})!==null`)))
    await ui.click('button[aria-label="Toggle source"]');
  await waitFor(cdp, "source editor", `(${sourceText})!==null`);
}

const editSource = async (cdp, ui, text) => {
  await ui.replace(`${ACTIVE} .cm-content`, text);
  await waitFor(cdp, "typed source", `(${sourceText})===${q(text)}`);
};

// Ctrl+S is routed by the app shell, so leave the editor first, exactly as a user clicking the tab.
async function saveShortcut(ui) {
  await ui.click(TAB_SELECTED);
  await ui.shortcut("s");
}

export async function runHtmlSessionDirtyModelE2E(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  const receipts = {};
  try {
    await openSource(cdp, ui);
    assert((await evaluateJson(cdp, "entry clean", TAB_DIRTY)) === false, "fresh entry tab dirty");
    await followLink(cdp, "first visit");
    await waitFor(cdp, "sub source loaded", `(${sourceText})===${q(SUB_SOURCE)}`);

    // Freshly seeded session: no dirty pages anywhere.
    const clean = await evaluateJson(
      cdp,
      "fresh session state",
      `({ tab: ${TAB_DIRTY}, address: ${addressText}, discard: [...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='discard')?.disabled })`,
    );
    assert(!clean.tab, "fresh sub-page session marks the tab dirty");
    assert(clean.address === SUB, `fresh sub-page address marked dirty: ${clean.address}`);
    assert(clean.discard === true, "discard is enabled for a clean sub-page");
    receipts.freshClean = true;

    // Sub-page edit -> dirty; discard reverts the buffer to disk and clears the marker.
    const SUB_EDIT = "<h1>changed</h1>";
    await editSource(cdp, ui, SUB_EDIT);
    await waitFor(
      cdp,
      "sub-page dirty markers",
      `${TAB_DIRTY} && ${addressText}===${q(`${SUB} *`)}`,
    );
    assert(
      (await host(cdp, "writes before discard", "n.writes.length")) === 0,
      "editing a sub-page wrote to disk",
    );
    await ui.button("discard");
    await waitFor(
      cdp,
      "sub-page clean after discard",
      `!(${TAB_DIRTY}) && ${addressText}===${q(SUB)} && (${sourceText})===${q(SUB_SOURCE)}`,
    );
    assert((await host(cdp, "writes", "n.writes.length")) === 0, "discard wrote to disk");
    receipts.subDiscard = true;

    // Entry page: dirtied through the shared edits buffer, clean again after discard.
    await ui.click('button[aria-label="Back"]');
    await waitFor(cdp, "back on entry", `${addressText}===${q(ENTRY)}`);
    await waitFor(cdp, "entry source", `(${sourceText})===${q(ENTRY_SOURCE)}`);
    await editSource(cdp, ui, entryHtml("edited home"));
    // The tab marker and the address marker both follow the entry edit at once.
    await waitFor(cdp, "entry tab dirty", TAB_DIRTY);
    await waitFor(cdp, "entry address dirty at once", `${addressText}===${q(`${ENTRY} *`)}`);
    await ui.click('button[aria-label="Forward"]');
    await waitFor(cdp, "forward to sub-page", `${addressText}===${q(SUB)}`);
    await ui.click('button[aria-label="Back"]');
    await waitFor(
      cdp,
      "entry dirty markers",
      `${TAB_DIRTY} && ${addressText}===${q(`${ENTRY} *`)}`,
    );
    await ui.button("discard");
    await waitFor(
      cdp,
      "entry clean after discard",
      `!(${TAB_DIRTY}) && ${addressText}===${q(ENTRY)}`,
    );
    // The drawer shows the disk bytes again, and saving now writes nothing: the tab stays clean.
    await waitFor(
      cdp,
      "entry source reverted after discard",
      `(${sourceText})===${q(ENTRY_SOURCE)}`,
    );
    await saveShortcut(ui);
    await evaluate(cdp, "save settle", `new Promise((r) => setTimeout(r, 800))`);
    assert(
      (await host(cdp, "writes", "n.writes.length")) === 0,
      "saving after an entry discard wrote to disk",
    );
    assert(
      (await evaluateJson(cdp, "still clean", TAB_DIRTY)) === false,
      "tab dirty after discard",
    );
    receipts.entryDiscard = true;

    // Both dirty: Ctrl+S lists both pages in the chooser, Save all writes both.
    const ENTRY_EDIT = entryHtml("edited home");
    await editSource(cdp, ui, ENTRY_EDIT);
    await waitFor(cdp, "entry dirty again", TAB_DIRTY);
    await followLink(cdp, "second visit");
    await waitFor(cdp, "sub source on revisit", `(${sourceText})===${q(SUB_SOURCE)}`);
    await editSource(cdp, ui, "<h1>also edited</h1>");
    await waitFor(cdp, "sub dirty beside entry", `${addressText}===${q(`${SUB} *`)}`);
    await saveShortcut(ui);
    await waitFor(
      cdp,
      "unsaved pages chooser",
      `!!document.querySelector('[aria-label="Unsaved pages"]')`,
    );
    const listed = await evaluateJson(
      cdp,
      "chooser pages",
      `[...document.querySelectorAll('[aria-label="Unsaved pages"] li')].map(li=>li.textContent.replace(/\\s*\\*$/, '').trim()).sort()`,
    );
    assert(
      JSON.stringify(listed) === JSON.stringify(["index.html", "page2.html"]),
      `chooser did not list both dirty pages: ${JSON.stringify(listed)}`,
    );
    await ui.button("Save all", '[aria-label="Unsaved pages"]');
    await waitFor(
      cdp,
      "both pages saved",
      `!(${TAB_DIRTY}) && window.__nativeHost.files[${q(ENTRY)}]===${q(ENTRY_EDIT)} && window.__nativeHost.files[${q(SUB)}]===${q("<h1>also edited</h1>")}`,
    );
    // Back on the entry page, its address marker reflects the save too.
    await ui.click('button[aria-label="Back"]');
    await waitFor(cdp, "entry clean after Save all", `${addressText}===${q(ENTRY)}`);
    receipts.bothDirtySaved = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

export async function runHtmlSubpageSavePendingE2E(cdp, navigate) {
  const BACKGROUND = 11; // live tab limit (8) + 3
  const background = Array.from({ length: BACKGROUND }, (_, i) => `D:\\other\\background-${i}.txt`);
  const { ui, handle } = await boot(
    cdp,
    navigate,
    Object.fromEntries(background.map((p, i) => [p, `background ${i}`])),
  );
  const receipts = {};
  try {
    await openSource(cdp, ui);
    await followLink(cdp, "pending-save");
    await waitFor(cdp, "sub source loaded", `(${sourceText})===${q(SUB_SOURCE)}`);
    await editSource(cdp, ui, "<h1>saving</h1>");
    await waitFor(cdp, "sub-page dirty", `${addressText}===${q(`${SUB} *`)}`);

    // Hold the sub-page write open, then fill the warm-tab window with other documents.
    await evaluate(cdp, "gate write", `window.__nativeHost.gate("cmd:write_document")`);
    await saveShortcut(ui);
    await waitFor(cdp, "write stalled", `window.__nativeHost.waiting("cmd:write_document")===1`);
    // #362/#369: type B while the write of A is still in flight.
    await editSource(cdp, ui, "<h1>typed during save</h1>");
    await evaluate(
      cdp,
      "queue background opens",
      `window.__nativeHost.openQueue.push(...${q(background)})`,
    );
    for (const path of background) {
      await evaluate(cdp, "leave editor", `document.activeElement?.blur?.()`);
      await ui.shortcut("o");
      await waitFor(
        cdp,
        `active ${path}`,
        `document.querySelector('${TAB_SELECTED}')?.dataset.vrTabPath===${q(path)}`,
      );
    }
    await evaluate(cdp, "settle", `new Promise((r) => setTimeout(r, 2500))`);
    const entryState = `[...document.querySelectorAll('[data-vr-document-path]')].find((e) => e.dataset.vrDocumentPath === ${q(ENTRY)})?.dataset.vrRouterState ?? null`;
    const during = await evaluateJson(cdp, "router during save", entryState);
    assert(during === "live", `entry router left the live set during a sub-page save: ${during}`);
    receipts.liveWhilePending = during;

    // Once the write lands the protection ends and the entry pane may shell like any other tab.
    await evaluate(cdp, "release write", `window.__nativeHost.release("cmd:write_document")`);
    await waitFor(
      cdp,
      "sub-page written",
      `window.__nativeHost.files[${q(SUB)}]===${q("<h1>saving</h1>")}`,
    );
    await waitFor(cdp, "entry router shelled after save", `${entryState}==='shell'`, 30_000);
    receipts.shelledAfterSave = true;

    // The edit typed during the write must stay dirty (disk holds A, buffer holds B), not read clean.
    await evaluate(cdp, "reselect entry tab", `document.querySelector('[data-vr-tab-path=${q(ENTRY)}]')?.click()`);
    await waitFor(cdp, "typed edit still dirty", `${addressText}===${q(`${SUB} *`)}`);
    await waitFor(cdp, "typed edit kept in buffer", `(${sourceText})===${q("<h1>typed during save</h1>")}`);
    assert(
      (await evaluateJson(cdp, "disk holds A", `window.__nativeHost.files[${q(SUB)}]`)) === "<h1>saving</h1>",
      "disk changed without a save of the in-flight edit",
    );
    await saveShortcut(ui);
    await waitFor(
      cdp,
      "typed edit written",
      `window.__nativeHost.files[${q(SUB)}]===${q("<h1>typed during save</h1>")} && ${addressText}===${q(SUB)}`,
    );
    receipts.editDuringSaveSurvived = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

// #363: an external change reloads a clean sub-page in the background; an edit typed while that
// disk read is in flight must survive and raise the conflict chooser instead of being overwritten.
export async function runHtmlSubpageReloadRaceE2E(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  const receipts = {};
  try {
    await openSource(cdp, ui);
    await followLink(cdp, "reload-race");
    await waitFor(cdp, "sub source loaded", `(${sourceText})===${q(SUB_SOURCE)}`);
    await evaluate(cdp, "gate read", `window.__nativeHost.gate("read:" + ${q(SUB)})`);
    await evaluate(
      cdp,
      "external edit",
      `window.__nativeHost.writeDisk(${q(SUB)}, ${q("<h1>external edit</h1>")})`,
    );
    await waitFor(cdp, "reload read stalled", `window.__nativeHost.waiting("read:" + ${q(SUB)})===1`);
    const LOCAL = "<h1>typed during read</h1>";
    await editSource(cdp, ui, LOCAL);
    await waitFor(cdp, "sub-page dirty", `${addressText}===${q(`${SUB} *`)}`);
    await evaluate(cdp, "release read", `window.__nativeHost.release("read:" + ${q(SUB)})`);
    await waitFor(
      cdp,
      "conflict raised",
      `!!document.querySelector('[aria-label="File changed on disk"]')`,
    );
    assert(
      (await evaluateJson(cdp, "buffer kept", sourceText)) === LOCAL,
      "background reload overwrote the edit typed during the read",
    );
    receipts.editSurvivedReload = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

export async function runHtmlSubpageConflictKeepE2E(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  const receipts = {};
  try {
    await openSource(cdp, ui);
    await followLink(cdp, "conflict");
    await waitFor(cdp, "sub source loaded", `(${sourceText})===${q(SUB_SOURCE)}`);
    const LOCAL = "<h1>local edit</h1>";
    const EXTERNAL = "<h1>external edit</h1>";
    await editSource(cdp, ui, LOCAL);
    await waitFor(cdp, "sub-page dirty", `${addressText}===${q(`${SUB} *`)}`);
    const staleSha = await host(cdp, "sha before external", `n.sha(${q(SUB)})`);

    // Another program rewrites the page; saving must stop at the conflict prompt.
    await evaluate(
      cdp,
      "external edit",
      `window.__nativeHost.writeDisk(${q(SUB)}, ${q(EXTERNAL)})`,
    );
    const freshSha = await host(cdp, "sha after external", `n.sha(${q(SUB)})`);
    assert(freshSha !== staleSha, "fixture external edit did not change the source identity");
    await saveShortcut(ui);
    await waitFor(
      cdp,
      "conflict prompt",
      `!!document.querySelector('[role="alertdialog"][aria-label="File changed on disk"]')`,
    );
    assert(
      (await host(cdp, "writes", "n.writes.length")) === 0,
      "save overwrote the external edit",
    );

    // Keep my changes: the local text stays dirty, and the next save carries the refreshed identity.
    await ui.button("Keep my changes", '[aria-label="File changed on disk"]');
    await waitFor(
      cdp,
      "conflict dismissed",
      `!document.querySelector('[aria-label="File changed on disk"]')`,
    );
    const kept = await evaluateJson(
      cdp,
      "kept state",
      `({ source: ${sourceText}, address: ${addressText}, dirty: ${TAB_DIRTY} })`,
    );
    assert(kept.source === LOCAL, `keep discarded the local edit: ${kept.source}`);
    assert(kept.address === `${SUB} *` && kept.dirty, "keep cleared the dirty markers");
    await saveShortcut(ui);
    await waitFor(
      cdp,
      "kept edit saved",
      `window.__nativeHost.writes.length===1 && !(${TAB_DIRTY})`,
    );
    const write = await host(cdp, "write receipt", `n.writes[0]`);
    assert(write.path === SUB && write.content === LOCAL, "saved bytes differ from the local edit");
    assert(
      write.expected === freshSha && write.expected !== staleSha,
      `save did not use the refreshed source identity: ${write.expected}`,
    );
    receipts.keptAndSaved = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

// Sub-page stale marker: a draft on a navigated sub-page keeps its text when the file changes on
// disk, and the address capsule shows the stale marker until the draft is reloaded or saved.
export async function runHtmlSubpageStaleMarkerE2E(cdp, navigate) {
  const { ui, handle } = await boot(cdp, navigate);
  const receipts = {};
  const STALE = '[data-testid="html-subpage-stale"]';
  try {
    await openSource(cdp, ui);
    await followLink(cdp, "stale");
    await waitFor(cdp, "sub source loaded", `(${sourceText})===${q(SUB_SOURCE)}`);
    assert(
      !(await evaluateJson(cdp, "no marker before change", `!!document.querySelector('${STALE}')`)),
      "stale marker shown before any external change",
    );
    const LOCAL = "<h1>draft text</h1>";
    await editSource(cdp, ui, LOCAL);
    await waitFor(cdp, "sub-page dirty", `${addressText}===${q(`${SUB} *`)}`);

    // Another program rewrites the page while the draft is unsaved.
    await evaluate(
      cdp,
      "external edit",
      `window.__nativeHost.writeDisk(${q(SUB)}, ${q("<h1>external edit</h1>")})`,
    );
    await waitFor(cdp, "stale marker shown", `!!document.querySelector('${STALE}')`);
    const marker = await evaluateJson(
      cdp,
      "stale marker text",
      `(() => { const el = document.querySelector('${STALE}'); return { text: el.textContent.trim(), inAddress: !!el.closest('.vr-capsule') }; })()`,
    );
    assert(marker.inAddress, "stale marker is not in the address capsule");
    assert(/Changed on disk/.test(marker.text), `stale marker text: ${marker.text}`);
    receipts.markerShown = marker.text;

    // Keep my changes leaves the draft (and its stale marker) in place.
    await ui.button("Keep my changes", '[aria-label="File changed on disk"]');
    await waitFor(
      cdp,
      "conflict dismissed",
      `!document.querySelector('[aria-label="File changed on disk"]')`,
    );
    assert(
      await evaluateJson(cdp, "marker kept", `!!document.querySelector('${STALE}')`),
      "keep cleared the stale marker while the draft is still based on older bytes",
    );
    receipts.markerKept = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

// Site-root notice: an interactive page with no site marker shows the notice; a cancelled pick keeps
// the grant; a real pick clears the notice and releases the old grant; closing the tab releases the
// chosen grant (replaces useSiteRootGrant.test.ts). The grant itself is minted by the fake host.
export async function runHtmlSiteRootNoticeE2E(cdp, navigate) {
  const old = { token: "site-t1", root: "D:\\site", markerFound: false };
  const chosen = { token: "site-t2", root: "D:\\", markerFound: true };
  const { ui, handle } = await boot(cdp, navigate, {}, {
    commands: { grant_site_root: `(args) => (${JSON.stringify(old)})` },
  });
  const receipts = {};
  const NOTICE = `${ACTIVE} [data-vr-site-root-notice]`;
  const CHOOSE = `${NOTICE} [data-vr-choose-site-root]`;
  const calls = (cmd) =>
    host(cdp, `${cmd} calls`, `n.calls.filter(c => c.cmd === ${q(cmd)}).map(c => c.args)`);
  const pick = async (label, expectedChoices) => {
    await waitFor(cdp, `${label} button enabled`, `!document.querySelector('${CHOOSE}')?.disabled`);
    await ui.click(CHOOSE);
    await waitFor(
      cdp,
      `${label} picker consulted`,
      `window.__nativeHost.calls.filter(c => c.cmd === "choose_site_root").length === ${expectedChoices}`,
    );
  };
  try {
    await waitFor(cdp, "site-root notice shown", `!!document.querySelector('${NOTICE}')`);

    // Cancelled pick: notice stays and nothing is revoked.
    await evaluate(cdp, "cancel the pick", `window.__nativeHost.siteRootChoice = null`);
    await pick("cancel", 1);
    await evaluate(cdp, "settle", `new Promise((r) => setTimeout(r, 300))`);
    assert(
      !!(await evaluateJson(cdp, "notice kept", `!!document.querySelector('${NOTICE}')`)),
      "a cancelled pick cleared the notice",
    );
    assert((await calls("revoke_site_root")).length === 0, "a cancelled pick revoked the grant");
    receipts.cancelKeepsGrant = true;

    // Real pick: notice clears and the previous token is revoked.
    await evaluate(cdp, "choose a root", `window.__nativeHost.siteRootChoice = ${JSON.stringify(chosen)}`);
    await pick("choose", 2);
    await waitFor(cdp, "notice cleared", `!document.querySelector('${NOTICE}')`);
    await waitFor(
      cdp,
      "old grant revoked",
      `window.__nativeHost.calls.some(c => c.cmd === "revoke_site_root" && c.args.token === ${q(old.token)})`,
    );
    receipts.chooseSwapsAndRevokesOld = true;

    // Closing the tab releases the live (chosen) grant.
    await saveShortcut(ui);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "chosen grant revoked on close",
      `window.__nativeHost.calls.some(c => c.cmd === "revoke_site_root" && c.args.token === ${q(chosen.token)})`,
    );
    receipts.closeRevokesLiveGrant = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}

// Inactive-tab policy (#341): a page with a ticking timer and a media element is observed from inside
// the preview frame. Selecting another tab pauses the media and throttles the interval; returning
// resumes both.
export async function runHtmlInactiveTabPolicyE2E(cdp, navigate) {
  const OTHER = "D:\\site\\other.html";
  const page = `<!doctype html><html><body><h1>tick</h1><video id="v" loop></video><script>
    window.__ticks = 0; setInterval(() => { window.__ticks++; }, 50);
    const v = document.getElementById("v");
    Object.defineProperty(v, "paused", { get: () => !window.__stubPlaying, configurable: true });
    v.pause = () => { window.__stubPlaying = false; };
    v.play = () => { window.__stubPlaying = true; return Promise.resolve(); };
    window.__stubPlaying = true;
  </script></body></html>`;
  const { handle } = await boot(
    cdp,
    navigate,
    { [ENTRY]: page, [OTHER]: "<!doctype html><html><body><h1>other</h1></body></html>" },
    { initialPaths: [ENTRY, OTHER] },
  );
  const frame = makeFrameCdp(cdp, PREVIEW);
  const receipts = {};
  const ticks = () => evaluateJson(frame, "tick counter", "window.__ticks");
  const playing = () => evaluateJson(frame, "media state", "window.__stubPlaying === true");
  const tabClick = (path) =>
    evaluate(cdp, "select tab", `document.querySelector('[data-vr-tab-path=${q(path)}]')?.click()`);
  const sleep = (ms) => evaluate(cdp, "wait", `new Promise((r) => setTimeout(r, ${ms}))`);
  try {
    await tabClick(ENTRY);
    await waitFor(cdp, "page preview active", `!!document.querySelector('${ACTIVE} ${PREVIEW}')`);
    const a = await ticks();
    await sleep(400);
    assert((await ticks()) > a + 2, "active page timer is not running at full rate");
    assert(await playing(), "active page media is not playing");

    await tabClick(OTHER);
    await waitFor(cdp, "other tab active", `!document.querySelector('${ACTIVE} ${PREVIEW}')`);
    await sleep(300);
    assert(!(await playing()), "inactive page media was not paused");
    const b = await ticks();
    await sleep(1500);
    assert((await ticks()) - b <= 3, "inactive page interval was not throttled to ~1/s");
    receipts.inactivePausesAndThrottles = true;

    await tabClick(ENTRY);
    await waitFor(cdp, "page preview active again", `!!document.querySelector('${ACTIVE} ${PREVIEW}')`);
    await sleep(300);
    assert(await playing(), "media did not resume on activation");
    const c = await ticks();
    await sleep(400);
    assert((await ticks()) > c + 2, "timer did not resume full rate on activation");
    receipts.activeResumes = true;
    return { status: "pass", receipts };
  } finally {
    await handle.dispose();
  }
}
