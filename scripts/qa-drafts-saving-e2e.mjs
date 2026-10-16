import JSZip from "jszip";
import {
  evaluate,
  evaluateJson,
  key,
  mouseClick,
  mouseDoubleClick,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Lane L2 (drafts + saving). Every journey drives the real app through browser input and asserts
// what a user observes: dialogs, editor DOM, tab markers, and the bytes on the QA disk
// (`window.__viewrightQaText`, `window.__viewrightQa`). No registry/hook internals are called.

const ACTIVE = '[data-vr-pane-state="active"]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';
const CODE_PREVIEW = `${ACTIVE} [data-vr-protected-preview="code-raw-fallback"]`;
const CODE_AREA = '[data-testid="md-code-content"]';
const VIEW_ALERT = '[role="alertdialog"][aria-label="Unsaved block edit"]';
const CLOSE_ALERT = '[role="alertdialog"][aria-label="Save changes?"]';
const CLOSE_ALL_ALERT = '[role="alertdialog"][aria-label="Save changes before closing?"]';
const SOURCE = `${ACTIVE} .cm-content`;
const MD_PATH = "D:\\ViewRight QA\\source-notes.md";
const MERMAID_PATH = "D:\\ViewRight QA\\wide-mermaid.md";
const STALE_REASON = "Block changed outside this editor.";
const SETTINGS_KEY = "vr.settings.v1";
const J = JSON.stringify;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MOD = process.platform === "darwin" ? 4 : 2;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function session(cdp, navigate) {
  const ui = workflowActions(cdp);
  const read = (label, expression) => evaluateJson(cdp, label, expression);
  const until = (label, expression, timeout) => waitFor(cdp, label, expression, timeout);
  const disk = (path) =>
    read(`disk ${path}`, `window.__viewrightQaText.read(${J(path)})?.content ?? null`);

  async function boot(doc = "md", { settings } = {}) {
    // Each scenario starts from pristine QA disk + settings, so scenarios never leak state.
    await read(
      "reset disposable QA storage",
      `(() => { try { sessionStorage.clear(); localStorage.clear(); ${
        settings ? `localStorage.setItem(${J(SETTINGS_KEY)}, ${J(JSON.stringify(settings))});` : ""
      } } catch {} return true; })()`,
    );
    await navigate(doc);
    await until("active pane mounted", `!!document.querySelector('${ACTIVE}')`);
  }
  async function toolbarState(label) {
    return read(
      label,
      `(() => { const el = document.querySelector('${TAB}'); return el ? el.getAttribute('aria-label') : null; })()`,
    );
  }
  async function hoverProtected() {
    await until(
      "protected block painted",
      `(() => { const el = document.querySelector('${CODE_PREVIEW}'); const r = el?.getBoundingClientRect(); return !!el && !el.closest('[aria-hidden="true"]') && !!r && r.width > 0 && r.height > 0; })()`,
    );
    await waitForAnimationFrames(cdp, "protected block paint", 4);
    await until(
      "protected edit control mounted",
      `!!document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')`,
    );
    // Hover affordances can lag a busy host; re-aim the pointer a few times before failing.
    for (let attempt = 0; ; attempt += 1) {
      const point = await read(
        "protected hover point",
        `(() => { const e = document.querySelector('${CODE_PREVIEW}'); e.scrollIntoView({block:'center',behavior:'instant'}); const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2 + ${attempt * 3}, y: r.y + r.height / 2}; })()`,
      );
      await mouseMove(cdp, point.x, point.y);
      try {
        await until(
          "protected edit control interactive",
          `getComputedStyle(document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')).pointerEvents === "auto"`,
          8000,
        );
        return;
      } catch (error) {
        if (attempt >= 3) throw error;
      }
    }
  }
  async function openCodeEditor() {
    await hoverProtected();
    await ui.click(`${CODE_PREVIEW} button[title^="Edit"]`);
    await until("code draft editor open", `!!document.querySelector('${CODE_AREA}')`);
  }
  async function typeDraft(text) {
    await ui.replace(CODE_AREA, text);
    await until(
      "draft textarea shows typed text",
      `document.querySelector('${CODE_AREA}')?.value === ${J(text)}`,
    );
  }
  const draftValue = () =>
    read("draft text", `document.querySelector('${CODE_AREA}')?.value ?? null`);
  const editorOpen = () =>
    read(
      "editor open",
      `(() => { const el = document.querySelector('${CODE_AREA}'); const r = el?.getBoundingClientRect(); return !!el && !el.closest('[aria-hidden="true"]') && !!r && r.width > 0; })()`,
    );
  async function showSource() {
    await ui.click('button[aria-label="Show raw Markdown source"]');
  }
  async function showLive() {
    await ui.click('button[aria-label="Show live editor"]');
  }
  async function sourceVisible() {
    await until(
      "raw source visible",
      `(() => { const el = document.querySelector('${SOURCE}'); const r = el?.getBoundingClientRect(); return !!el && !el.closest('[aria-hidden="true"]') && !!r && r.width > 0 && r.height > 0; })()`,
    );
  }
  // CodeMirror virtualises long documents; jump to the end so the fixture's final block renders.
  async function sourceTail() {
    await ui.click(SOURCE);
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "End",
      code: "End",
      windowsVirtualKeyCode: 35,
      modifiers: MOD,
      commands: ["moveToEndOfDocument"],
    });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End" });
    await waitForAnimationFrames(cdp, "source scroll paint", 4);
    return read("source tail", `document.querySelector('${SOURCE}')?.textContent ?? ""`);
  }
  async function sourceTailAfterShowSource() {
    await showSource();
    await sourceVisible();
    return sourceTail();
  }
  const sourceText = () =>
    read("source text", `document.querySelector('${SOURCE}')?.textContent ?? ""`);
  async function openChooser(label = "block draft chooser") {
    await until(label, `!!document.querySelector('${VIEW_ALERT}')`);
  }
  const chooserButtons = () =>
    read(
      "chooser buttons",
      `[...document.querySelectorAll('${VIEW_ALERT} button')].map((b) => b.textContent.trim())`,
    );
  const chooserError = () =>
    read(
      "chooser error",
      `document.querySelector('${VIEW_ALERT} [role="alert"]')?.textContent ?? null`,
    );
  // Edits the document outside the open block draft, so the draft's source revision goes stale.
  async function editOutsideDraft(text) {
    await until("heading editor mounted", `!!document.querySelector('${ACTIVE} .ProseMirror h1')`);
    const point = await read(
      "outside paragraph point",
      `(() => { const e = document.querySelector('${ACTIVE} .ProseMirror h1'); e.scrollIntoView({block:'center',behavior:'instant'}); const r = e.getBoundingClientRect(); return {x: r.right - 4, y: r.y + r.height / 2}; })()`,
    );
    await mouseClick(cdp, point.x, point.y);
    await key(cdp, "End", "End", 35);
    await cdp.send("Input.insertText", { text });
    await until(
      "outside edit rendered",
      `document.querySelector('${ACTIVE} .ProseMirror h1')?.textContent.endsWith(${J(text)})`,
    );
  }
  async function activeTabPath() {
    return read("active tab path", `document.querySelector('${TAB}')?.dataset.vrTabPath ?? null`);
  }
  const tabPaths = () =>
    read(
      "tab paths",
      `[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath)`,
    );
  async function closeActiveTab() {
    const point = await read(
      "active tab hover point",
      `(() => { const r = document.querySelector('${TAB}').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()`,
    );
    await mouseMove(cdp, point.x, point.y);
    await waitForAnimationFrames(cdp, "tab hover paint", 3);
    await ui.click(`${TAB} .vr-tab-x`);
  }
  async function save() {
    await ui.shortcut("s");
  }
  return {
    ui,
    read,
    until,
    disk,
    boot,
    toolbarState,
    openCodeEditor,
    typeDraft,
    draftValue,
    editorOpen,
    showSource,
    showLive,
    sourceVisible,
    sourceText,
    sourceTail,
    sourceTailAfterShowSource,
    openChooser,
    chooserButtons,
    chooserError,
    editOutsideDraft,
    activeTabPath,
    tabPaths,
    closeActiveTab,
    save,
  };
}

