import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate,
  evaluateJson,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { installNativeHost, LIST_DIR_ANSWER_SOURCE } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Sidebar, explorer, window-control and macOS menu-bar outcomes that need the native boundary.
// Runs the real shipped native code paths against the shared fake host (recents, pins, explorer
// listings, SQLite settings mirror, window commands, menu events). Replaces the native-only cases of
// Sidebar/Explorer/Toolbar/DocActionBar (ledger: lanes/W3-sidebar-native.md).

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL = JSON.parse(readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"));
const SETTINGS_KEY = "vr.settings.v1";
const RECEIPT = {
  legalAcceptanceVersion: LEGAL.acceptanceVersion,
  legalAcceptedAt: "2026-07-17T09:00:00.000Z",
  legalEligibilityBasis: "individual",
  legalMaterialSha256: LEGAL.materialSha256,
};
const TAB = "[data-vr-tab-path]";
const SELECTED_TAB = '[data-vr-tab-path][aria-selected="true"]';
const SEARCH_BUTTON = 'button[aria-label="Search documents"]';
const SEARCH_INPUT = 'input[aria-label="Document name"]';
const quote = JSON.stringify;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const attr = (name, value) => `[${name}=${quote(value)}]`;
const recentRow = (path) => attr("data-vr-recent-path", path);
const searchHit = (path) => attr("data-vr-document-search-path", path);
const searchNames = `[...document.querySelectorAll('[data-vr-document-search-results] button')].map((el) => el.querySelector('.vr-x-name')?.textContent.trim())`;
const sectionHeader = (label) =>
  `[...document.querySelectorAll('button.vr-x-sec-h')].find((b) => b.querySelector('.vr-x-sec-label')?.textContent === ${quote(label)})`;

// Pins and the settings mirror persist across a reload through localStorage, like the native DB.
const PINS = "qa.host.pins";
const MIRROR = "qa.host.mirror";
const COMMANDS = {
  settings_get: `(args) => { const m = JSON.parse(localStorage.getItem(${quote(MIRROR)}) || "{}"); return m[args.key] ?? null; }`,
  settings_set: `(args) => { const m = JSON.parse(localStorage.getItem(${quote(MIRROR)}) || "{}"); m[args.key] = args.value; localStorage.setItem(${quote(MIRROR)}, JSON.stringify(m)); return null; }`,
  list_pins: `() => { const pins = JSON.parse(localStorage.getItem(${quote(PINS)}) || "[]"); return [...pins.filter((p) => p.kind === "dir"), ...pins.filter((p) => p.kind === "file")]; }`,
  is_pinned_path: `(args) => JSON.parse(localStorage.getItem(${quote(PINS)}) || "[]").some((p) => p.path === args.path)`,
  toggle_pin: `(args) => { const pins = JSON.parse(localStorage.getItem(${quote(PINS)}) || "[]"); const i = pins.findIndex((p) => p.path === args.path); if (i >= 0) pins.splice(i, 1); else pins.push({ path: args.path, display_name: args.displayName, format: args.format, kind: "file" }); localStorage.setItem(${quote(PINS)}, JSON.stringify(pins)); return i < 0; }`,
  toggle_pin_dir: `(args) => { const pins = JSON.parse(localStorage.getItem(${quote(PINS)}) || "[]"); const i = pins.findIndex((p) => p.path === args.path); if (i >= 0) pins.splice(i, 1); else pins.push({ path: args.path, display_name: args.displayName, format: "dir", kind: "dir" }); localStorage.setItem(${quote(PINS)}, JSON.stringify(pins)); return i < 0; }`,
};
// Clear recent files empties the recents table; the flag keeps it empty across a reload, like pins.
const RECENTS_CLEARED = "qa.host.recentsCleared";
const RECENT_COMMANDS = {
  clear_recent: `() => { localStorage.setItem(${quote(RECENTS_CLEARED)}, "1"); return null; }`,
  list_recent: `(args, host, next) => (localStorage.getItem(${quote(RECENTS_CLEARED)}) === "1" ? [] : next(args))`,
};
const listDirSource = (dirs) =>
  `(args, host) => { host.dirs ??= ${JSON.stringify(dirs)}; const d = host.dirs[args.dir]; if (d && d.__error) throw d.__error; return (${LIST_DIR_ANSWER_SOURCE})(d, args.keep); }`;

const row = (path, name, format, extra = {}) => ({
  path,
  display_name: name,
  format,
  opened_at: Math.floor(Date.now() / 1000) - 600,
  ...extra,
});
const fileEntry = (dir, name, kind = "md") => ({
  name,
  kind,
  modified: 1,
  size: 10,
  path: `${dir}/${name}`,
});
const LOCATIONS = [
  { id: "documents", label: "Documents", kind: "documents", dir: "/docs" },
  { id: "home", label: "Home", kind: "home", dir: "/home" },
];

/** Fresh fake native runtime for one journey; always leaves a clean QA page behind. */
async function withNative(cdp, navigate, config, url, body) {
  await navigate("txt");
  await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()");
  const dirs = config.dirs ?? {};
  const { dirs: _dirs, ...hostConfig } = config;
  const native = await installNativeHost(cdp, {
    gateFrames: true,
    autoAcceptDialogs: true,
    responses: { explorer_locations: LOCATIONS, ...(hostConfig.responses ?? {}) },
    ...hostConfig,
    commands: {
      ...COMMANDS,
      explorer_list_dir: listDirSource(dirs),
      ...(hostConfig.commands ?? {}),
    },
    localStorage: { [SETTINGS_KEY]: RECEIPT, ...(hostConfig.localStorage ?? {}) },
  });
  try {
    await native.launch(url);
    return await body(native);
  } finally {
    await native.dispose();
    await evaluate(cdp, "reset storage", "localStorage.clear(); sessionStorage.clear()").catch(
      () => {},
    );
    await navigate("txt");
  }
}

async function sidebarReady(cdp) {
  await waitFor(cdp, "sidebar mounted", "!!document.querySelector('[data-vr-sidebar-explorer]')");
  await waitForAnimationFrames(cdp, "sidebar paint", 3);
}

function toolkit(cdp) {
  const ui = workflowActions(cdp);
  const q = (label, expression) => evaluateJson(cdp, label, expression);
  const tabs = () =>
    q("tab paths", `[...document.querySelectorAll('${TAB}')].map((el) => el.dataset.vrTabPath)`);
  const selected = () =>
    q("selected tab", `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath ?? null`);
  const rightClick = async (selector) => {
    await waitFor(cdp, `present ${selector}`, `!!document.querySelector(${quote(selector)})`);
    const r = await q(
      `rect ${selector}`,
      `(() => { const el = document.querySelector(${quote(selector)}); el.scrollIntoView({block:'nearest'}); const r = el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`,
    );
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: r.x,
      y: r.y,
      button: "right",
      buttons: 2,
      clickCount: 1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: r.x,
      y: r.y,
      button: "right",
      buttons: 0,
      clickCount: 1,
    });
  };
  const menuItem = (name) =>
    `[...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] button')].find((b) => b.textContent.trim() === ${quote(name)})`;
  async function menuPick(selector, name) {
    await rightClick(selector);
    await waitFor(cdp, `menu item ${name}`, `!!(${menuItem(name)})`);
    await evaluate(cdp, `tag ${name}`, `(${menuItem(name)}).setAttribute('data-qa-pick','1')`);
    await ui.click('[data-qa-pick="1"]');
    await waitFor(cdp, "menu closed", `!document.querySelector('[role="menu"]')`);
  }
  const pinnedNames = () =>
    q(
      "pinned rows",
      `[...document.querySelectorAll('[role="tree"][aria-label="Pinned"] [role="treeitem"]')].map((el) => el.querySelector('.vr-x-name')?.textContent.trim() ?? el.getAttribute('aria-label'))`,
    );
  return { ui, q, tabs, selected, rightClick, menuPick, pinnedNames };
}

