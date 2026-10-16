import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, evaluateJson, waitFor } from "./qa-browser-functional-helpers.mjs";
import { installNativeHost } from "./qa-native-host.mjs";

// Launch / session-restore E2E journeys (lane W2-launch-session).
//
// The shared fake native host (qa-native-host.mjs) serves `initial_open_paths`, `load_session`,
// the session grant command and `read_document`, and the real app runs its shipped native launch
// path. Ordering is observed from what a user sees (tab strip order, which tab is selected, over
// time) and from what reaches the native layer (read order, saved session), with `gate` holding a
// native call so a startup race is observable.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL = JSON.parse(readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"));
const SETTINGS_KEY = "vr.settings.v1";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const q = (value) => JSON.stringify(value);
const TAB_PATHS = `[...document.querySelectorAll('[data-vr-tab-path]')].map(e=>e.dataset.vrTabPath)`;
const SELECTED = `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath ?? null`;
const RESTORING = `!!document.querySelector('[data-testid="restoring-session"]')`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const receipt = (extra = {}) => ({
  legalAcceptanceVersion: LEGAL.acceptanceVersion,
  legalAcceptedAt: "2026-07-17T09:00:00.000Z",
  legalEligibilityBasis: "individual",
  legalMaterialSha256: LEGAL.materialSha256,
  ...extra,
});

// Every tab-strip order and every selected tab the user sees, from before the app mounts.
const TAB_LOG_SCRIPT = `(()=>{
  const log = (window.__qaLaunchLog = { orders: [], actives: [] });
  const sample = () => {
    const tabs = [...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath);
    const active = document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath ?? null;
    if (tabs.join('|') !== (log.orders.at(-1) ?? []).join('|')) log.orders.push(tabs);
    if (active !== null && active !== (log.actives.at(-1) ?? null)) log.actives.push(active);
  };
  new MutationObserver(sample).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
})();`;

const delayCommand = (delays) =>
  `async (args, host, next) => { const d = ${q(delays)}[args.path] || 0; if (d) await new Promise((r) => setTimeout(r, d)); return next(args); }`;

/** Fresh app launch against a fake native host; `body(native)` runs while it is installed. */
async function withLaunch(cdp, navigate, config, options, body) {
  await navigate("txt");
  // The page persists its session once restore hydrates, which can land after navigation returns;
  // wait for that write so the clear below cannot be overtaken by it.
  await waitFor(
    cdp,
    "previous page session persisted",
    `localStorage.getItem("vr.session.open") !== null`,
    5_000,
  ).catch(() => {});
  // Start from empty storage: a previous journey's saved session would otherwise be restored.
  await evaluate(
    cdp,
    "clear storage before launch",
    "localStorage.clear(); sessionStorage.clear()",
  );
  const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: TAB_LOG_SCRIPT,
  });
  const native = await installNativeHost(cdp, {
    gateFrames: true,
    autoAcceptDialogs: true,
    // Browser-level notification from the tab strip settling while tabs stream in; benign, rare.
    expectedErrors: ["ResizeObserver loop completed with undelivered notifications"],
    ...config,
    localStorage: { [SETTINGS_KEY]: receipt(options.settings) },
  });
  try {
    await native.launch("", options.storage);
    return await body(native);
  } finally {
    await native.dispose();
    await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier }).catch(() => {});
    await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()").catch(
      () => {},
    );
    await navigate("txt");
  }
}

const tabs = (cdp) => evaluateJson(cdp, "tab paths", TAB_PATHS);
const selected = (cdp) => evaluateJson(cdp, "selected tab", SELECTED);
const log = (cdp) => evaluateJson(cdp, "tab log", "window.__qaLaunchLog");
const reads = (native) => native.get("n.order.filter(o=>o.startsWith('read:')).map(o=>o.slice(5))");

/** The launch flow finished: all expected tabs shown, restore indicator gone, state quiescent. */
async function settled(cdp, count) {
  await waitFor(cdp, `${count} tabs shown`, `(${TAB_PATHS}).length===${count}`);
  await waitFor(cdp, "restore indicator gone", `!(${RESTORING})`);
  await sleep(400);
}

/** A tab already shown never moves: each recorded order only adds tabs. */
function assertNoReorder(orders, label) {
  for (let i = 1; i < orders.length; i += 1) {
    const shown = new Set(orders[i - 1]);
    const kept = orders[i].filter((path) => shown.has(path));
    assert(
      same(kept, orders[i - 1]),
      `${label}: reordered ${JSON.stringify(orders[i - 1])} -> ${JSON.stringify(orders[i])}`,
    );
  }
}

const file = (name) => `/qa/launch/${name}.md`;
const files = (...names) =>
  Object.fromEntries(names.map((n) => [file(n), `# ${n}\n\nbody ${n}\n`]));