// View change with a block draft: clean draft closes silently; modified draft offers
// Stay / Discard / Done; Done failure keeps the chooser open with the reason visible; the draft
// survives a tab switch; fullscreen applies the same choice.
export async function runDraftViewChoices(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};

  // Clean draft: opening the editor without changing it must not interrupt the view change.
  await s.boot("md");
  const baseline = await s.disk(MD_PATH);
  await s.openCodeEditor();
  assert(
    !(await s.toolbarState("clean draft tab")).includes("Unsaved edits"),
    "clean draft marked the tab as unsaved",
  );
  await s.showSource();
  await s.sourceVisible();
  assert(
    !(await s.read("chooser absent", `!!document.querySelector('${VIEW_ALERT}')`)),
    "clean draft offered a chooser",
  );
  await s.showLive();
  await s.until(
    "block editor is still present after returning",
    `!!document.querySelector('${CODE_AREA}')`,
  );
  assert(
    (await s.draftValue()).includes("protected code") &&
      !(await s.toolbarState("tab after clean round trip")).includes("Unsaved edits"),
    "clean draft round trip changed the block text or marked the tab unsaved",
  );
  assert((await s.disk(MD_PATH)) === baseline, "clean draft changed disk");
  receipts.cleanClosesSilently = true;

  // Modified draft: chooser offers exactly Stay/Discard/Done; Stay keeps view + text.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-stay-text");
  assert(
    (await s.toolbarState("modified draft tab")).includes("Unsaved edits"),
    "modified draft did not mark the tab unsaved",
  );
  await s.showSource();
  await s.openChooser();
  const choices = await s.chooserButtons();
  assert(J(choices) === J(["Stay", "Discard", "Done"]), `chooser buttons were ${J(choices)}`);
  await ui.button("Stay", VIEW_ALERT);
  await s.until("chooser closes on Stay", `!document.querySelector('${VIEW_ALERT}')`);
  assert((await s.draftValue()) === "draft-stay-text", "Stay lost draft text");
  assert(
    !(await s.read(
      "source hidden",
      `!!document.querySelector('${SOURCE}')?.getBoundingClientRect().width`,
    )),
    "Stay changed the view",
  );
  assert((await s.disk(MD_PATH)) === baseline, "Stay wrote to disk");
  receipts.stayKeepsViewAndDraft = true;

  // Switching tabs and back preserves the draft without committing it.
  const before = (await s.tabPaths()).length;
  await ui.shortcut("n");
  await s.until(
    "scratch tab opened",
    `document.querySelectorAll('[data-vr-tab-path]').length > ${before} && document.querySelector('${TAB}')?.dataset.vrTabPath !== ${J(MD_PATH)}`,
  );
  await ui.click(`[data-vr-tab-path=${J(MD_PATH)}]`);
  await s.until(
    "switching back restores the draft text",
    `document.querySelector('${CODE_AREA}')?.value === "draft-stay-text"`,
  );
  assert(
    (await s.toolbarState("draft tab after switch")).includes("Unsaved edits"),
    "tab switch dropped the unsaved marker",
  );
  assert((await s.disk(MD_PATH)) === baseline, "tab switch committed the draft");
  receipts.tabSwitchPreservesDraft = true;

  // Discard drops the draft and leaves the exact source untouched.
  await s.showSource();
  await s.openChooser("discard chooser");
  await ui.button("Discard", VIEW_ALERT);
  await s.sourceVisible();
  assert(!(await s.sourceTail()).includes("draft-stay-text"), "Discard leaked draft into source");
  assert((await s.disk(MD_PATH)) === baseline, "Discard changed disk");
  assert(
    !(await s.toolbarState("tab after discard")).includes("Unsaved edits"),
    "Discard left the tab marked unsaved",
  );
  receipts.discardDropsDraft = true;

  // Done commits the draft into the document (visible in source, still unsaved on disk).
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-done-text");
  await s.showSource();
  await s.openChooser("done chooser");
  await ui.button("Done", VIEW_ALERT);
  await s.sourceVisible();
  assert((await s.sourceTail()).includes("draft-done-text"), "source lacks the committed draft");
  assert((await s.disk(MD_PATH)) === baseline, "Done wrote to disk before Save");
  assert(
    (await s.toolbarState("tab after Done")).includes("Unsaved edits"),
    "committed draft is not unsaved work",
  );
  receipts.doneCommitsIntoDocument = true;

  // Done failure: another edit made the block stale, so Done fails, the chooser stays open with the
  // reason, and the view does not change. Continued editing keeps the visible reason.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-stale-text");
  await s.editOutsideDraft(" outside");
  await s.showSource();
  await s.openChooser("stale chooser");
  await ui.button("Done", VIEW_ALERT);
  await s.until(
    "stale reason in chooser",
    `document.querySelector('${VIEW_ALERT} [role="alert"]')?.textContent === ${J(STALE_REASON)}`,
  );
  assert(
    !(await s.read(
      "source stayed hidden",
      `!!document.querySelector('${SOURCE}')?.getBoundingClientRect().width`,
    )),
    "failed Done still changed the view",
  );
  await ui.button("Stay", VIEW_ALERT);
  await s.until("stale chooser closes", `!document.querySelector('${VIEW_ALERT}')`);
  await s.until(
    "stale status stays visible in the editor",
    `document.querySelector('[data-testid="markdown-block-draft-status"]')?.textContent === ${J(STALE_REASON)}`,
  );
  assert((await s.draftValue()) === "draft-stale-text", "failed Done discarded the draft text");
  await s.typeDraft("draft-stale-text-continued");
  assert(
    (await s.read(
      "stale status after more typing",
      `document.querySelector('[data-testid="markdown-block-draft-status"]')?.textContent`,
    )) === STALE_REASON,
    "continued editing cleared the stale status",
  );
  assert((await s.disk(MD_PATH)) === baseline, "stale draft leaked");
  receipts.doneFailureKeepsChooserAndReason = true;

  // Fullscreen (distraction-free) mirrors the view change guard: clean closes silently,
  // modified offers the same chooser.
  await s.boot("md");
  await s.openCodeEditor();
  await ui.shortcut("f", 10);
  await s.until(
    "fullscreen entered without a prompt",
    `document.body.innerText.includes("Distraction-free")`,
  );
  assert(
    !(await s.read("fullscreen chooser absent", `!!document.querySelector('${VIEW_ALERT}')`)),
    "clean draft offered a fullscreen chooser",
  );
  await key(cdp, "Escape", "Escape", 27);
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-fullscreen-text");
  await ui.shortcut("f", 10);
  await s.openChooser("fullscreen chooser");
  assert(
    J(await s.chooserButtons()) === J(["Stay", "Discard", "Done"]),
    "fullscreen chooser buttons differ",
  );
  await ui.button("Stay", VIEW_ALERT);
  assert((await s.draftValue()) === "draft-fullscreen-text", "fullscreen Stay lost draft");
  await ui.shortcut("f", 10);
  await s.openChooser("fullscreen discard chooser");
  await ui.button("Discard", VIEW_ALERT);
  await s.until(
    "fullscreen entered after Discard",
    `document.body.innerText.includes("Distraction-free")`,
  );
  assert(
    !(await s.read("fullscreen chooser closed", `!!document.querySelector('${VIEW_ALERT}')`)),
    "fullscreen chooser stayed open after Discard",
  );
  assert((await s.disk(MD_PATH)) === baseline, "fullscreen discard changed disk");
  receipts.fullscreenMirrorsViewChange = true;

  return { status: "pass", choices, receipts };
}