const DOCS_FILES = {
  "/docs": {
    entries: [
      { ...fileEntry("/docs", "Projects", "dir"), size: null },
      fileEntry("/docs", "notes.md"),
    ],
    truncated: false,
  },
  "/docs/Projects": { entries: [], truncated: false },
  "/home": { entries: [], truncated: false },
};

// Pinned section appears only while something is pinned, lists dirs first, survives a reload and
// keeps pinned files out of Recent with a single highlight.
export async function runSidebarPinned(cdp, navigate) {
  const receipts = {};
  const notes = "/docs/notes.md";
  const todo = "/home/todo.txt";
  await withNative(
    cdp,
    navigate,
    {
      recents: [row(notes, "notes.md", "md"), row(todo, "todo.txt", "txt")],
      files: { [notes]: "# Notes\n", [todo]: "todo\n" },
      dirs: DOCS_FILES,
      commands: RECENT_COMMANDS,
    },
    "",
    async (native) => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "recents rendered",
        `!!document.querySelector(${quote(recentRow(notes))})`,
      );

      // Empty pins: Recent and Locations exist, Pinned does not.
      assert(
        (
          await t.q(
            "sections",
            `[...document.querySelectorAll('button.vr-x-sec-h .vr-x-sec-label')].map((e) => e.textContent)`,
          )
        ).join() === "Recent,Locations",
        "Pinned section must be absent while nothing is pinned",
      );
      receipts.emptyPins = true;

      // Pin a Recent file and a Locations folder from their row menus.
      await t.menuPick(recentRow(notes), "Pin");
      await waitFor(cdp, "Pinned section appears", `!!(${sectionHeader("Pinned")})`);
      await waitFor(
        cdp,
        "pinned file leaves Recent",
        `!document.querySelector(${quote(recentRow(notes))})`,
      );
      await t.ui.click('#vr-x-sec-locations [data-vr-tree-path="/docs"]');
      await waitFor(
        cdp,
        "Locations tree lists Projects",
        `!!document.querySelector('${"#vr-x-sec-locations"} [data-vr-tree-path="/docs/Projects"]')`,
      );
      await t.menuPick('#vr-x-sec-locations [data-vr-tree-path="/docs/Projects"]', "Pin");
      await waitFor(
        cdp,
        "two pinned rows",
        `JSON.stringify(${'[...document.querySelectorAll(\'[role="tree"][aria-label="Pinned"] [role="treeitem"][data-vr-tree-path]\')].map((e) => e.dataset.vrTreePath)'}).includes('Projects')`,
      );
      const order = await t.q(
        "pinned order",
        `[...document.querySelectorAll('[role="tree"][aria-label="Pinned"] [data-vr-tree-path]')].map((e) => e.dataset.vrTreePath).filter((p) => p === '/docs/Projects' || p === '/docs/notes.md')`,
      );
      assert(
        order.join() === "/docs/Projects,/docs/notes.md",
        `Pinned lists folders before files: ${order}`,
      );
      assert(
        (await t.q(
          "count",
          `document.querySelector('#vr-x-sec-pinned')?.closest('.vr-x-sec')?.querySelector('.vr-x-sec-count')?.textContent`,
        )) === "2",
        "Pinned count badge",
      );
      assert(
        (
          await t.q(
            "sections",
            `[...document.querySelectorAll('button.vr-x-sec-h .vr-x-sec-label')].map((e) => e.textContent)`,
          )
        ).join() === "Pinned,Recent,Locations",
        "Pinned renders above Recent and Locations",
      );
      receipts.pinnedPopulated = order;

      // Open the pinned file: one highlight (Pinned), Recent keeps only the other file, the
      // Locations duplicate carries only the open-tab dot.
      await t.ui.click(`[role="tree"][aria-label="Pinned"] [data-vr-tree-path=${quote(notes)}]`);
      await waitFor(
        cdp,
        "pinned file opened",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(notes)}`,
      );
      await waitFor(
        cdp,
        "locations duplicate keeps open dot",
        `(() => { const d = document.querySelector('#vr-x-sec-locations [data-vr-tree-path=${quote(notes)}]'); return !!d && !!d.querySelector('.vr-x-open'); })()`,
      );
      const marks = await t.q(
        "marks",
        `(() => {
          const pinned = document.querySelector('[role="tree"][aria-label="Pinned"] [data-vr-tree-path=${quote(notes)}]');
          const dup = document.querySelector('#vr-x-sec-locations [data-vr-tree-path=${quote(notes)}]');
          return {
            pinnedSelected: pinned?.getAttribute('aria-selected'),
            dupSelected: dup?.getAttribute('aria-selected'),
            dupDot: !!dup?.querySelector('.vr-x-open'),
            recentNotes: !!document.querySelector(${quote(recentRow(notes))}),
            recentTodo: document.querySelector(${quote(recentRow(todo))})?.textContent.includes('todo.txt'),
          };
        })()`,
      );
      assert(
        marks.pinnedSelected === "true" &&
          marks.dupSelected === "false" &&
          marks.dupDot &&
          !marks.recentNotes &&
          marks.recentTodo,
        `Pinned wins the single highlight: ${JSON.stringify(marks)}`,
      );
      receipts.pinnedWins = marks;

      // Pins persist: reload shows the same Pinned section; unpinning everything removes it.
      await native.launch("");
      await sidebarReady(cdp);
      await waitFor(cdp, "Pinned after reload", `!!(${sectionHeader("Pinned")})`);
      assert((await t.pinnedNames()).length >= 2, "Pinned entries survive a reload");
      await t.menuPick(
        `[role="tree"][aria-label="Pinned"] [data-vr-tree-path=${quote(notes)}]`,
        "Unpin",
      );
      await t.menuPick(
        '[role="tree"][aria-label="Pinned"] [data-vr-tree-path="/docs/Projects"]',
        "Unpin",
      );
      await waitFor(cdp, "Pinned section gone when empty", `!(${sectionHeader("Pinned")})`);
      await waitFor(
        cdp,
        "file back in Recent",
        `!!document.querySelector(${quote(recentRow(notes))})`,
      );
      receipts.persistAndUnpin = true;

      // Clear recent files empties the Recent section now, and the cleared table survives a reload.
      await waitFor(
        cdp,
        "recent rows before clear",
        `document.querySelectorAll('#vr-x-sec-recent [data-vr-recent-path]').length > 0`,
      );
      await t.ui.button("Clear recent files", "#vr-x-sec-recent");
      await waitFor(
        cdp,
        "recent section empty after clear",
        `!document.querySelector('#vr-x-sec-recent [data-vr-recent-path]') && document.querySelector('#vr-x-sec-recent .vr-x-empty')?.textContent === 'No recent files'`,
      );
      await native.launch("");
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "recents stay cleared after reload",
        `!!document.querySelector('#vr-x-sec-recent .vr-x-empty') && !document.querySelector('#vr-x-sec-recent [data-vr-recent-path]')`,
      );
      receipts.clearRecent = true;
    },
  );
  return receipts;
}

// Search covers every recent (not just the five shown), deduplicates against pins and open tabs,
// activates an already-open file instead of opening a duplicate, and keeps same-named distinct
// files with opaque tokens apart.
export async function runSidebarSearchNative(cdp, navigate) {
  const receipts = {};
  const paths = Array.from({ length: 8 }, (_, i) => `/docs/notes-${i}.md`);
  await withNative(
    cdp,
    navigate,
    {
      recents: paths.map((p, i) => row(p, `notes-${i}.md`, "md")),
      initialPaths: [paths[7]],
      files: Object.fromEntries(paths.map((p) => [p, "# n\n"])),
      localStorage: {
        [PINS]: [{ path: paths[7], display_name: "notes-7.md", format: "md", kind: "file" }],
      },
    },
    "",
    async () => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "notes-7 open",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(paths[7])}`,
      );
      await waitFor(
        cdp,
        "recents listed",
        `!!document.querySelector(${quote(recentRow(paths[0]))})`,
      );
      assert(
        await t.q("hidden", `!document.querySelector(${quote(recentRow(paths[6]))})`),
        "notes-6 should be beyond the five visible recents",
      );
      await t.ui.click(SEARCH_BUTTON);
      await waitFor(cdp, "search input", `!!document.querySelector('${SEARCH_INPUT}')`);
      await t.ui.replace(SEARCH_INPUT, "notes-6");
      await waitFor(
        cdp,
        "hidden recent found by search",
        `JSON.stringify(${searchNames}) === '["notes-6.md"]'`,
      );
      receipts.searchesBeyondVisible = true;

      await t.ui.replace(SEARCH_INPUT, "notes-7");
      await waitFor(
        cdp,
        "pinned+recent+open dedupes to one hit",
        `JSON.stringify(${searchNames}) === '["notes-7.md"]'`,
      );
      const before = await t.tabs();
      await t.ui.click(searchHit(paths[7]));
      await waitFor(
        cdp,
        "open file stays active",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(paths[7])}`,
      );
      assert((await t.tabs()).length === before.length, "Search opened a duplicate tab");
      receipts.dedupeActivate = true;
    },
  );

  // Opaque recent tokens resolve to display paths: one open file is deduplicated by its path while
  // a same-named different file stays a separate hit.
  await withNative(
    cdp,
    navigate,
    {
      recents: [
        row("known:first", "notes.md", "md", { display_path: "/one/notes.md" }),
        row("known:second", "notes.md", "md", { display_path: "/two/notes.md" }),
      ],
      grants: { "known:first": "/one/notes.md", "known:second": "/two/notes.md" },
      initialPaths: ["/one/notes.md"],
      files: { "/one/notes.md": "# one\n", "/two/notes.md": "# two\n" },
    },
    "",
    async () => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "first notes open",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === '/one/notes.md'`,
      );
      await t.ui.click(SEARCH_BUTTON);
      await t.ui.replace(SEARCH_INPUT, "notes");
      await waitFor(
        cdp,
        "two same-named hits",
        `document.querySelectorAll('[data-vr-document-search-results] button').length === 2`,
      );
      const hits = await t.q(
        "hit paths",
        `[...document.querySelectorAll('[data-vr-document-search-results] button')].map((el) => el.dataset.vrDocumentSearchPath)`,
      );
      assert(
        hits.join() === "/one/notes.md,/two/notes.md",
        `Opaque tokens dedupe by display path: ${hits}`,
      );
      await t.ui.click(searchHit("/one/notes.md"));
      await waitFor(
        cdp,
        "open first activated",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === '/one/notes.md'`,
      );
      assert((await t.tabs()).length === 1, "Activating the open file opened another tab");
      await t.ui.click(searchHit("/two/notes.md"));
      await waitFor(
        cdp,
        "second file opens as its own tab",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === '/two/notes.md'`,
      );
      assert((await t.tabs()).length === 2, "Distinct same-named file opens in a second tab");
      receipts.opaqueTokens = true;
    },
  );
  return receipts;
}

