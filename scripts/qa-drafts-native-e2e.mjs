import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Wave-2 lane W1 (drafts + saving, native boundary). Every journey installs the shared fake
// native host BEFORE the app boots, so quit requests, watcher events, setup replacement, write
// conflicts, deferred writes, PDF commits and file copies all arrive through the real shipped
// native code paths. Assertions are what a user observes (dialogs, tabs, editor text, status
// text) plus the bytes the native boundary received (`n.files`, `n.writes`, `n.byteWrites`).

const ACTIVE = '[data-vr-pane-state="active"]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';
const CODE_PREVIEW = `${ACTIVE} [data-vr-protected-preview="code-raw-fallback"]`;
const CODE_AREA = '[data-testid="md-code-content"]';
const DRAFT_STATUS = '[data-testid="markdown-block-draft-status"]';
const VIEW_ALERT = '[role="alertdialog"][aria-label="Unsaved block edit"]';
const QUIT_ALERT = '[role="alertdialog"][aria-label="Unsaved changes"]';
const STALE_REASON = "Block changed outside this editor.";
const DISK_STALE_REASON = "Source changed on disk while this block was open.";
const CLOSE_REQUESTED = "tauri://close-requested";
const J = JSON.stringify;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const A = "/test/a-notes.md";
const B = "/test/b-notes.md";
const TXT = "/test/plain.txt";
const PNG = "/test/pic.png";
const PDF = "/test/report.pdf";
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
// An indented code block is the protected raw-fallback block that opens a block draft editor
// (ordinary fenced code is a native code fence with no draft).
const mdDoc = (title) =>
  `# ${title}\n\nIntro paragraph for ${title}.\n\n    protected code\n      second line\n`;
const A_SOURCE = mdDoc("Alpha");
const B_SOURCE = mdDoc("Bravo");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// The shipped legal gate shows whenever a native window exists; accept it like a first-run user.
async function acceptLegalGate(cdp, ui) {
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
  await waitFor(cdp, "workspace mounted", `!!document.querySelector('[data-vr-content-plane]')`);
}

// Runs one scenario against a fresh fake native host and always uninstalls it afterwards, so
// scenarios never leak host state into each other.
async function withHost(cdp, navigate, config, scenario) {
  const ui = workflowActions(cdp);
  await evaluateJson(
    cdp,
    "reset browser state",
    `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} return true; })()`,
  );
  const host = await installNativeHost(cdp, config);
  try {
    if (config.qaPlatform) await host.launch(`?qaPlatform=${config.qaPlatform}`);
    else await navigate("empty");
    await acceptLegalGate(cdp, ui);
    await host.wait("quit/watch/setup listeners armed", `n.listening("prepare-setup")`);
    await sleep(300);
    return await scenario(host, ui);
  } catch (error) {
    const snapshot = await host
      .get(
        "({calls:n.calls.map(c=>c.cmd).slice(-30),unknown:n.unknown,writes:n.writes.map(w=>w.path),destroyed:n.destroyed})",
        "failure snapshot",
      )
      .catch(() => null);
    console.log(JSON.stringify({ event: "native_failure_snapshot", snapshot }));
    throw error;
  } finally {
    await host.dispose();
    await evaluateJson(
      cdp,
      "reset storage",
      `(localStorage.clear(), sessionStorage.clear(), true)`,
    ).catch(() => {});
    // Leave a clean QA page behind for the next journey in the same browser.
    await navigate("empty").catch(() => {});
  }
}