const AUTOSAVE_SETTINGS = {
  autoSave: true,
  brandDefaultMigrated: true,
  appFontDefaultMigrated: true,
  appFontInterMigrated: true,
  docFontMigrated: true,
};

// Manual Save / autosave / tab close with a block draft: Save resolves the draft before the
// canonical write and a failed resolution blocks the write; autosave never commits a draft;
// closing offers Save / Don't save / Cancel and never lets a discarded draft commit later.
export async function runDraftSaveAndClose(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const status = '[data-testid="markdown-block-draft-status"]';
  const closeButtons = () =>
    s.read(
      "close dialog buttons",
      `[...document.querySelectorAll('${CLOSE_ALERT} button')].map((b) => b.textContent.trim())`,
    );
  const tabOpen = (path) =>
    s.read(
      "tab open",
      `[...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${J(path)})`,
    );
  async function reopenClosed() {
    await ui.shortcut("t", 10);
    await s.until(
      "closed tab reopened",
      `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(MD_PATH)}`,
    );
  }

  // Manual Save resolves the draft (Done) first, then writes the committed source.
  await s.boot("md");
  const baseline = await s.disk(MD_PATH);
  await s.openCodeEditor();
  await s.typeDraft("draft-save-text");
  await s.save();
  await s.until(
    "Save wrote the draft to disk",
    `window.__viewrightQaText.read(${J(MD_PATH)})?.content.includes("draft-save-text")`,
  );
  await s.until(
    "tab is clean after Save",
    `!document.querySelector('${TAB}')?.getAttribute('aria-label').includes("Unsaved edits")`,
  );
  assert((await s.disk(MD_PATH)) !== baseline, "Save left disk untouched");
  receipts.saveResolvesDraftThenWrites = true;

  // A stale draft makes Done fail, so Save writes nothing; after Cancel drops the draft the
  // remaining document edit saves normally.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-blocked-text");
  await s.editOutsideDraft(" outside");
  await s.save();
  await s.until(
    "stale reason after blocked Save",
    `document.querySelector('${status}')?.textContent === ${J(STALE_REASON)}`,
  );
  await sleep(600);
  assert((await s.disk(MD_PATH)) === baseline, "failed Done still wrote to disk");
  assert(
    (await s.toolbarState("tab after blocked Save")).includes("Unsaved edits"),
    "blocked Save cleared the unsaved marker",
  );
  await ui.click('[data-testid="md-code-cancel"]');
  await s.until("draft cancelled", `!document.querySelector('${CODE_AREA}')`);
  await s.save();
  await s.until(
    "outside edit saved without the cancelled draft",
    `window.__viewrightQaText.read(${J(MD_PATH)})?.content.includes("# Source editor QA outside")`,
  );
  assert(!(await s.disk(MD_PATH)).includes("draft-blocked-text"), "cancelled draft reached disk");
  receipts.failedDoneStopsWriteThenCancelAllowsSave = true;

  // Autosave writes ordinary edits but never commits an open draft.
  await s.boot("md", { settings: AUTOSAVE_SETTINGS });
  await s.openCodeEditor();
  await s.typeDraft("draft-autosave-text");
  await s.editOutsideDraft(" autosaved");
  await s.until(
    "autosave wrote the ordinary edit",
    `window.__viewrightQaText.read(${J(MD_PATH)})?.content.includes("# Source editor QA autosaved")`,
    15000,
  );
  assert(
    !(await s.disk(MD_PATH)).includes("draft-autosave-text"),
    "autosave committed the open draft",
  );
  assert((await s.draftValue()) === "draft-autosave-text", "autosave disturbed the open draft");
  assert(
    (await s.toolbarState("tab during draft")).includes("Unsaved edits"),
    "open draft no longer counts as unsaved work after autosave",
  );
  receipts.autosaveNeverCommitsDraft = true;

  // Closing the tab: Cancel keeps the draft, Don't save drops it for good.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-close-text");
  await s.closeActiveTab();
  await s.until("close chooser", `!!document.querySelector('${CLOSE_ALERT}')`);
  assert(
    J(await closeButtons()) === J(["Cancel", "Don't save", "Save"]),
    "close chooser buttons differ",
  );
  await ui.button("Cancel", CLOSE_ALERT);
  await s.until("close Cancel dismisses", `!document.querySelector('${CLOSE_ALERT}')`);
  assert(await tabOpen(MD_PATH), "Cancel closed the tab");
  assert((await s.draftValue()) === "draft-close-text", "Cancel lost the draft text");
  await s.closeActiveTab();
  await s.until("close chooser again", `!!document.querySelector('${CLOSE_ALERT}')`);
  await ui.button("Don't save", CLOSE_ALERT);
  await s.until(
    "tab closed by Don't save",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${J(MD_PATH)})`,
  );
  await sleep(1500);
  assert((await s.disk(MD_PATH)) === baseline, "Don't save changed disk");
  await reopenClosed();
  await s.until("reopened document renders", `!!document.querySelector('${ACTIVE} .ProseMirror')`);
  assert(
    !(await s.editorOpen()) &&
      !(await s.toolbarState("reopened tab")).includes("Unsaved edits") &&
      (await s.disk(MD_PATH)) === baseline,
    "discarded draft came back or committed after close",
  );
  receipts.closeCancelKeepsDontSaveDiscards = true;

  // Close > Save: Done then persist, then the tab closes and reopening shows the saved bytes.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-close-save");
  await s.closeActiveTab();
  await s.until("save chooser", `!!document.querySelector('${CLOSE_ALERT}')`);
  await ui.button("Save", CLOSE_ALERT);
  await s.until(
    "tab closed after Save",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${J(MD_PATH)})`,
  );
  assert(
    (await s.disk(MD_PATH)).includes("draft-close-save"),
    "Close Save did not persist the draft",
  );
  await reopenClosed();
  assert(
    (await s.sourceTailAfterShowSource()).includes("draft-close-save"),
    "reopened document lacks saved draft",
  );
  receipts.closeSavePersistsDraft = true;

  // Close > Save with a stale draft: Done fails, nothing is written, the tab stays open with the
  // reason visible.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-close-stale");
  await s.editOutsideDraft(" outside");
  await s.closeActiveTab();
  await s.until("stale close chooser", `!!document.querySelector('${CLOSE_ALERT}')`);
  await ui.button("Save", CLOSE_ALERT);
  await s.until(
    "stale reason after Close Save",
    `document.querySelector('${status}')?.textContent === ${J(STALE_REASON)}`,
  );
  assert(await tabOpen(MD_PATH), "failed Close Save closed the tab");
  assert((await s.disk(MD_PATH)) === baseline, "failed Close Save wrote to disk");
  receipts.closeSaveFailureKeepsTab = true;

  return { status: "pass", receipts };
}