// Collapsing an Explorer section persists through the settings mirror and survives a reload; a
// directory that cannot be listed shows the typed native message inline.
export async function runExplorerNative(cdp, navigate) {
  const receipts = {};
  const notes = "/docs/notes.md";
  const denied = {
    code: "permission_denied",
    message: "ViewRight needs access to Documents — allow in System Settings ▸ Privacy",
  };
  await withNative(
    cdp,
    navigate,
    {
      recents: [row(notes, "notes.md", "md")],
      files: { [notes]: "# n\n" },
      dirs: DOCS_FILES,
      localStorage: {
        [PINS]: [{ path: notes, display_name: "notes.md", format: "md", kind: "file" }],
      },
    },
    "",
    async (native) => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(cdp, "Pinned present", `!!(${sectionHeader("Pinned")})`);
      assert(
        await t.q(
          "pinned row",
          `!!document.querySelector('[role="treeitem"][data-vr-tree-path=${quote(notes)}]')`,
        ),
        "pinned file row visible",
      );
      await evaluate(
        cdp,
        "tag Pinned header",
        `(${sectionHeader("Pinned")}).setAttribute('data-qa-pin-h','1')`,
      );
      await t.ui.click('[data-qa-pin-h="1"]');
      await waitFor(
        cdp,
        "Pinned collapsed",
        `document.querySelector('[data-qa-pin-h="1"]').getAttribute('aria-expanded') === 'false'`,
      );
      assert(
        await t.q(
          "closed",
          `document.querySelector('[data-qa-pin-h="1"]').closest('.vr-x-sec').classList.contains('closed')`,
        ),
        "collapsed section body is hidden",
      );
      await waitFor(
        cdp,
        "state persisted through the settings mirror",
        `(() => { const m = JSON.parse(localStorage.getItem(${quote(MIRROR)}) || "{}"); return (m["vr.explorer.v1"] || "").includes('"pinned":false'); })()`,
      );
      assert(
        (await native.count("settings_set")) >= 1,
        "settings mirror written through the native command",
      );
      receipts.collapsePersisted = true;

      await native.launch("");
      await sidebarReady(cdp);
      await waitFor(cdp, "Pinned present after reload", `!!(${sectionHeader("Pinned")})`);
      await waitFor(
        cdp,
        "collapse restored after reload",
        `(${sectionHeader("Pinned")}).getAttribute('aria-expanded') === 'false' && (${sectionHeader("Recent")}).getAttribute('aria-expanded') === 'true'`,
      );
      await evaluate(
        cdp,
        "tag Pinned header",
        `(${sectionHeader("Pinned")}).setAttribute('data-qa-pin-h','1')`,
      );
      await t.ui.click('[data-qa-pin-h="1"]');
      await waitFor(
        cdp,
        "re-expanded",
        `document.querySelector('[data-qa-pin-h="1"]').getAttribute('aria-expanded') === 'true'`,
      );
      receipts.restoredAfterReload = true;
    },
  );

  // Typed listing error: a directory that cannot be listed shows the native message inline.
  await withNative(
    cdp,
    navigate,
    {
      dirs: { "/docs": { __error: denied }, "/home": { entries: [], truncated: false } },
    },
    "",
    async () => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "Documents row",
        `!!document.querySelector('#vr-x-sec-locations [data-vr-tree-path="/docs"]')`,
      );
      await t.ui.click('#vr-x-sec-locations [data-vr-tree-path="/docs"]');
      await waitFor(
        cdp,
        "typed native message shown inline",
        `document.querySelector('[data-vr-sidebar-explorer]').innerText.includes(${quote(denied.message)})`,
      );
      receipts.typedError = true;
    },
  );
  return receipts;
}