// An OS open-file event opens the document exactly once: one tab, one read, active; a repeat of an
// already-open document focuses it instead of adding a second tab.
export async function runOpenFileEventOnce(cdp, navigate) {
  const out = {};
  const [a, b] = [file("first"), file("second")];
  await withLaunch(cdp, navigate, { files: files("first", "second", "r1", "r2", "r3", "r4") }, {}, async (native) => {
    await native.wait("open-file listener armed", `n.listening("open-file")`);
    await waitFor(cdp, "workspace mounted", `!!document.querySelector('[data-vr-content-plane]')`);
    await settled(cdp, 0);
    await native.emit("open-file", a);
    await waitFor(cdp, "first opened active", `${SELECTED}===${q(a)}`);
    await sleep(400);
    assert(same(await tabs(cdp), [a]), `one tab expected: ${await tabs(cdp)}`);
    assert(same(await reads(native), [a]), `one read expected: ${await reads(native)}`);
    await native.emit("open-file", b);
    await waitFor(cdp, "second opened active", `${SELECTED}===${q(b)}`);
    await sleep(400);
    assert(same(await tabs(cdp), [a, b]), `two tabs expected: ${await tabs(cdp)}`);
    assert(
      (await reads(native)).filter((p) => p === b).length === 1,
      `second read once: ${await reads(native)}`,
    );
    await native.emit("open-file", a);
    await waitFor(cdp, "repeat focuses existing", `${SELECTED}===${q(a)}`);
    await sleep(400);
    assert(same(await tabs(cdp), [a, b]), `repeat added a tab: ${await tabs(cdp)}`);
    out.tabs = await tabs(cdp);

    // A burst of OS open events delivered in one task opens every document, one read at a time,
    // in delivery order.
    const burst = ["r1", "r2", "r3", "r4"].map(file);
    await native.get(`(${JSON.stringify(burst)}.forEach((p) => n.emit("open-file", p)), true)`);
    await waitFor(cdp, "burst fully opened", `${SELECTED}===${q(burst[3])}`);
    await sleep(400);
    assert(same(await tabs(cdp), [a, b, ...burst]), `burst tabs: ${await tabs(cdp)}`);
    assert(
      same((await reads(native)).filter((p) => burst.includes(p)), burst),
      `burst reads out of order: ${await reads(native)}`,
    );
    out.burst = burst;
  });
  return out;
}

// Nothing launched: the saved-active tab is read and shown first (never another tab flashing
// active), the rest follow in saved order however their reads finish.
export async function runSessionRestoreActiveFirst(cdp, navigate) {
  const [a, b, c, d] = ["a", "b", "c", "d"].map(file);
  const saved = [
    [a, false],
    [b, true],
    [c, false],
    [d, false],
  ];
  const out = {};
  await withLaunch(
    cdp,
    navigate,
    {
      files: files("a", "b", "c", "d"),
      session: saved,
      commands: { read_document: delayCommand({ [a]: 60, [c]: 5, [d]: 30 }) },
    },
    {},
    async (native) => {
      await settled(cdp, 4);
      const order = await reads(native);
      assert(order[0] === b, `saved-active read first, got ${order}`);
      const seen = await log(cdp);
      assert(same(seen.actives, [b]), `only the saved-active tab may activate: ${seen.actives}`);
      assert(same(await tabs(cdp), [a, b, c, d]), `final order ${await tabs(cdp)}`);
      assertNoReorder(seen.orders, "session restore");
      assert((await selected(cdp)) === b, "saved-active tab lost selection");
      out.reads = order;
      out.orders = seen.orders;
    },
  );
  return out;
}

// A launched file is opened and activated before any session tab, stays where it first appeared
// (behind untitled buffers, ahead of the restored files) however the restored reads finish, and is
// saved with the session as the active tab. A saved copy of the launched file is not opened twice.
export async function runLaunchBeforeSession(cdp, navigate) {
  const [n, a, b, c, d, e] = ["new", "a", "b", "c", "d", "e"].map(file);
  const out = {};
  await withLaunch(
    cdp,
    navigate,
    {
      files: files("new", "a", "b", "c", "d", "e"),
      initialPaths: [n],
      session: [
        [a, false],
        [b, true],
        [c, false],
        [d, false],
        [e, false],
      ],
      commands: { read_document: delayCommand({ [a]: 60, [c]: 10, [d]: 40 }) },
    },
    { storage: { "vr.session.open": JSON.stringify(["untitled:1"]) } },
    async (native) => {
      await settled(cdp, 7);
      assert((await reads(native))[0] === n, `launched file read first: ${await reads(native)}`);
      const seen = await log(cdp);
      assert(
        seen.actives.filter((p) => p === n).length === 1 && !seen.actives.includes(b),
        `launched file must be the only activation: ${seen.actives}`,
      );
      assert(same(await tabs(cdp), ["untitled:1", n, a, b, c, d, e]), `${await tabs(cdp)}`);
      for (const order of seen.orders.filter((o) => o.includes(n)))
        assert(order.indexOf(n) === 1, `launched tab moved: ${JSON.stringify(order)}`);
      assertNoReorder(seen.orders, "launch plus session");
      const saved = await native.get("n.sessionSaves.at(-1)");
      assert(
        same(saved, [
          [n, true],
          [a, false],
          [b, false],
          [c, false],
          [d, false],
          [e, false],
        ]),
        `saved session ${JSON.stringify(saved)}`,
      );
      out.orders = seen.orders.at(-1);
    },
  );

  // The launched file was also in the saved session: opened once, kept at the front.
  await withLaunch(
    cdp,
    navigate,
    {
      files: files("a", "b", "c", "d"),
      initialPaths: [c],
      session: [
        [a, true],
        [b, false],
        [c, false],
        [d, false],
      ],
      commands: { read_document: delayCommand({ [a]: 40, [b]: 20 }) },
    },
    {},
    async (native) => {
      await settled(cdp, 4);
      assert(
        (await reads(native)).filter((p) => p === c).length === 1,
        `launched+saved file read more than once: ${await reads(native)}`,
      );
      const seen = await log(cdp);
      assert((await selected(cdp)) === c, "launched file lost activation");
      assert(same(await tabs(cdp), [c, a, b, d]), `order ${await tabs(cdp)}`);
      for (const order of seen.orders.filter((o) => o.includes(c)))
        assert(order.indexOf(c) === 0, `launched tab moved: ${JSON.stringify(order)}`);
      assertNoReorder(seen.orders, "saved launch file");
      out.savedLaunch = await tabs(cdp);
    },
  );
  return out;
}