function tools(cdp, ui, host) {
  const read = (label, expression) => evaluateJson(cdp, label, expression);
  const until = (label, expression, timeout) => waitFor(cdp, label, expression, timeout);
  const tabSelector = (path) => `[data-vr-tab-path=${J(path)}]`;
  const selectedPath = `document.querySelector('${TAB}')?.dataset.vrTabPath`;
  const tabPaths = () =>
    read(
      "tab paths",
      `[...document.querySelectorAll('[data-vr-tab-path]')].map(e=>e.dataset.vrTabPath)`,
    );
  const bodyHas = (text) => `document.body.innerText.includes(${J(text)})`;
  async function open(path) {
    await host.get(`(n.dialogPath = ${J(path)}, true)`, "next dialog target");
    await ui.shortcut("o");
    await until(`${path} active`, `${selectedPath}===${J(path)}`);
  }
  async function switchTo(path) {
    await ui.click(tabSelector(path));
    await until(`${path} active`, `${selectedPath}===${J(path)}`);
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
  // Opens the code block editor on the active Markdown tab and types `text` into the draft.
  async function draft(text) {
    await hoverProtected();
    await ui.click(`${CODE_PREVIEW} button[title^="Edit"]`);
    await until("code draft editor open", `!!document.querySelector('${CODE_AREA}')`);
    await ui.replace(CODE_AREA, text);
    await until(
      "draft textarea shows typed text",
      `document.querySelector('${CODE_AREA}')?.value === ${J(text)}`,
    );
  }
  const draftValue = () =>
    read("draft text", `document.querySelector('${CODE_AREA}')?.value ?? null`);
  const draftStatus = () =>
    read("draft status", `document.querySelector('${DRAFT_STATUS}')?.textContent ?? null`);
  // An edit outside the open draft makes the draft's source revision stale.
  async function editOutsideDraft(text) {
    await until("heading editor mounted", `!!document.querySelector('${ACTIVE} .ProseMirror h1')`);
    const point = await read(
      "outside heading point",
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
  const hostFile = (path) => host.get(`n.files[${J(path)}] ?? null`, `file ${path}`);
  const writtenPaths = () => host.get(`n.writes.map(w=>w.path)`, "written paths");
  return {
    read,
    until,
    tabSelector,
    selectedPath,
    tabPaths,
    bodyHas,
    open,
    switchTo,
    draft,
    draftValue,
    draftStatus,
    editOutsideDraft,
    hostFile,
    writtenPaths,
  };
}

const docsConfig = (extra = {}) => ({
  files: { [A]: A_SOURCE, [B]: B_SOURCE },
  lastViews: { [A]: "preview", [B]: "preview" },
  initialPaths: [A],
  ...extra,
});

// Window close request with open block drafts. The quit dialog lists the affected documents;
// Cancel keeps everything; Save All resolves every draft in path order and only then closes the
// window; a failing draft stops the sequence without closing; Quit without saving discards the
// drafts and closes. A dirty image in a background tab is saved through its own exporter.
export async function runDraftQuitFlows(cdp, navigate) {
  const receipts = {};
  const closeRequest = (host) => host.emit(CLOSE_REQUESTED, null);

  // B carries an ordinary unsaved heading edit; A (first in path order) holds the open block
  // draft in the visible editor.
  async function plainEditInBThenDraftInA(t, { stale = false } = {}) {
    await t.until("first doc active", `${t.selectedPath}===${J(A)}`);
    await t.open(B);
    await t.until("second doc editor", `!!document.querySelector('${ACTIVE} .ProseMirror h1')`);
    await t.editOutsideDraft(" plain-bravo");
    await t.switchTo(A);
    await t.draft("alpha-draft-text");
    if (stale) await t.editOutsideDraft(" outside-edit");
  }

  // 1. Cancel, then Save All: both drafts reach disk in path order and the window closes last.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await plainEditInBThenDraftInA(t);
    await host.wait("window close listener armed", `n.listening(${J(CLOSE_REQUESTED)})`);
    await closeRequest(host);
    await t.until("quit dialog", `!!document.querySelector('${QUIT_ALERT}')`);
    const buttons = await t.read(
      "quit dialog buttons",
      `[...document.querySelectorAll('${QUIT_ALERT} button')].map(b=>b.textContent.trim())`,
    );
    assert(
      J(buttons) === J(["Cancel", "Quit without saving", "Save All"]),
      `quit dialog buttons were ${J(buttons)}`,
    );
    const names = await t.read(
      "quit dialog names",
      `[...document.querySelectorAll('${QUIT_ALERT} li')].map(li=>li.textContent.trim())`,
    );
    assert(
      names.length === 2 &&
        names.some((n) => n.includes("a-notes")) &&
        names.some((n) => n.includes("b-notes")),
      `quit dialog listed ${J(names)}`,
    );
    receipts.quitDialogOffersSaveAll = true;

    await ui.button("Cancel", QUIT_ALERT);
    await t.until("quit dialog dismissed", `!document.querySelector('${QUIT_ALERT}')`);
    assert((await host.get("n.destroyed")) === 0, "Cancel closed the window");
    assert((await host.get("n.writes.length")) === 0, "Cancel wrote to disk");
    assert((await t.draftValue()) === "alpha-draft-text", "Cancel lost the draft");
    receipts.cancelKeepsWindowAndDrafts = true;

    await closeRequest(host);
    await t.until("quit dialog again", `!!document.querySelector('${QUIT_ALERT}')`);
    await ui.button("Save All", QUIT_ALERT);
    await host.wait("window closed after Save All", `n.destroyed===1`);
    assert(J(await t.writtenPaths()) === J([A, B]), `write order was ${J(await t.writtenPaths())}`);
    assert((await t.hostFile(A)).includes("alpha-draft-text"), "first draft not on disk");
    assert((await t.hostFile(B)).includes("plain-bravo"), "second document edit not on disk");
    const order = await host.get(
      `(() => { const idx = (f) => n.calls.map((c) => f(c)).lastIndexOf(true); return { lastWrite: idx((c) => c.cmd === "write_document"), destroy: idx((c) => c.cmd === "plugin:window|destroy") }; })()`,
      "write and destroy order",
    );
    assert(
      order.lastWrite >= 0 && order.destroy > order.lastWrite,
      `window closed before the last write: ${J(order)}`,
    );
    receipts.saveAllWritesEveryDraftThenQuits = true;
  });

  // 1b. The draft lives in a background tab: Save All still commits it through that tab's live
  // document and writes it before the window closes.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("first doc active", `${t.selectedPath}===${J(A)}`);
    await t.open(B);
    await t.until("second doc editor", `!!document.querySelector('${ACTIVE} .ProseMirror h1')`);
    await t.draft("bravo-background-draft");
    await t.switchTo(A);
    await t.editOutsideDraft(" plain-alpha");
    await host.wait("window close listener armed", `n.listening(${J(CLOSE_REQUESTED)})`);
    await closeRequest(host);
    await t.until("quit dialog", `!!document.querySelector('${QUIT_ALERT}')`);
    await ui.button("Save All", QUIT_ALERT);
    await host.wait("window closed after Save All", `n.destroyed===1`);
    assert(
      (await t.hostFile(B)).includes("bravo-background-draft"),
      "background draft not on disk",
    );
    assert((await t.hostFile(A)).includes("plain-alpha"), "foreground edit not on disk");
    receipts.saveAllCommitsBackgroundDraft = true;
  });

  // 2. A failing draft stops Save All: nothing is written for later documents and no quit.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await plainEditInBThenDraftInA(t, { stale: true });
    await host.wait("window close listener armed", `n.listening(${J(CLOSE_REQUESTED)})`);
    await closeRequest(host);
    await t.until("quit dialog", `!!document.querySelector('${QUIT_ALERT}')`);
    await ui.button("Save All", QUIT_ALERT);
    await t.until("quit cancelled notice", t.bodyHas("Quit cancelled — could not save a-notes.md"));
    await sleep(600);
    assert((await host.get("n.destroyed")) === 0, "failed Save All still closed the window");
    assert((await host.get("n.writes.length")) === 0, "failed Save All wrote documents");
    assert((await t.hostFile(B)) === B_SOURCE, "later document was written after a failure");
    assert(
      (await t.tabPaths()).includes(A) && (await t.tabPaths()).includes(B),
      "failed Save All closed a tab",
    );
    assert((await t.draftValue()) === "alpha-draft-text", "failed Save All lost the draft text");
    assert(
      (await t.draftStatus()) === STALE_REASON,
      `failure reason was ${J(await t.draftStatus())}`,
    );
    receipts.saveAllStopsOnFirstFailure = true;
  });

  // 3. Quit without saving: drafts are dropped, nothing is written, the window closes.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await plainEditInBThenDraftInA(t);
    await host.wait("window close listener armed", `n.listening(${J(CLOSE_REQUESTED)})`);
    await closeRequest(host);
    await t.until("quit dialog", `!!document.querySelector('${QUIT_ALERT}')`);
    await ui.button("Quit without saving", QUIT_ALERT);
    await host.wait("window closed", `n.destroyed===1`);
    assert((await host.get("n.writes.length")) === 0, "Quit without saving wrote documents");
    assert(
      (await t.hostFile(A)) === A_SOURCE && (await t.hostFile(B)) === B_SOURCE,
      "Quit without saving changed disk",
    );
    receipts.quitWithoutSavingDiscards = true;
  });

  // 4. A dirty image in a background tab is exported through its own path-owned exporter.
  await withHost(
    cdp,
    navigate,
    {
      files: { [A]: A_SOURCE, [PNG]: "" },
      binaries: { [PNG]: `data:image/png;base64,${TINY_PNG}` },
      lastViews: { [A]: "preview" },
      initialPaths: [PNG],
    },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      await t.until("image tab active", `${t.selectedPath}===${J(PNG)}`);
      await t.until(
        "image decoded",
        `document.querySelector('[data-rk-image-printable]')?.naturalWidth>0`,
      );
      await ui.click('button[title="Rotate right"]');
      await t.until(
        "image edit marks the tab dirty",
        `!!document.querySelector('${TAB} [data-vr-tab-dirty-indicator]')`,
      );
      await t.open(A);
      await t.draft("alpha-with-image-draft");
      assert((await host.get("n.byteWrites.length")) === 0, "rotating wrote before Save");
      await host.wait("window close listener armed", `n.listening(${J(CLOSE_REQUESTED)})`);
      await closeRequest(host);
      await t.until("quit dialog", `!!document.querySelector('${QUIT_ALERT}')`);
      await ui.button("Save All", QUIT_ALERT);
      await host.wait("window closed after Save All", `n.destroyed===1`);
      const written = await host.get(
        `n.byteWrites.map(w=>({path:w.path,b64:w.base64.slice(0,16)}))`,
        "byte writes",
      );
      assert(written.length === 1 && written[0].path === PNG, `byte writes were ${J(written)}`);
      assert(
        Buffer.from(written[0].b64, "base64").subarray(1, 4).toString() === "PNG",
        "background image export is not a PNG",
      );
      assert((await t.hostFile(A)).includes("alpha-with-image-draft"), "markdown draft not saved");
      receipts.backgroundImageSavedThroughItsExporter = true;
    },
  );
  return { status: "pass", receipts };
}