// Close All over two dirty Markdown documents, one of which holds a block draft in its active
// editor: the bulk chooser lists both, Cancel keeps everything, Don't Save discards everything,
// Save All resolves + writes each document in path order and stops at the first failure while
// leaving the failed document open.
export async function runDraftCloseAll(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const status = '[data-testid="markdown-block-draft-status"]';
  const tabOpen = (path) =>
    s.read(
      "tab open",
      `[...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${J(path)})`,
    );
  async function openSecond() {
    // The QA open dialog resolves to the second Markdown fixture in this session.
    await ui.shortcut("o");
    await s.until(
      "second Markdown tab active",
      `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(MERMAID_PATH)}`,
    );
    await s.until(
      "second Markdown protected block painted",
      `!!document.querySelector('${CODE_PREVIEW}')`,
    );
  }
  // `draftIn` is the document whose active editor holds the draft; the other document carries an
  // ordinary unsaved heading edit. `stale` makes the draft's Done fail.
  async function prepare({ draftIn, stale = false }) {
    await s.boot("md");
    const base = { first: await s.disk(MD_PATH) };
    if (draftIn === "second") {
      await s.editOutsideDraft(" plain-first");
      await openSecond();
    } else {
      await openSecond();
      await s.editOutsideDraft(" plain-second");
      await ui.click(`[data-vr-tab-path=${J(MD_PATH)}]`);
      await s.until(
        "first Markdown tab active",
        `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(MD_PATH)} && !!document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')`,
      );
    }
    base.second = await s.disk(MERMAID_PATH);
    await s.openCodeEditor();
    await s.typeDraft(`draft-all-${draftIn}`);
    if (stale) await s.editOutsideDraft(" draft-outside");
    return base;
  }
  async function closeAllViaOverview() {
    await ui.click('button[aria-label="Show all tabs"]');
    await s.until(
      "overview search focused",
      `document.activeElement?.getAttribute('aria-label') === 'Search open tabs'`,
    );
    await cdp.send("Input.insertText", { text: ".md" });
    await s.until(
      "overview shows both Markdown tabs and the bulk action",
      `document.querySelectorAll('[data-vr-ov-row]').length === 2 && /Close 2 /.test(document.querySelector('.vr-ov-close')?.textContent ?? '')`,
    );
    await ui.click(".vr-ov-close");
    await s.until("bulk chooser", `!!document.querySelector('${CLOSE_ALL_ALERT}')`);
  }
  const chooserButtons = () =>
    s.read(
      "close-all buttons",
      `[...document.querySelectorAll('${CLOSE_ALL_ALERT} button')].map((b) => b.textContent.trim())`,
    );
  const chooserNames = () =>
    s.read(
      "close-all names",
      `[...document.querySelectorAll('${CLOSE_ALL_ALERT} li')].map((li) => li.textContent.replace(/\\s*\\*$/, '').trim())`,
    );
  const allClosed = `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => /\\.md$/.test(el.dataset.vrTabPath))`;

  // Cancel: both tabs stay and the draft survives.
  let base = await prepare({ draftIn: "second" });
  await closeAllViaOverview();
  assert(
    J(await chooserButtons()) === J(["Cancel", "Don't Save", "Save All"]),
    "close-all buttons differ",
  );
  assert(
    J(await chooserNames()) === J(["source-notes", "wide-mermaid"]),
    `close-all listed ${J(await chooserNames())}`,
  );
  await ui.button("Cancel", CLOSE_ALL_ALERT);
  await s.until("chooser dismissed", `!document.querySelector('${CLOSE_ALL_ALERT}')`);
  assert((await tabOpen(MD_PATH)) && (await tabOpen(MERMAID_PATH)), "Cancel closed a tab");
  assert((await s.draftValue()) === "draft-all-second", "Cancel lost the draft");
  assert(
    (await s.disk(MD_PATH)) === base.first && (await s.disk(MERMAID_PATH)) === base.second,
    "Cancel wrote to disk",
  );
  receipts.cancelKeepsEverything = true;

  // Don't Save: both tabs close and neither the draft nor the plain edit reaches disk.
  base = await prepare({ draftIn: "second" });
  await closeAllViaOverview();
  await ui.button("Don't Save", CLOSE_ALL_ALERT);
  await s.until("all Markdown tabs closed", allClosed);
  await sleep(1200);
  assert(
    (await s.disk(MD_PATH)) === base.first && (await s.disk(MERMAID_PATH)) === base.second,
    "Don't Save changed disk",
  );
  receipts.dontSaveDiscardsAll = true;

  // Save All: the plain edit and the draft are both written, then both tabs close.
  base = await prepare({ draftIn: "second" });
  await closeAllViaOverview();
  await ui.button("Save All", CLOSE_ALL_ALERT);
  await s.until("all Markdown tabs closed after Save All", allClosed);
  assert(
    (await s.disk(MD_PATH)).includes("# Source editor QA plain-first") &&
      (await s.disk(MERMAID_PATH)).includes("draft-all-second"),
    "Save All did not persist both documents",
  );
  receipts.saveAllPersistsEveryDocument = true;

  // Save All with the draft in a background tab: it is committed through that tab's live document.
  base = await prepare({ draftIn: "second" });
  await ui.click(`[data-vr-tab-path=${J(MD_PATH)}]`);
  await s.until(
    "first Markdown tab active over the background draft",
    `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(MD_PATH)}`,
  );
  await closeAllViaOverview();
  await ui.button("Save All", CLOSE_ALL_ALERT);
  await s.until("all Markdown tabs closed after background Save All", allClosed);
  assert(
    (await s.disk(MERMAID_PATH)).includes("draft-all-second") &&
      (await s.disk(MD_PATH)).includes("# Source editor QA plain-first"),
    "Save All did not persist the background draft",
  );
  receipts.saveAllCommitsBackgroundDraft = true;

  // First document in path order has the stale draft: the sequence stops there, writes nothing,
  // and closes nothing.
  base = await prepare({ draftIn: "first", stale: true });
  await closeAllViaOverview();
  await ui.button("Save All", CLOSE_ALL_ALERT);
  await s.until(
    "stale reason visible on the failed document",
    `document.querySelector('${status}')?.textContent === ${J(STALE_REASON)}`,
  );
  await sleep(800);
  assert((await tabOpen(MD_PATH)) && (await tabOpen(MERMAID_PATH)), "failed Save All closed a tab");
  assert(
    (await s.disk(MD_PATH)) === base.first && (await s.disk(MERMAID_PATH)) === base.second,
    "failure on the first document still wrote something",
  );
  receipts.failureOnFirstStopsSequence = true;

  // Second document in path order has the stale draft: the first is saved and closed, the
  // second stays open with the reason.
  base = await prepare({ draftIn: "second", stale: true });
  await closeAllViaOverview();
  await ui.button("Save All", CLOSE_ALL_ALERT);
  await s.until(
    "first document saved and closed",
    `!document.querySelector('[data-vr-tab-path=${J(MD_PATH)}]')`,
  );
  await s.until(
    "stale reason visible on the second document",
    `document.querySelector('${status}')?.textContent === ${J(STALE_REASON)}`,
  );
  assert(
    (await s.disk(MD_PATH)).includes("# Source editor QA plain-first"),
    "first document was not saved",
  );
  assert((await s.disk(MERMAID_PATH)) === base.second, "stale second document was written");
  assert(await tabOpen(MERMAID_PATH), "failed second document closed");
  receipts.failureOnSecondKeepsOnlyFailedOpen = true;

  return { status: "pass", receipts };
}