async function windowControls(cdp) {
  return evaluateJson(
    cdp,
    "window controls",
    `(() => ["Minimize","Maximize","Close"].map((l) => { const el = document.querySelector('header [aria-label=' + JSON.stringify(l) + ']') || document.querySelector('[aria-label=' + JSON.stringify(l) + ']'); const r = el?.getBoundingClientRect(); return el ? {label: l, left: r.left, right: r.right, top: r.top} : null; }))()`,
  );
}

// Window controls: absent on macOS (native traffic lights); on Windows they sit at the right edge in
// minimize/maximize/close order and each dispatches its native window command.
export async function runWindowControlsNative(cdp, navigate) {
  const receipts = {};
  await withNative(
    cdp,
    navigate,
    { initialPaths: ["/docs/a.html"], files: { "/docs/a.html": "<h1>a</h1>" } },
    "?qaPlatform=mac",
    async () => {
      await waitFor(cdp, "mac tab", `!!document.querySelector('${TAB}')`);
      await waitForAnimationFrames(cdp, "paint", 3);
      const controls = await windowControls(cdp);
      assert(
        controls.every((c) => c === null),
        `macOS draws no custom controls: ${JSON.stringify(controls)}`,
      );
      receipts.mac = true;
    },
  );
  await withNative(
    cdp,
    navigate,
    { initialPaths: ["/docs/a.html"], files: { "/docs/a.html": "<h1>a</h1>" } },
    "?qaPlatform=windows",
    async (native) => {
      const t = toolkit(cdp);
      await waitFor(cdp, "windows controls", `!!document.querySelector('[aria-label="Close"]')`);
      await waitForAnimationFrames(cdp, "paint", 3);
      const labels = await t.q(
        "button order",
        `[...document.querySelectorAll('[aria-label="Minimize"],[aria-label="Maximize"],[aria-label="Close"]')].map((el) => el.getAttribute('aria-label'))`,
      );
      assert(labels.join() === "Minimize,Maximize,Close", `control order: ${labels}`);
      const [min, max, close] = await windowControls(cdp);
      const viewport = await t.q("viewport", "innerWidth");
      assert(
        min.right <= max.left + 1 && max.right <= close.left + 1,
        "controls ordered left to right",
      );
      assert(close.right >= viewport - 24 && min.left > viewport / 2, "controls sit on the right");
      assert(min.top === max.top && max.top === close.top, "controls share one row");
      receipts.windowsLayout = { min, max, close };
      const names = () => native.get("n.windowCalls.map((c) => c.cmd)", "window calls");
      const before = await names();
      await t.ui.click('[aria-label="Minimize"]');
      await waitFor(
        cdp,
        "minimize sent",
        `window.__nativeHost.windowCalls.filter((c) => c.cmd === 'minimize').length === 1`,
      );
      await t.ui.click('[aria-label="Maximize"]');
      await waitFor(
        cdp,
        "toggle maximize sent",
        `window.__nativeHost.windowCalls.filter((c) => c.cmd === 'toggle_maximize').length === 1`,
      );
      await t.ui.click('[aria-label="Close"]');
      await waitFor(
        cdp,
        "close sent",
        `window.__nativeHost.windowCalls.filter((c) => c.cmd === 'close').length === 1`,
      );
      const after = (await names()).slice(before.length);
      assert(
        ["minimize", "toggle_maximize", "close"].every(
          (c) => after.filter((n) => n === c).length === 1,
        ),
        `each control dispatches exactly its command: ${after}`,
      );
      receipts.windowsDispatch = after;
    },
  );
  return receipts;
}