const SHOW_SOURCE = 'button[aria-label="Show raw Markdown source"]';

// Native interruptions while a block draft is open: an external file change (watcher event)
// marks the draft stale without losing its text, and setup replacement (installer handoff)
// commits every draft into the recovery snapshot or refuses to proceed when a draft cannot be
// committed.
export async function runDraftNativeInterrupts(cdp, navigate) {
  const receipts = {};
  const EXTERNAL = `${A_SOURCE}\nExternal line.\n`;

  // 1. Watcher event: draft text kept, stale reason shown, external bytes never overwritten.
  await withHost(cdp, navigate, docsConfig({ commands: SHA_COMMANDS }), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("first doc active", `${t.selectedPath}===${J(A)}`);
    await t.draft("alpha-watch-draft");
    await host.wait("file watcher armed", `n.listening("file-changed")`);
    await host.get(`(n.writeDisk(${J(A)}, ${J(EXTERNAL)}), true)`, "external change on disk");
    await host.emit("file-changed", A);
    await t.until(
      "draft marked stale by the disk change",
      `document.querySelector('${DRAFT_STATUS}')?.textContent===${J(DISK_STALE_REASON)}`,
    );
    // The user adopts the new disk content; the open draft keeps its text and stays stale.
    await t.until("conflict prompt", CONFLICT);
    await ui.button("Reload from disk", '[role="alertdialog"]');
    await t.until("prompt dismissed", `!(${CONFLICT})`);
    await t.until(
      "reloaded document shows the external change",
      `document.body.innerText.includes("External line.")`,
    );
    assert((await t.draftValue()) === "alpha-watch-draft", "stale draft lost its text");
    assert((await t.draftStatus()) === DISK_STALE_REASON, "reload cleared the stale reason");
    // Editing a stale draft keeps it stale.
    await ui.replace(CODE_AREA, "alpha-watch-draft-edited");
    await t.until(
      "edited stale draft text",
      `document.querySelector('${CODE_AREA}')?.value==="alpha-watch-draft-edited"`,
    );
    assert((await t.draftStatus()) === DISK_STALE_REASON, "editing cleared the stale reason");
    // Done is blocked: the view change offers Done, which fails and keeps the view.
    await ui.click(SHOW_SOURCE);
    await t.until("view chooser", `!!document.querySelector('${VIEW_ALERT}')`);
    await ui.button("Done", VIEW_ALERT);
    await t.until(
      "Done failure reason",
      `!!document.querySelector('${VIEW_ALERT} [role="alert"]')`,
    );
    assert((await host.get("n.writes.length")) === 0, "blocked Done wrote to disk");
    assert((await t.hostFile(A)) === EXTERNAL, "external bytes were overwritten");
    assert(
      !(await t.read(
        "source",
        `!!document.querySelector('${ACTIVE} .cm-content')?.getBoundingClientRect().width`,
      )),
      "blocked Done changed the view",
    );
    await ui.button("Stay", VIEW_ALERT);
    assert((await t.draftValue()) === "alpha-watch-draft-edited", "Stay lost the stale draft");
    receipts.externalChangeMarksDraftStale = true;
  });

  // 2. Setup replacement with a committable draft: snapshot carries committed text, window closes.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("first doc active", `${t.selectedPath}===${J(A)}`);
    await t.draft("alpha-setup-draft");
    await host.emit("prepare-setup", null);
    await host.wait("recovery snapshot saved", `n.setupSaves.length===1`);
    const snapshot = JSON.parse(await host.get("n.setupSaves[0]"));
    assert(
      snapshot.documents.length === 1 && snapshot.documents[0].document.path === A,
      "snapshot document",
    );
    assert(snapshot.documents[0].document.content === A_SOURCE, "snapshot lost the on-disk base");
    assert(
      snapshot.documents[0].editedText.includes("alpha-setup-draft") &&
        !snapshot.documents[0].editedText.includes("protected code"),
      "snapshot edited text lacks the committed draft",
    );
    await host.wait("window closed for setup", `n.destroyed===1`);
    assert((await host.get("n.writes.length")) === 0, "setup preparation wrote to the document");
    assert(
      !(await t.read("no refusal", t.bodyHas("Setup could not preserve"))),
      "success showed a refusal",
    );
    receipts.setupSnapshotCarriesCommittedDraft = true;
  });

  // 3. Setup replacement with an uncommittable (stale) draft: refuses, keeps everything.
  await withHost(cdp, navigate, docsConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("first doc active", `${t.selectedPath}===${J(A)}`);
    await t.draft("alpha-stuck-draft");
    await t.editOutsideDraft(" outside-edit");
    await host.emit("prepare-setup", null);
    await t.until(
      "setup refusal visible",
      t.bodyHas("Setup could not preserve an open block edit."),
    );
    await sleep(500);
    assert((await host.get("n.setupSaves.length")) === 0, "refused setup still saved a snapshot");
    assert((await host.get("n.destroyed")) === 0, "refused setup closed the window");
    assert((await t.draftValue()) === "alpha-stuck-draft", "refused setup lost the draft");
    assert(
      (await t.draftStatus()) === STALE_REASON,
      `draft status was ${J(await t.draftStatus())}`,
    );
    receipts.setupRefusesWhenDraftCannotCommit = true;
  });

  // 4. HTML: a block draft is open on a page with no other unsaved edits when the file changes
  // on disk. The typed text is never discarded: the draft stays open and shows the stale marker.
  const PAGE = "/test/site/index.html";
  const PAGE_SOURCE = "<!doctype html><title>e</title><main><h1>home</h1><p>first words</p></main>";
  await withHost(
    cdp,
    navigate,
    { files: { [PAGE]: PAGE_SOURCE }, initialPaths: [PAGE] },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      const safe = `document.querySelector('${ACTIVE} iframe[title="HTML preview"]')`;
      await t.until(
        "HTML preview mounted",
        `!!document.querySelector('${ACTIVE} iframe[title="HTML preview"],${ACTIVE} iframe[title="Interactive HTML preview"]')`,
      );
      if (
        await t.read(
          "interactive mode",
          `!!document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]')`,
        )
      )
        await ui.click('button[role="switch"][aria-checked="true"]');
      await t.until(
        "safe preview painted",
        `${safe}?.contentDocument?.body?.textContent.includes("first words")`,
      );
      await host.wait("file watcher armed", `n.listening("file-changed")`);
      await sleep(600);
      const point = await t.read(
        "paragraph point",
        `(() => { const f = ${safe}; const e = f.contentDocument.querySelector('main p'); const a = f.getBoundingClientRect(), b = e.getBoundingClientRect(); return {x: a.left + b.left + 20, y: a.top + b.top + b.height / 2}; })()`,
      );
      await mouseDoubleClick(cdp, point.x, point.y);
      await t.until(
        "HTML block editor open",
        `!!${safe}?.contentDocument?.querySelector('.ProseMirror')`,
      );
      await sleep(300);
      const caret = await t.read(
        "editor caret point",
        `(() => { const f = ${safe}; const e = f.contentDocument.querySelector('.ProseMirror'); e.focus(); const a = f.getBoundingClientRect(), b = e.getBoundingClientRect(); return {x: a.left + b.left + 10, y: a.top + b.top + b.height / 2}; })()`,
      );
      await mouseClick(cdp, caret.x, caret.y);
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "a",
        code: "KeyA",
        commands: ["selectAll"],
        modifiers: process.platform === "darwin" ? 4 : 2,
      });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
      await cdp.send("Input.insertText", { text: "html-draft-text" });
      await t.until(
        "HTML draft typed",
        `${safe}?.contentDocument?.querySelector('.ProseMirror')?.textContent === "html-draft-text"`,
      );
      await host.get(
        `(n.writeDisk(${J(PAGE)}, ${J(`${PAGE_SOURCE}\n<!-- external -->`)}), true)`,
        "external HTML change on disk",
      );
      await host.emit("file-changed", PAGE);
      await t.until(
        "HTML draft marked stale by the disk change",
        `!!document.querySelector('${ACTIVE} [data-testid="html-block-draft-status"]')?.textContent.trim()`,
      );
      await sleep(800);
      assert(
        (await t.read(
          "HTML draft text",
          `${safe}?.contentDocument?.querySelector('.ProseMirror')?.textContent ?? null`,
        )) === "html-draft-text",
        "stale HTML draft lost its typed text",
      );
      assert((await host.get("n.writes.length")) === 0, "HTML disk change wrote to disk");
      receipts.htmlDiskChangeKeepsDraftAndMarksStale = true;
    },
  );
  return { status: "pass", receipts };
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const QA_PDF_URL = readFileSync(resolve(ROOT, "src/state/browserQa.ts"), "utf8").match(
  /"(data:application\/pdf;base64,[A-Za-z0-9+/=]+)"/,
)[1];
// RC4-128 test fixture: user password `viewright-qa`, owner password `viewright-qa-owner`.
const LOCKED_PDF_URL = `data:application/pdf;base64,${readFileSync(
  resolve(ROOT, "scripts/fixtures/password-rc4.pdf"),
).toString("base64")}`;
const DIRTY = `!!document.querySelector('${TAB} [data-vr-tab-dirty-indicator]')`;
const CONFLICT = `!!document.querySelector('[role="alertdialog"][aria-label="File changed on disk"]')`;
const EDITOR_TEXT = `document.querySelector('${ACTIVE} .cm-content')?.textContent`;