// Block-draft editor lifecycle as the user sees it: unsaved-work status follows the text
// (modified, back to clean on retyping the original), typing in a draft never touches storage or
// the document, Cancel drops the draft, and a double-clicked Done commits exactly once.
export async function runDraftEditorLifecycle(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const storage = () =>
    s.read(
      "local storage dump",
      `(() => { const out = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); } return JSON.stringify(out); })()`,
    );
  const headline = () =>
    s.read("document heading", `document.querySelector('${ACTIVE} .ProseMirror h1')?.textContent`);
  const unsaved = async (label) => (await s.toolbarState(label)).includes("Unsaved edits");

  await s.boot("md");
  const baseline = await s.disk(MD_PATH);
  await s.until("heading painted", `!!document.querySelector('${ACTIVE} .ProseMirror h1')`);
  const heading = await headline();
  await s.openCodeEditor();
  const original = await s.draftValue();
  assert(original.includes("protected code"), "editor did not open on the block source");
  assert(!(await unsaved("clean editor tab")), "opening the editor marked the tab unsaved");
  const storageBefore = await storage();
  await s.typeDraft("changed-block");
  assert(await unsaved("modified tab"), "typing did not mark the tab unsaved");
  await s.typeDraft(original);
  await s.until(
    "retyping the original returns to clean",
    `!document.querySelector('${TAB}')?.getAttribute('aria-label').includes("Unsaved edits")`,
  );
  await s.typeDraft("changed-block-again");
  assert(await unsaved("modified again"), "second edit did not mark the tab unsaved");
  assert((await storage()) === storageBefore, "draft typing touched local storage");
  assert((await headline()) === heading, "draft typing changed the document");
  assert((await s.disk(MD_PATH)) === baseline, "draft typing wrote to disk");
  receipts.statusFollowsTextAndNothingLeaks = true;

  // Cancel drops the draft: the preview returns and the tab is clean again.
  await ui.click('[data-testid="md-code-cancel"]');
  await s.until("editor closed by Cancel", `!document.querySelector('${CODE_AREA}')`);
  await s.until(
    "protected preview returns",
    `!!document.querySelector('${CODE_PREVIEW} button[title^="Edit"]')`,
  );
  assert(!(await unsaved("tab after Cancel")), "Cancel left the tab unsaved");
  await s.openCodeEditor();
  assert((await s.draftValue()) === original, "Cancelled text came back");
  assert((await s.disk(MD_PATH)) === baseline, "Cancel wrote to disk");
  receipts.cancelDropsDraft = true;

  // Done commits the block once; Save then writes the block text exactly once.
  await s.boot("md");
  await s.openCodeEditor();
  await s.typeDraft("draft-once");
  await ui.click('[data-testid="md-code-done"]');
  await s.until("editor closed by Done", `!document.querySelector('${CODE_AREA}')`);
  assert(await unsaved("tab after Done"), "Done did not leave committed unsaved work");
  await s.save();
  await s.until(
    "committed block saved",
    `window.__viewrightQaText.read(${J(MD_PATH)})?.content.includes("draft-once")`,
  );
  const savedText = await s.disk(MD_PATH);
  assert(savedText.split("draft-once").length - 1 === 1, "Done committed the block more than once");
  assert(
    savedText.startsWith(baseline.slice(0, baseline.indexOf("protected code") - 4)),
    "Done changed content before the block",
  );
  receipts.doneCommitsExactlyOnce = true;

  return { status: "pass", receipts };
}

const SCRATCH_PATH = "D:\\ViewRight QA\\scratch.txt";

// Plain-text Save, Save As, and refusal to overwrite a file that changed underneath the editor.
// Lifecycle tail shared by the format journeys: a clean saved tab closes without a prompt, reopening
// it (Ctrl/Cmd+Shift+T) restores the same path, and the bytes on disk are exactly what Save wrote.
async function closeCleanAndReopen(s, path, label) {
  const { ui } = s;
  const open = `[...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${J(path)})`;
  await s.closeActiveTab();
  await s.until(`${label} tab closed without a prompt`, `!(${open})`);
  assert(
    !(await s.read(`${label} close prompt`, `!!document.querySelector('${CLOSE_ALERT}')`)),
    `${label}: a clean saved tab asked to save on close`,
  );
  await ui.shortcut("t", 10);
  await s.until(
    `${label} tab reopened`,
    `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(path)}`,
  );
  assert(
    !(await s.toolbarState(`${label} reopened tab`)).includes("Unsaved edits"),
    `${label}: reopened tab is dirty`,
  );
}