// Several launched files: the first owns activation, the rest open behind it in launch order.
export async function runLaunchSeveralFiles(cdp, navigate) {
  const [one, two, three] = ["one", "two", "three"].map(file);
  const out = {};
  await withLaunch(
    cdp,
    navigate,
    { files: files("one", "two", "three"), initialPaths: [one, two, three] },
    {},
    async (native) => {
      await settled(cdp, 3);
      assert((await reads(native))[0] === one, "first launched path read first");
      const seen = await log(cdp);
      assert(same(seen.actives, [one]), `first launch is the only activation: ${seen.actives}`);
      assert(same(await tabs(cdp), [one, two, three]), `order ${await tabs(cdp)}`);
      assertNoReorder(seen.orders, "several launches");
      out.orders = seen.orders.at(-1);
    },
  );
  return out;
}

// Startup races, made observable by holding native calls: the launched file shows while the saved
// session is still loading (no session grant yet), and the session load starts without waiting for
// the launch-path handshake.
export async function runLaunchStartupRaces(cdp, navigate) {
  const [n, a] = [file("new"), file("a")];
  const out = {};
  await withLaunch(
    cdp,
    navigate,
    {
      files: files("new", "a"),
      initialPaths: [n],
      session: [[a, true]],
      gates: ["cmd:load_session"],
    },
    {},
    async (native) => {
      await waitFor(cdp, "launched file shown", `${SELECTED}===${q(n)}`);
      assert(
        (await native.get("n.count('grant_known_file_token')")) === 0,
        "a session grant ran before the session load returned",
      );
      assert(same(await tabs(cdp), [n]), `only launched tab expected: ${await tabs(cdp)}`);
      await native.get("(n.releaseSession(),true)");
      await settled(cdp, 2);
      assert(same(await tabs(cdp), [n, a]), `order ${await tabs(cdp)}`);
      assert((await selected(cdp)) === n, "late session restore displaced the launched file");
      out.whileLoading = [n, a];
    },
  );

  await withLaunch(
    cdp,
    navigate,
    {
      files: files("a"),
      initialPaths: [],
      session: [[a, true]],
      gates: ["cmd:initial_open_paths"],
    },
    {},
    async (native) => {
      await native.wait("session load started during handshake", `n.count('load_session')>=1`);
      assert((await native.get("n.waiting('cmd:initial_open_paths')")) >= 1, "handshake not held");
      assert((await tabs(cdp)).length === 0, "no tab expected while the handshake is held");
      await native.get("(n.release('cmd:initial_open_paths'),true)");
      await settled(cdp, 1);
      assert((await native.get("n.count('load_session')")) === 1, "session loaded more than once");
      assert((await selected(cdp)) === a, "saved-active tab not restored");
      out.handshake = true;
    },
  );
  return out;
}

// Session restore switched off: the session is never read and never restored, but a launched file
// still opens and owns activation.
export async function runLaunchWithRestoreOff(cdp, navigate) {
  const [n, a] = [file("new"), file("a")];
  const out = {};
  await withLaunch(
    cdp,
    navigate,
    { files: files("new", "a"), initialPaths: [n], session: [[a, true]] },
    { settings: { restoreSession: false } },
    async (native) => {
      await settled(cdp, 1);
      assert((await selected(cdp)) === n, "launched file not active with restore off");
      assert(
        (await native.get("n.count('load_session')")) === 0,
        "session loaded with restore off",
      );
      assert(same(await tabs(cdp), [n]), `saved tab restored: ${await tabs(cdp)}`);
      out.tabs = await tabs(cdp);
    },
  );
  return out;
}