// Backend contract: an in-place write carrying the revision the editor read is refused when the
// file changed since.
const SHA_COMMANDS = {
  write_document:
    "(args, host, next) => { if (args.expectedSourceSha256 && args.expectedSourceSha256 !== host.sha(args.path)) throw { code: 'write_conflict', message: 'write conflict: file changed on disk before save' }; return next(args); }",
};

const CONFLICT_COMMANDS = {
  write_document:
    "(args, host, next) => { if (host.forceConflict) throw { code: 'write_conflict', message: 'write conflict: file changed on disk before save' }; return next(args); }",
};

// Native write boundary: a backend write conflict opens the existing conflict prompt instead of an
// error; saves in flight (text, DOCX, HTML) own their path so a watcher echo arriving mid-save is
// never mistaken for an external change; the self-save mark expires so a later real external
// change is honoured again.
export async function runDraftNativeWriteRaces(cdp, navigate) {
  const receipts = {};
  const reads = (host) => host.count("read_document");
  const settle = (label) => waitForAnimationFrames(cdp, label, 30);

  // 1. Write conflict.
  await withHost(
    cdp,
    navigate,
    { files: { [TXT]: "plain disk" }, initialPaths: [TXT], commands: CONFLICT_COMMANDS },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      await t.until("text opened", `${EDITOR_TEXT}==="plain disk"`);
      await host.wait("file watcher armed", `n.listening("file-changed")`);
      await ui.replace(`${ACTIVE} .cm-content`, "conflicting edit");
      await t.until("edit marks the tab dirty", `${EDITOR_TEXT}==="conflicting edit"&&${DIRTY}`);
      await host.get(`(n.forceConflict = true, true)`, "arm write conflict");
      await ui.shortcut("s");
      await t.until("conflict prompt", CONFLICT);
      assert(
        !(await t.read("no error banner", t.bodyHas("write conflict"))),
        "conflict was shown as an error",
      );
      assert((await host.get("n.writes.length")) === 0, "conflicting save wrote");
      assert((await t.hostFile(TXT)) === "plain disk", "disk changed by a refused save");
      assert(await t.read("still dirty", DIRTY), "refused save cleared the dirty marker");
      await ui.button("Keep my changes", '[role="alertdialog"]');
      await t.until("prompt dismissed", `!(${CONFLICT})`);
      // The refused save left no own-save mark: a real external change is still reported.
      await host.get(
        `(n.writeDisk(${J(TXT)}, "someone else wrote this"), true)`,
        "external change",
      );
      await host.emit("file-changed", TXT);
      await t.until("external change prompts again", CONFLICT);
      await ui.button("Keep my changes", '[role="alertdialog"]');
      await t.until("prompt dismissed again", `!(${CONFLICT})`);
      await host.get(`(n.forceConflict = false, true)`, "disarm write conflict");
      await ui.shortcut("s");
      await t.until(
        "save lands once the conflict is gone",
        `window.__nativeHost.files[${J(TXT)}]==="conflicting edit"&&!(${DIRTY})`,
      );
      receipts.writeConflictOpensPrompt = true;
    },
  );

  // 2. Text save in flight across write and fingerprint refresh, then the self-save TTL.
  await withHost(
    cdp,
    navigate,
    { files: { [TXT]: "plain disk" }, initialPaths: [TXT] },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      await t.until("text opened", `${EDITOR_TEXT}==="plain disk"`);
      await host.wait("file watcher armed", `n.listening("file-changed")`);
      await ui.replace(`${ACTIVE} .cm-content`, "pending save text");
      await t.until("edit marks the tab dirty", `${EDITOR_TEXT}==="pending save text"&&${DIRTY}`);
      const base = await reads(host);
      await host.gate("cmd:write_document");
      await ui.shortcut("s");
      await host.wait(
        "write in flight",
        `n.count("write_document")>=1&&n.waiting("cmd:write_document")>=1`,
      );
      // Window 1: the disk already looks different while the write is stalled.
      await host.get(`(n.touch(${J(TXT)}), true)`, "disk activity during write");
      await host.emit("file-changed", TXT);
      await settle("event during write settled");
      assert(!(await t.read("prompt", CONFLICT)), "event during the write prompted");
      assert((await reads(host)) === base, "event during the write reloaded the document");
      // Window 2: the write finished but the post-save fingerprint refresh is still pending.
      await host.gate("cmd:file_fingerprint");
      await host.release("cmd:write_document");
      await host.wait(
        "write landed",
        `n.files[${J(TXT)}]==="pending save text"&&n.waiting("cmd:file_fingerprint")>=1`,
      );
      await host.emit("file-changed", TXT);
      await settle("event after write settled");
      assert(!(await t.read("prompt", CONFLICT)), "event between write and fingerprint prompted");
      await host.release("cmd:file_fingerprint");
      await t.until("save completes clean", `!(${DIRTY})`);
      await settle("replayed event settled");
      assert(!(await t.read("prompt", CONFLICT)), "replayed own event prompted");
      assert((await reads(host)) === base, "own save echo reloaded the document");
      assert(
        (await t.read("text", EDITOR_TEXT)) === "pending save text",
        "own echo rewrote the editor",
      );
      receipts.pendingPathHeldAcrossDeferredWrite = true;

      // Self-save TTL: right after a save an event is ours; after the TTL a real change reloads.
      await ui.replace(`${ACTIVE} .cm-content`, "ttl save text");
      await t.until("second edit dirty", `${EDITOR_TEXT}==="ttl save text"&&${DIRTY}`);
      const writesBefore = await host.get("n.writes.length");
      await ui.shortcut("s");
      const elapsed = await evaluate(
        cdp,
        "external event right after own save",
        `new Promise((resolve, reject) => { const n = window.__nativeHost; const deadline = Date.now() + 8000; const tick = () => { if (n.writes.length > ${writesBefore}) { const t0 = n.calls.filter((c) => c.cmd === "write_document").pop().t; n.writeDisk(${J(TXT)}, "external while marked"); n.emit("file-changed", ${J(TXT)}); resolve(Math.round(performance.now()) - t0); } else if (Date.now() > deadline) reject(new Error("save never landed")); else setTimeout(tick, 2); }; tick(); })`,
      );
      assert(
        elapsed < 450,
        `own-save window already elapsed (${elapsed}ms); cannot judge the mark`,
      );
      await t.until("save finished clean", `!(${DIRTY})`);
      await settle("marked event settled");
      assert(
        (await t.read("text", EDITOR_TEXT)) === "ttl save text",
        "event inside the self-save window reloaded",
      );
      await sleep(900);
      await host.get(
        `(n.writeDisk(${J(TXT)}, "external after expiry"), true)`,
        "external after expiry",
      );
      await host.emit("file-changed", TXT);
      await t.until(
        "expired mark lets the real change reload",
        `${EDITOR_TEXT}==="external after expiry"`,
      );
      receipts.selfSaveMarkExpires = true;
    },
  );

  // 2b. Typing during a held text save: the save writes the text it was started with, the newer
  // typing stays in the edit buffer, the tab stays unsaved, and a second save writes both markers.
  await withHost(
    cdp,
    navigate,
    { files: { [TXT]: "plain disk" }, initialPaths: [TXT] },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      await t.until("text opened", `${EDITOR_TEXT}==="plain disk"`);
      await host.wait("file watcher armed", `n.listening("file-changed")`);
      await ui.replace(`${ACTIVE} .cm-content`, "typed-A");
      await t.until("marker A dirty", `${EDITOR_TEXT}==="typed-A"&&${DIRTY}`);
      await host.gate("cmd:write_document");
      await ui.shortcut("s");
      await host.wait(
        "write held in flight",
        `n.count("write_document")>=1&&n.waiting("cmd:write_document")>=1`,
      );
      // The save left the editor focused, so the next text lands at the caret after A.
      await t.until(
        "editor focused while write held",
        `!!document.activeElement?.closest('${ACTIVE} .cm-content')`,
      );
      await cdp.send("Input.insertText", { text: " typed-B" });
      await t.until("marker B typed during hold", `${EDITOR_TEXT}==="typed-A typed-B"`);
      await host.release("cmd:write_document");
      await host.wait("held write landed", `n.files[${J(TXT)}]==="typed-A"`);
      await settle("held save settled");
      const written = await host.get("n.writes.map((w) => w.content)", "written contents");
      assert(written.length === 1, `held save wrote ${written.length} times`);
      assert(
        written[0].includes("typed-A") && !written[0].includes("typed-B"),
        `held save received bytes ${J(written[0])}`,
      );
      assert(
        (await t.read("editor text", EDITOR_TEXT)) === "typed-A typed-B",
        "text typed during the save was replaced by the saved text",
      );
      assert(await t.read("still dirty", DIRTY), "save cleared the dirty marker over typed text");
      await ui.shortcut("s");
      await t.until(
        "second save lands clean",
        `window.__nativeHost.files[${J(TXT)}]==="typed-A typed-B"&&!(${DIRTY})`,
      );
      const second = await host.get("n.writes.map((w) => w.content)", "written contents");
      assert(second.length === 2, `expected 2 writes in total, saw ${second.length}`);
      assert(
        second[1].includes("typed-A") && second[1].includes("typed-B"),
        `second save received bytes ${J(second[1])}`,
      );
      receipts.typedDuringHeldTextSaveSurvives = true;
    },
  );

  // 3. HTML save activity: a page save in flight owns its path.
  const PAGE = "/test/page.html";
  await withHost(
    cdp,
    navigate,
    {
      files: { [PAGE]: "<!doctype html><title>t</title><p>page one</p>" },
      initialPaths: [PAGE],
    },
    async (host, ui) => {
      const t = tools(cdp, ui, host);
      await t.until("html ready", `!!document.querySelector('button[aria-label="Toggle source"]')`);
      await host.wait("file watcher armed", `n.listening("file-changed")`);
      if (!(await t.read("source open", `!!document.querySelector('${ACTIVE} .cm-content')`)))
        await ui.click('button[aria-label="Toggle source"]');
      await t.until("html source editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
      await ui.click(`${ACTIVE} .cm-content`);
      await cdp.send("Input.insertText", { text: "<!-- edit -->" });
      await t.until("html edit marks dirty", DIRTY);
      const base = await reads(host);
      await host.gate("cmd:write_document");
      await ui.shortcut("s");
      await host.wait(
        "html write in flight",
        `n.count("write_document")>=1&&n.waiting("cmd:write_document")>=1`,
      );
      await host.get(`(n.touch(${J(PAGE)}), true)`, "disk activity during html write");
      await host.emit("file-changed", PAGE);
      await settle("html event settled");
      assert(!(await t.read("prompt", CONFLICT)), "event during the HTML save prompted");
      assert((await reads(host)) === base, "event during the HTML save reloaded the page");
      await host.release("cmd:write_document");
      await t.until(
        "html saved clean",
        `window.__nativeHost.files[${J(PAGE)}].includes("<!-- edit -->")&&!(${DIRTY})`,
      );
      await settle("html replay settled");
      assert(!(await t.read("prompt", CONFLICT)), "replayed own HTML event prompted");
      assert((await reads(host)) === base, "own HTML save echo reloaded the page");
      receipts.htmlSaveActivityOwnsPath = true;
    },
  );

  // 4. DOCX persistence in flight owns its path.
  const DOCX = "/test/pending.docx";
  await withHost(cdp, navigate, { savePath: DOCX }, async (host, ui) => {
    const t = tools(cdp, ui, host);
    const typeDocx = async (text) => {
      await t.until("DOCX painted", `!!document.querySelector('${ACTIVE} .paged-editor__pages')`);
      await sleep(800);
      const point = await t.read(
        "DOCX page point",
        `(()=>{const r=document.querySelector('${ACTIVE} .paged-editor__pages').getBoundingClientRect();return {x:r.left+120,y:r.top+120}})()`,
      );
      await mouseClick(cdp, point.x, point.y);
      await cdp.send("Input.insertText", { text });
      await t.until("DOCX edit marks the tab dirty", DIRTY);
    };
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    await typeDocx("first docx words");
    await ui.shortcut("s");
    await host.wait("first docx write", `n.byteWrites.length>=1`, 15_000);
    await t.until("saved docx is the active tab", `${t.selectedPath}===${J(DOCX)}`);
    await t.until("saved docx clean", `!(${DIRTY})`);
    await sleep(1200);
    await host.wait("file watcher armed", `n.listening("file-changed")`);
    await typeDocx(" second docx words");
    const base = await reads(host);
    await host.gate("cmd:write_document_base64");
    await ui.shortcut("s");
    await host.wait(
      "docx write in flight",
      `n.count("write_document_base64")>=2&&n.waiting("cmd:write_document_base64")>=1`,
    );
    await host.get(`(n.touch(${J(DOCX)}), true)`, "disk activity during docx write");
    await host.emit("file-changed", DOCX);
    await settle("docx event settled");
    assert(!(await t.read("prompt", CONFLICT)), "event during the DOCX save prompted");
    assert((await reads(host)) === base, "event during the DOCX save reloaded the document");
    await host.release("cmd:write_document_base64");
    await host.wait("second docx write landed", `n.byteWrites.length===2`);
    await t.until("docx clean after save", `!(${DIRTY})`);
    await settle("docx replay settled");
    assert(!(await t.read("prompt", CONFLICT)), "replayed own DOCX event prompted");
    assert((await reads(host)) === base, "own DOCX save echo reloaded the document");
    receipts.docxPendingPathPublishedBeforePersist = true;
  });
  return { status: "pass", receipts };
}