export async function runTextSaveWorkflows(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const editor = `${ACTIVE} .cm-content`;
  const unsaved = async (label) => (await s.toolbarState(label)).includes("Unsaved edits");
  async function append(text) {
    await ui.click(editor);
    await key(cdp, "End", "End", 35, MOD);
    await cdp.send("Input.insertText", { text });
  }
  const savedToast = (name) => `document.body.innerText.includes(${J(`Saved ${name}`)})`;

  // Save writes the live edited text and clears the unsaved marker.
  await s.boot("txt");
  await s.until("text editor painted", `!!document.querySelector('${editor}')`);
  const baseline = await s.disk(SCRATCH_PATH);
  await append(" +edited");
  await s.until(
    "edit marks tab unsaved",
    `document.querySelector('${TAB}')?.getAttribute('aria-label').includes("Unsaved edits")`,
  );
  await s.save();
  await s.until(
    "Save wrote the edited text",
    `window.__viewrightQaText.read(${J(SCRATCH_PATH)})?.content === ${J(`${baseline} +edited`)}`,
  );
  await s.until(
    "tab clean after Save",
    `!document.querySelector('${TAB}')?.getAttribute('aria-label').includes("Unsaved edits")`,
  );
  receipts.saveWritesLiveText = true;

  // Lifecycle: close the saved tab, reopen it, and the saved bytes and edit are what comes back.
  const savedBytes = `${baseline} +edited`;
  await closeCleanAndReopen(s, SCRATCH_PATH, "txt");
  assert((await s.disk(SCRATCH_PATH)) === savedBytes, "txt reopen changed the saved bytes");
  await s.until("reopened text editor painted", `!!document.querySelector('${editor}')`);
  assert(
    (await s.read("reopened text", `document.querySelector('${editor}')?.textContent ?? ''`)).includes(
      "+edited",
    ),
    "reopened text tab does not show the saved edit",
  );
  receipts.txtSaveCloseReopen = true;

  // The file changed on disk after load: Save must refuse, keep the edit, and keep the other bytes.
  await s.read(
    "external change on disk",
    `(() => { const k = Object.keys(sessionStorage).find((key) => key.endsWith('scratch.txt')); const e = JSON.parse(sessionStorage.getItem(k)); e.content = 'EXTERNAL CONTENT'; e.sourceSha256 = 'external-sha'; sessionStorage.setItem(k, JSON.stringify(e)); return true; })()`,
  );
  await append(" +second");
  await s.save();
  await s.until(
    "refusal explains the changed disk",
    `document.body.innerText.includes("QA disk changed before save")`,
  );
  assert(
    (await s.disk(SCRATCH_PATH)) === "EXTERNAL CONTENT",
    "Save overwrote the externally changed file",
  );
  await s.until(
    "refused Save keeps the tab unsaved",
    `document.querySelector('${TAB}')?.getAttribute('aria-label').includes("Unsaved edits")`,
  );
  assert(
    (
      await s.read("editor text", `document.querySelector('${editor}')?.textContent ?? ''`)
    ).includes("+second"),
    "refused Save discarded the user's edit",
  );
  receipts.changedDiskRefusesOverwrite = true;

  // Untitled buffer: Save asks for a target, writes it, and replaces the untitled tab with it.
  await s.boot("txt");
  await s.until("text editor painted", `!!document.querySelector('${editor}')`);
  await ui.shortcut("n");
  await s.until(
    "untitled tab active",
    `document.querySelector('${TAB}')?.dataset.vrTabPath.startsWith('untitled:')`,
  );
  await ui.click(editor);
  await cdp.send("Input.insertText", { text: "untitled body" });
  await s.save();
  const target = "D:\\ViewRight QA\\untitled body.txt";
  await s.until(
    "saved target is the active tab",
    `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(target)}`,
  );
  assert((await s.disk(target)) === "untitled body", "untitled Save wrote different bytes");
  assert(
    !(await s.tabPaths()).some((path) => path.startsWith("untitled:")),
    "untitled tab survived Save",
  );
  assert(!(await unsaved("saved untitled tab")), "saved untitled tab is still unsaved");
  receipts.untitledSaveActivatesTarget = true;

  // Save As on a dirty file writes the live text to the chosen target and keeps it active.
  await s.boot("txt");
  await s.until("text editor painted", `!!document.querySelector('${editor}')`);
  const original = await s.disk(SCRATCH_PATH);
  await append(" +as");
  await ui.shortcut("s", 10);
  await s.until("Save As toast", savedToast("scratch.txt"));
  assert((await s.disk(SCRATCH_PATH)) === `${original} +as`, "Save As did not write the live text");
  assert((await s.activeTabPath()) === SCRATCH_PATH, "Save As target is not active");
  assert(!(await unsaved("tab after Save As")), "Save As left the tab unsaved");
  receipts.saveAsWritesAndActivatesTarget = true;

  return { status: "pass", receipts };
}

const DOCX_TARGET = "D:\\ViewRight QA\\untitled.docx";

async function docxBytes(s, path) {
  const entry = await s.read("DOCX disk", `window.__viewrightQaDocx?.read(${J(path)}) ?? null`);
  if (!entry) return null;
  const zip = await JSZip.loadAsync(Buffer.from(entry.contentBase64, "base64"));
  return zip.file("word/document.xml").async("string");
}

// Warm DOCX tabs: after switching between two open Word documents, Save writes the document that
// is active now, never the one that was active before.
export async function runDocxActiveSaver(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const pages = `${ACTIVE} .paged-editor__pages`;
  async function newDocx(text) {
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    await s.until("DOCX editor painted", `!!document.querySelector('${pages}')`);
    await waitForAnimationFrames(cdp, "DOCX settle", 20);
    await ui.click(pages);
    await cdp.send("Input.insertText", { text });
    await s.until(
      "typed text rendered",
      `document.querySelector('${pages}')?.innerText.includes(${J(text)})`,
    );
    return s.activeTabPath();
  }
  await s.boot("txt");
  await s.until("text editor painted", `!!document.querySelector('${ACTIVE} .cm-editor')`);
  const first = await newDocx("alpha-doc");
  const second = await newDocx("beta-doc");
  // alternate to force the active-saver to be restored from the warm tab each time
  for (const path of [first, second, first]) {
    await ui.click(`[data-vr-tab-path=${J(path)}]`);
    await s.until(
      "tab active with its own text",
      `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(path)} && document.querySelector('${pages}')?.innerText.includes(${J(path === first ? "alpha-doc" : "beta-doc")}) && !document.querySelector('${pages}')?.innerText.includes(${J(path === first ? "beta-doc" : "alpha-doc")})`,
    );
  }
  await s.save();
  await s.until(
    "first DOCX saved to its target",
    `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(DOCX_TARGET)}`,
  );
  const xml = await docxBytes(s, DOCX_TARGET);
  assert(xml?.includes("alpha-doc"), "saved DOCX lacks the active document's text");
  assert(!xml.includes("beta-doc"), "saved DOCX contains the other open document's text");
  assert(
    (await s.toolbarState("tab after DOCX Save")) === "untitled.docx",
    "saved DOCX tab is still unsaved",
  );
  assert(
    (await s.tabPaths()).includes(second) &&
      (await s.read(
        "other DOCX stays unsaved",
        `[...document.querySelectorAll('[data-vr-tab-path]')].find((el) => el.dataset.vrTabPath === ${J(second)})?.getAttribute('aria-label')`,
      )) === "Untitled — Unsaved edits",
    "Save touched the other open DOCX",
  );
  // Lifecycle: close the saved DOCX, reopen it, and the same bytes and text come back clean.
  await closeCleanAndReopen(s, DOCX_TARGET, "docx");
  const reopenedXml = await docxBytes(s, DOCX_TARGET);
  assert(reopenedXml === xml, "DOCX reopen changed the saved bytes");
  await s.until(
    "reopened DOCX shows the saved text",
    `document.querySelector('${pages}')?.innerText.includes("alpha-doc")`,
  );
  return { status: "pass", first, second, saved: DOCX_TARGET, docxSaveCloseReopen: true };
}