// macOS menu bar: Markdown Format commands arrive as native menu events and edit the document.
export async function runMacMarkdownMenuNative(cdp, navigate) {
  const receipts = {};
  const path = "/docs/x.md";
  await withNative(
    cdp,
    navigate,
    { initialPaths: [path], files: { [path]: "hello world\n" } },
    "?qaPlatform=mac",
    async (native) => {
      await waitFor(
        cdp,
        "markdown open",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(path)}`,
      );
      await waitFor(
        cdp,
        "menu bar told which commands apply",
        `window.__nativeHost.calls.some((c) => c.cmd === 'rk_shell_set_menu_state' && (c.args.updates || []).some((u) => u.id === 'vr-cmd:bold' && u.enabled))`,
      );
      const state = await native.get(
        "(() => { const u = n.calls.filter((c) => c.cmd === 'rk_shell_set_menu_state').pop().args.updates; return { enabled: u.filter((x) => x.enabled).map((x) => x.id.replace('vr-cmd:', '')) }; })()",
        "menu state",
      );
      for (const id of [
        "bold",
        "italic",
        "strikethrough",
        "insert-link",
        "insert-table",
        "insert-image",
      ])
        assert(state.enabled.includes(id), `menu bar enables ${id}: ${JSON.stringify(state)}`);
      receipts.menuState = state;
      // Rust delivers menu picks as a window event carrying the command id; each pick is applied
      // to a freshly opened document.
      const editor = '[data-vr-pane-state="active"] .ProseMirror';
      for (const [id, tag] of [
        ["bold", "strong"],
        ["italic", "em"],
        ["strikethrough", "s, del"],
      ]) {
        await native.launch("?qaPlatform=mac");
        await waitFor(cdp, "markdown editor ready", `!!document.querySelector(${quote(editor)})`);
        await evaluate(
          cdp,
          `menu ${id}`,
          `window.dispatchEvent(new CustomEvent("viewright:menu-command", { detail: ${quote(id)} }))`,
        );
        await waitFor(
          cdp,
          `${id} applied to the document`,
          `!!document.querySelector(${quote(`${editor} ${tag}`)})`,
        );
        await waitFor(
          cdp,
          `${id} marks the tab dirty`,
          `!!document.querySelector('${SELECTED_TAB} [data-vr-tab-dirty-indicator]')`,
        );
        assert(
          await evaluateJson(
            cdp,
            "original text kept",
            `document.querySelector(${quote(editor)}).textContent.includes('hello world')`,
          ),
          `${id} kept the document text`,
        );
      }
      receipts.formatted = true;

      // Stacked picks on the same text nest instead of leaking literal delimiters.
      await native.launch("?qaPlatform=mac");
      await waitFor(cdp, "markdown editor ready", `!!document.querySelector(${quote(editor)})`);
      for (const id of ["bold", "italic", "strikethrough"]) {
        await evaluate(
          cdp,
          `stacked ${id}`,
          `window.dispatchEvent(new CustomEvent("viewright:menu-command", { detail: ${quote(id)} }))`,
        );
        await waitForAnimationFrames(cdp, `stacked ${id} settles`, 4);
      }
      await waitFor(
        cdp,
        "stacked marks nest",
        `!!document.querySelector(${quote(`${editor} strong em s, ${editor} strong em del`)})`,
      );
      assert(
        !(await evaluateJson(
          cdp,
          "no literal delimiters",
          `document.querySelector(${quote(editor)}).textContent.includes('~~')`,
        )),
        "stacked strikethrough left literal ~~ in the document",
      );
      receipts.stackedMarks = true;
    },
  );
  return receipts;
}

// A folder with thousands of entries on the way to the open file must not freeze the app. Opening
// a file reveals it in Locations, which expands its folder; before the rows were memoised on their
// own props and mounted in batches, that single reveal re-rendered every row on each tree change
// and pegged the renderer (seen with a 21,000-entry folder on Windows).
export async function runExplorerLargeFolder(cdp, navigate) {
  const receipts = {};
  const COUNT = 5000; // explorer_list_dir's own cap
  const names = Array.from({ length: COUNT }, (_, i) => `file-${String(i).padStart(4, "0")}.md`);
  const targetName = names[4200];
  const target = `/docs/${targetName}`;
  const LOCATION_ROWS = `document.querySelectorAll('#vr-x-sec-locations [role="treeitem"]').length`;
  const targetRow = `document.querySelector('#vr-x-sec-locations [data-vr-tree-path=${quote(target)}]')`;
  await withNative(
    cdp,
    navigate,
    {
      recents: [row(target, targetName, "md")],
      files: { [target]: "# big folder\n" },
      dirs: {
        "/docs": { entries: names.map((name) => fileEntry("/docs", name)), truncated: true },
        "/home": { entries: [], truncated: false },
      },
    },
    "",
    async (native) => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await evaluate(
        cdp,
        "record long tasks",
        `(() => { window.__qaLong = []; new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__qaLong.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); window.__qaT0 = performance.now(); return true; })()`,
      );
      await waitFor(cdp, "recent row", `!!document.querySelector(${quote(recentRow(target))})`);
      await t.ui.click(recentRow(target));
      await waitFor(
        cdp,
        "document open",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(target)}`,
      );
      // The reveal scrolls Locations to the open file's row although it sits 4,200 rows into the
      // folder. (The row is marked selected in Recent, not in Locations, while the file is recent.)
      await waitFor(
        cdp,
        "active file revealed in Locations",
        `(() => { const r = ${targetRow}; if (!r) return false; const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()`,
      );
      // Every listed entry ends up as a row, and the truncation note follows them.
      await waitFor(cdp, "all rows mounted", `${LOCATION_ROWS} >= ${COUNT}`, 60_000);
      await waitFor(
        cdp,
        "truncation note after the rows",
        `[...document.querySelectorAll('#vr-x-sec-locations .vr-x-empty')].some((el) => el.textContent.includes('(more)'))`,
      );
      receipts.rows = await t.q("row count", LOCATION_ROWS);
      receipts.mountMs = await t.q("mount time", "Math.round(performance.now() - window.__qaT0)");
      await waitForAnimationFrames(cdp, "settle", 3);
      // Moving focus between rows must not re-render the folder.
      receipts.focusMoveMs = await evaluate(
        cdp,
        "focus move cost",
        `new Promise((done) => { const rows = document.querySelectorAll('#vr-x-sec-locations [role="treeitem"]'); const t0 = performance.now(); rows[10].focus(); requestAnimationFrame(() => requestAnimationFrame(() => { rows[20].focus(); requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(performance.now() - t0)))); })); })`,
      );
      receipts.focusLanded = await t.q(
        "roving tabindex follows focus",
        `document.querySelectorAll('#vr-x-sec-locations [role="treeitem"]')[20].tabIndex === 0`,
      );
      receipts.longTasks = await t.q("long tasks", "window.__qaLong");
      receipts.maxLongTaskMs = Math.max(0, ...receipts.longTasks);
      // A folder that changes constantly (a temp or build directory) fires its watch again and
      // again. Each re-list must cost the rows that changed, not the whole folder.
      await evaluate(cdp, "reset long tasks", "window.__qaLong = []; true");
      const stormStart = Date.now();
      for (let i = 0; i < 30; i += 1) {
        await native.emit("explorer:changed", { dir: "/docs" });
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await waitForAnimationFrames(cdp, "storm settle", 3);
      receipts.stormWallMs = Date.now() - stormStart;
      receipts.stormLongTasks = await t.q("storm long tasks", "window.__qaLong");
      receipts.stormBlockedMs = receipts.stormLongTasks.reduce((sum, ms) => sum + ms, 0);
      receipts.rowsAfterStorm = await t.q("rows after storm", LOCATION_ROWS);
      // Loose ceilings: they catch a return to whole-folder work, not machine-speed drift.
      assert(receipts.focusLanded, "large folder: keyboard focus did not move");
      assert(
        receipts.rowsAfterStorm === receipts.rows,
        "large folder: rows changed across re-lists",
      );
      assert(receipts.maxLongTaskMs < 1500, `large folder: ${receipts.maxLongTaskMs}ms long task`);
      assert(
        receipts.stormBlockedMs < 600,
        `large folder: re-lists blocked ${receipts.stormBlockedMs}ms`,
      );
    },
  );

  // The same folder with MORE entries than the cap, and the open file sorting after the cut. The
  // listing keeps that file's row (the sidebar passes its name as `keep`), so the reveal lands on it.
  const LATE_NAME = "zz-open.md";
  const lateTarget = `/docs/${LATE_NAME}`;
  const lateNames = [
    ...Array.from({ length: COUNT + 1 }, (_, i) => `file-${String(i).padStart(4, "0")}.md`),
    LATE_NAME,
  ];
  const lateRow = `document.querySelector('#vr-x-sec-locations [data-vr-tree-path=${quote(lateTarget)}]')`;
  await withNative(
    cdp,
    navigate,
    {
      recents: [row(lateTarget, LATE_NAME, "md")],
      files: { [lateTarget]: "# opened past the cut\n" },
      dirs: {
        "/docs": { entries: lateNames.map((name) => fileEntry("/docs", name)), truncated: true },
        "/home": { entries: [], truncated: false },
      },
    },
    "",
    async () => {
      const t = toolkit(cdp);
      await sidebarReady(cdp);
      await waitFor(
        cdp,
        "recent row past the cut",
        `!!document.querySelector(${quote(recentRow(lateTarget))})`,
      );
      await t.ui.click(recentRow(lateTarget));
      await waitFor(
        cdp,
        "document past the cut open",
        `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(lateTarget)}`,
      );
      await waitFor(
        cdp,
        "file past the cut revealed in Locations",
        `(() => { const r = ${lateRow}; if (!r) return false; const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()`,
      );
      // The cap's page (COUNT rows) plus the kept file, with the truncation note after them.
      await waitFor(
        cdp,
        "capped rows plus kept file mounted",
        `${LOCATION_ROWS} >= ${COUNT + 1}`,
        60_000,
      );
      await waitFor(
        cdp,
        "truncation note after the capped rows",
        `[...document.querySelectorAll('#vr-x-sec-locations .vr-x-empty')].some((el) => el.textContent.includes('(more)'))`,
      );
      receipts.lateRows = await t.q("row count with kept file", LOCATION_ROWS);
      assert(
        receipts.lateRows === receipts.rows + 1,
        `large folder: expected ${receipts.rows + 1} rows (the capped listing plus the kept file), found ${receipts.lateRows}`,
      );
    },
  );
  return receipts;
}