const PDF_COMMANDS = {
  inspect_pdf_page:
    "(args) => ({ documentSha256: 'sha-' + args.path, page: args.page, mediaBox: [0, 0, 612, 792], cropBox: [0, 0, 612, 792], rotation: 0, islands: [] })",
  list_pdf_fonts: "() => []",
  copy_document:
    "(args, host) => { (host.copies ||= []).push(args); host.binaries[args.targetPath] = host.binaries[args.sourcePath]; host.touch(args.targetPath); return null; }",
  prepare_pdf_save:
    "(args, host) => { const req = args.request; let b64 = req.annotationPdfBase64; if (atob(b64).length <= 1) b64 = host.binaries[req.sourcePath].replace(/^data:[^,]*,/, ''); const arr = Array.from(atob(b64), (c) => c.charCodeAt(0)); (host.pdfPrepares ||= []).push({ annotationBytes: atob(req.annotationPdfBase64).length }); host.pdfTokens ||= {}; const token = 'save-' + (Object.keys(host.pdfTokens).length + 1); host.pdfTokens[token] = { sourcePath: req.sourcePath, b64 }; return { token, candidateSha256: 'sha-' + token, candidateBytes: arr, affectedPages: [], expectedText: [] }; }",
  commit_pdf_save:
    "(args, host) => { const rec = host.pdfTokens[args.token]; (host.pdfCommits ||= []).push({ token: args.token, targetPath: args.targetPath }); if (host.failPdfCommit) throw { code: 'write_failed', message: 'Disk is full' }; const target = args.targetPath || rec.sourcePath; host.binaries[target] = 'data:application/pdf;base64,' + rec.b64; host.touch(target); return { targetPath: target, documentSha256: 'sha-' + args.token }; }",
};