const PDF_PATH = "D:\\ViewRight QA\\linked.pdf";
const PDF_DIRTY = `!!document.querySelector('${TAB} [data-vr-tab-dirty-indicator]')`;

// PDF Save: a clean document saves as a silent success that writes nothing; an annotated document
// saved through Save As lands as an incremental update of the original bytes and leaves the
// document clean.
export async function runPdfSaveWorkflows(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const disk = () =>
    s.read("PDF disk", `window.__viewrightQa.pdfDiskLatin1(${J(PDF_PATH)}) ?? null`);

  await s.boot("pdf");
  await s.until("PDF painted", `document.querySelector('[data-page="1"] canvas')?.width > 0`);
  const original = await evaluate(
    cdp,
    "original PDF bytes",
    `window.__viewrightQa.originalPdfDiskLatin1(${J(PDF_PATH)})`,
  );
  assert(original?.startsWith("%PDF-"), "original PDF bytes unavailable");

  // Clean Save: no error, no write, still clean.
  await s.save();
  await sleep(1200);
  const afterClean = await disk();
  assert(afterClean === null || afterClean === original, "clean PDF Save changed the file");
  assert(!(await s.read("dirty after clean Save", PDF_DIRTY)), "clean PDF Save marked it dirty");
  assert(
    !(await s.read(
      "error after clean Save",
      `/could not|couldn.t|failed/i.test(document.body.innerText)`,
    )),
    "clean PDF Save surfaced an error",
  );
  receipts.cleanSaveIsSilentNoop = true;

  // Annotate, then Save As: the committed file is the original plus an incremental update.
  await ui.click('[aria-label="Add text"]');
  await s.until(
    "text tool ready",
    `document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width > 40`,
  );
  const point = await s.read(
    "placement point",
    `(() => { const r = document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect(); return {x: r.left + 80, y: r.top + 260}; })()`,
  );
  await mouseClick(cdp, point.x, point.y);
  await s.until(
    "text draft",
    `!!document.querySelector('.freeTextEditor [contenteditable="true"]')`,
  );
  await cdp.send("Input.insertText", { text: "PDF save-as outcome" });
  await ui.click('[aria-label="Add text"]');
  await s.until(
    "annotation committed and tab dirty",
    `${PDF_DIRTY} && document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed') === 'false'`,
  );
  await ui.shortcut("s", 10);
  await s.until(
    "Save As persisted the annotation",
    `!(${PDF_DIRTY}) && (window.__viewrightQa.pdfDiskLatin1(${J(PDF_PATH)}) ?? '').includes('/FreeText')`,
  );
  const saved = await disk();
  assert(saved.startsWith(original), "Save As replaced the original bytes");
  assert(saved.includes("PDF save-as outcome"), "saved bytes lack the annotation text");
  assert((await s.activeTabPath()) === PDF_PATH, "Save As target is not the active tab");
  receipts.saveAsAnnotatedPdfIsIncremental = true;

  return { status: "pass", receipts };
}

// Mixed-tab resource bound. Mirrors LIVE_TAB_LIMIT in src/app/tabMountPolicy.ts.
const LIVE_TAB_LIMIT = 8;

// Opening twenty mixed Word/Markdown tabs (plus revisits) keeps live heavyweight runtimes bounded
// by the MRU budget, releases what it evicts, and holds fewer heavy engines than a uniform
// recency window of the same size would. Observed through the shipped resource census surface.
export async function runMountedTabResources(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const census = () =>
    s.read(
      "resource census",
      `(() => { const c = window.__viewrightResourceCensus(); return {live: c.live, heavy: c.heavy, byKind: c.byKind, totals: c.totals}; })()`,
    );
  async function settledCensus() {
    let last = JSON.stringify(await census());
    for (let stable = 0; stable < 3; ) {
      await sleep(150);
      const next = JSON.stringify(await census());
      stable = next === last ? stable + 1 : 0;
      last = next;
    }
    return JSON.parse(last);
  }
  const heavyEngines = (byKind) =>
    [
      "docx-editor",
      "html-iframe",
      "pdf-document",
      "image-viewer",
      "pdf-page-canvas",
      "pdf-worker",
    ].reduce((n, kind) => n + (byKind[kind] ?? 0), 0);

  await s.boot("txt");
  await s.until("scratch editor painted", `!!document.querySelector('${ACTIVE} .cm-editor')`);
  const kinds = new Map(); // tab path -> "heavy" | "light"
  kinds.set((await s.activeTabPath()) ?? "scratch", "light");
  const recent = [await s.activeTabPath()]; // most recent first
  const samples = [];
  let peakHeavy = 0;
  let peakUniformHeavy = 0;
  let previous = null;

  async function observe(path, label) {
    previous = recent[0] === path ? (recent[1] ?? null) : recent[0];
    const index = recent.indexOf(path);
    if (index >= 0) recent.splice(index, 1);
    recent.unshift(path);
    const sample = await settledCensus();
    const uniform = new Set(recent.slice(0, LIVE_TAB_LIMIT));
    if (previous) uniform.add(previous);
    uniform.add(path);
    const uniformHeavy = [...uniform].filter((p) => kinds.get(p) === "heavy").length;
    peakUniformHeavy = Math.max(peakUniformHeavy, uniformHeavy);
    peakHeavy = Math.max(peakHeavy, sample.heavy);
    assert(
      sample.live <= LIVE_TAB_LIMIT,
      `${label}: live resources ${sample.live} exceed ${LIVE_TAB_LIMIT}`,
    );
    assert(
      sample.heavy <= LIVE_TAB_LIMIT,
      `${label}: heavy resources ${sample.heavy} exceed ${LIVE_TAB_LIMIT}`,
    );
    samples.push({ label, live: sample.live, heavy: sample.heavy, uniformHeavy });
  }

  // An HTML document opened from the sidebar contributes a real iframe runtime.
  await s.read(
    "tag the HTML sidebar row",
    `(() => { const row = [...document.querySelectorAll('aside [role="treeitem"]')].find((el) => /local-preview\\.html/.test(el.textContent)); row.setAttribute('data-qa-open', 'html'); return true; })()`,
  );
  await ui.click('[data-qa-open="html"]');
  await s.until(
    "HTML tab active with its iframe",
    `document.querySelector('${TAB}')?.dataset.vrTabPath.endsWith('local-preview.html') && !!document.querySelector('${ACTIVE} iframe')`,
  );
  const htmlPath = await s.activeTabPath();
  kinds.set(htmlPath, "heavy");
  await observe(htmlPath, "open html");
  const baseTabs = (await s.tabPaths()).length;

  for (let index = 0; index < 20; index += 1) {
    const heavy = index % 2 === 0;
    await ui.button("New", "aside");
    await ui.button(heavy ? "New DOCX" : "New Markdown");
    await s.until(
      `tab ${index + 2} active`,
      `document.querySelectorAll('[data-vr-tab-path]').length === ${baseTabs + index + 1} && !!document.querySelector('${ACTIVE} ${heavy ? ".paged-editor__pages" : ".ProseMirror"}')`,
    );
    const path = await s.activeTabPath();
    kinds.set(path, heavy ? "heavy" : "light");
    await observe(path, `open ${index + 1}`);
  }
  // Revisit older tabs: they remount on demand and the bound still holds.
  const paths = await s.tabPaths();
  for (const path of [paths[1], paths[2], paths[3], paths[4], paths[12]]) {
    await ui.click(`[data-vr-tab-path=${J(path)}]`);
    await s.until(
      "revisited tab active",
      `document.querySelector('${TAB}')?.dataset.vrTabPath === ${J(path)}`,
    );
    await observe(path, `revisit ${path}`);
  }
  const final = await settledCensus();
  assert(paths.length === 22, `expected 22 tabs, saw ${paths.length}`);
  assert(final.totals.acquired > final.live, "no resource was ever evicted and remounted");
  assert(
    final.totals.acquired - final.totals.released === final.live,
    "acquired minus released does not equal live resources: a closed pane leaked",
  );
  assert(
    heavyEngines(final.byKind) === final.heavy,
    "heavy census disagrees with per-kind engine counts",
  );
  assert(
    peakHeavy < peakUniformHeavy,
    `resource-weighted window held ${peakHeavy} heavy engines, uniform window would hold ${peakUniformHeavy}`,
  );
  return { status: "pass", tabs: paths.length, peakHeavy, peakUniformHeavy, final, samples };
}