async function dirtyPdf(cdp, ui, t, text) {
  await t.until("PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
  await ui.click('[aria-label="Add text"]');
  await t.until(
    "PDF annotation layer ready",
    `document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width>40`,
  );
  const point = await t.read(
    "PDF placement",
    `(()=>{const r=document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect();return {x:r.left+80,y:r.top+260};})()`,
  );
  await mouseClick(cdp, point.x, point.y);
  await t.until(
    "PDF text draft",
    `!!document.querySelector('.freeTextEditor [contenteditable="true"]')`,
  );
  await cdp.send("Input.insertText", { text });
  await ui.click('[aria-label="Add text"]');
  await t.until("PDF annotation marks the tab dirty", DIRTY);
}

// PDF saving through the native boundary: Save As of a clean PDF copies the original bytes
// untouched and switches to the copy; a failed commit reports the error, never marks a clean PDF
// dirty, and keeps a dirty PDF dirty.
export async function runDraftNativePdfSaves(cdp, navigate) {
  const receipts = {};
  const COPY = "/test/report-copy.pdf";
  const pdfConfig = (extra = {}) => ({
    qaPlatform: "windows",
    files: { [PDF]: "" },
    binaries: { [PDF]: QA_PDF_URL },
    initialPaths: [PDF],
    commands: PDF_COMMANDS,
    expectedErrors: ["pdf-save", "Disk is full"],
    ...extra,
  });

  // 1. Clean Save As: the copy is committed from the untouched source (no annotation payload),
  // the tab swaps to the copy, and no PDF bytes are serialized through the byte writer.
  await withHost(cdp, navigate, pdfConfig({ savePath: COPY }), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
    await ui.shortcut("s", 10);
    await host.wait("copy committed", `(n.pdfCommits||[]).length===1`);
    const commits = await host.get("n.pdfCommits", "commits");
    assert(commits[0].targetPath === COPY, `commit target was ${J(commits)}`);
    const prepares = await host.get("n.pdfPrepares", "prepares");
    assert(prepares.length === 1 && prepares[0].annotationBytes <= 1, `prepare was ${J(prepares)}`);
    await t.until("copy is the active tab", `${t.selectedPath}===${J(COPY)}`);
    await t.until("copy painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
    assert((await host.get("n.byteWrites.length")) === 0, "clean Save As serialized bytes");
    assert(
      (await host.get("n.count('copy_document')")) === 0,
      "editable PDF used the native copy command",
    );
    assert(
      (await host.get(`n.binaries[${J(COPY)}]===n.binaries[${J(PDF)}]`)) === true,
      "copy bytes differ from the original",
    );
    assert(!(await t.read("dirty", DIRTY)), "copy opened dirty");
    receipts.cleanSaveAsCommitsSourceBytes = true;
  });

  // 2. Failed save on a clean PDF: error shown, tab stays clean.
  await withHost(cdp, navigate, pdfConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
    await host.get(`(n.failPdfCommit = true, true)`, "arm commit failure");
    await ui.shortcut("s");
    await t.until("clean save attempted", `(window.__nativeHost.pdfCommits||[]).length>=1`);
    await t.until("failure reported", t.bodyHas("Disk is full"));
    assert(!(await t.read("dirty", DIRTY)), "failed clean save marked the PDF dirty");
    receipts.failedCleanSaveStaysClean = true;
  });

  // 3. Failed save on a dirty PDF keeps it dirty; a later successful save clears it.
  await withHost(cdp, navigate, pdfConfig(), async (host, ui) => {
    const t = tools(cdp, ui, host);
    await dirtyPdf(cdp, ui, t, "unsaved pdf words");
    await host.get(`(n.failPdfCommit = true, true)`, "arm commit failure");
    await ui.shortcut("s");
    await t.until("dirty save attempted", `(window.__nativeHost.pdfCommits||[]).length>=1`);
    await t.until("failure reported", t.bodyHas("Disk is full"));
    assert(await t.read("dirty", DIRTY), "failed save cleared the dirty PDF");
    receipts.failedDirtySaveStaysDirty = true;
  });

  // 4. Encrypted PDF open: the password prompt shows before any page renders; a wrong password
  // keeps it open with the retry message; the right one closes it and paints page 1.
  const LOCKED = "/test/locked.pdf";
  const PROMPT = `document.querySelector('[role="dialog"][aria-label="Password required"]')`;
  const PROMPT_OPEN = `!!${PROMPT}`;
  const PROMPT_TEXT = `(${PROMPT}?.innerText||'')`;
  const NO_PAGE = `!(document.querySelector('[data-page="1"] canvas')?.width>0)`;
  const LOCKED_CONFIG = {
    qaPlatform: "windows",
    files: { [LOCKED]: "" },
    binaries: { [LOCKED]: LOCKED_PDF_URL },
    initialPaths: [LOCKED],
  };
  const typePassword = async (ui, password) => {
    await ui.click('[aria-label="PDF password"]');
    await cdp.send("Input.insertText", { text: password });
  };
  await withHost(cdp, navigate, LOCKED_CONFIG, async (host, ui) => {
    const t = tools(cdp, ui, host);
    await t.until("password prompt shown", PROMPT_OPEN);
    assert(
      (await t.read("first prompt text", PROMPT_TEXT)).includes("This PDF is password-protected."),
      "first prompt did not say the PDF is password-protected",
    );
    assert(await t.read("no page before unlock", NO_PAGE), "a locked PDF painted before unlock");

    await typePassword(ui, "viewright-wrong");
    await key(cdp, "Enter", "Enter", 13);
    await t.until(
      "wrong password retry message",
      `${PROMPT_TEXT}.includes("Incorrect password. Try again.")`,
    );
    assert(
      await t.read("prompt kept on wrong password", PROMPT_OPEN),
      "wrong password closed the prompt",
    );
    assert(
      await t.read("no page after wrong password", NO_PAGE),
      "a wrong password painted a page",
    );

    await typePassword(ui, "viewright-qa");
    await ui.button("Unlock", '[role="dialog"]');
    await t.until("prompt closed after unlock", `!${PROMPT_OPEN}`);
    await t.until(
      "locked PDF page 1 painted",
      `document.querySelector('[data-page="1"] canvas')?.width>0`,
    );
    receipts.encryptedPdfUnlocks = true;
  });

  // 5. Cancel: the prompt closes, the document never renders, and the tab shows the product's
  // cancelled-prompt error. Reopening the file prompts again.
  await withHost(cdp, navigate, LOCKED_CONFIG, async (host, ui) => {
    const t = tools(cdp, ui, host);
    const CANCELLED = `document.body.innerText.includes("PDF error: Password required to open this PDF.")`;
    await t.until("password prompt shown", PROMPT_OPEN);
    await ui.button("Cancel", '[role="dialog"]');
    await t.until("cancelled prompt error shown", CANCELLED);
    assert(!(await t.read("prompt after cancel", PROMPT_OPEN)), "cancel left the prompt open");
    assert(await t.read("no page after cancel", NO_PAGE), "a cancelled PDF painted a page");

    await ui.shortcut("w");
    await t.until(
      "cancelled tab closed",
      `!document.querySelector('[data-vr-tab-path=${J(LOCKED)}]')`,
    );
    await host.emit("open-file", LOCKED);
    await t.until("prompt shown again on reopen", PROMPT_OPEN);
    assert(await t.read("no page on reopen", NO_PAGE), "reopened locked PDF painted before unlock");
    receipts.encryptedPdfCancel = true;
  });
  return { status: "pass", receipts };
}