const HTML_PATH = "D:\\ViewRight QA\\local-preview.html";

// HTML page draft: Save resolves the open block draft before writing even though the canonical
// page buffer is still clean; autosave leaves the draft open and unwritten.
export async function runHtmlDraftSave(cdp, navigate) {
  const s = session(cdp, navigate);
  const { ui } = s;
  const receipts = {};
  const child = `document.querySelector('iframe[title="HTML preview"]')?.contentDocument`;
  const toolbar = '[role="toolbar"][aria-label="HTML rich edit"]';
  async function openDraft(text) {
    await s.until(
      "HTML preview mounted",
      `!!document.querySelector('iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]')`,
    );
    if (
      await s.read(
        "interactive mode",
        `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
      )
    )
      await ui.click('button[role="switch"][aria-checked="true"]');
    await s.until(
      "safe preview painted",
      `(${child})?.body?.textContent.includes("rendered preview and source drawer")`,
    );
    await sleep(550);
    const point = await s.read(
      "paragraph point",
      `(() => { const f = document.querySelector('iframe[title="HTML preview"]'); const e = f.contentDocument.querySelector('main p'); e.scrollIntoView({block:'center',behavior:'instant'}); const a = f.getBoundingClientRect(), b = e.getBoundingClientRect(); return {x: a.left + b.left + 20, y: a.top + b.top + b.height / 2}; })()`,
    );
    await mouseDoubleClick(cdp, point.x, point.y);
    await s.until(
      "HTML rich editor open",
      `!!(${child})?.querySelector('.ProseMirror') && !!document.querySelector('${toolbar}')`,
    );
    await sleep(300);
    const caret = await s.read(
      "editor caret point",
      `(() => { const f = document.querySelector('iframe[title="HTML preview"]'); const e = f.contentDocument.querySelector('.ProseMirror'); e.focus(); const a = f.getBoundingClientRect(), b = e.getBoundingClientRect(); return {x: a.left + b.left + 10, y: a.top + b.top + b.height / 2}; })()`,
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
    await cdp.send("Input.insertText", { text });
    await s.until(
      "draft shows typed text",
      `(${child})?.querySelector('.ProseMirror')?.textContent === ${J(text)}`,
    );
  }

  await s.boot("html");
  const baseline = await s.disk(HTML_PATH);
  await openDraft("html-draft-saved");
  assert((await s.disk(HTML_PATH)) === baseline, "typing in the HTML draft wrote to disk");
  // Move keyboard focus out of the preview frame, as a user would, before the Save shortcut.
  await ui.click(TAB);
  await s.save();
  await s.until(
    "Save wrote the HTML draft",
    `window.__viewrightQaText.read(${J(HTML_PATH)})?.content.includes("html-draft-saved")`,
  );
  await s.until("rich edit closed after Save", `!document.querySelector('${toolbar}')`);
  const written = await s.disk(HTML_PATH);
  assert(
    written.includes("<h1>Local HTML preview</h1>") &&
      !written.includes("rendered preview and source drawer"),
    "HTML Save did not replace exactly the drafted block",
  );
  // Byte preservation: only the drafted paragraph's text changed; doctype, head, style, attribute
  // quoting, entities and every sibling block are byte-identical (replaces htmlMutationResolver.test.ts).
  const draftedText = "This page checks ViewRight's rendered preview and source drawer.";
  assert(baseline.includes(draftedText), "HTML fixture no longer holds the drafted paragraph text");
  assert(
    written === baseline.replace(draftedText, "html-draft-saved"),
    "HTML Save altered bytes outside the drafted text",
  );
  receipts.saveResolvesHtmlDraftWithCleanBuffer = true;

  // Lifecycle: close the saved tab, reopen it, and the saved bytes and edit are what comes back.
  await closeCleanAndReopen(s, HTML_PATH, "html");
  assert((await s.disk(HTML_PATH)) === written, "HTML reopen changed the saved bytes");
  await s.until(
    "reopened HTML shows the saved edit",
    `(document.querySelector('iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]')?.contentDocument?.body?.textContent ?? '').includes("html-draft-saved")`,
  );
  receipts.htmlSaveCloseReopen = true;

  await s.boot("html", { settings: AUTOSAVE_SETTINGS });
  await openDraft("html-draft-autosave");
  await sleep(3500);
  assert((await s.disk(HTML_PATH)) === baseline, "autosave committed the HTML draft");
  assert(
    (await s.read("draft still open", `(${child})?.querySelector('.ProseMirror')?.textContent`)) ===
      "html-draft-autosave",
    "autosave disturbed the HTML draft",
  );
  assert(
    (await s.toolbarState("HTML tab with draft")).includes("Unsaved edits"),
    "open HTML draft no longer counts as unsaved",
  );
  receipts.autosaveLeavesHtmlDraftOpen = true;

  return { status: "pass", receipts };
}
