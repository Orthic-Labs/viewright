import { createServer } from "node:http";
import {
  evaluate,
  evaluateJson,
  key,
  mouseDrag,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Outcome-driven chrome coverage (sidebar, explorer, tab strip, toolbar, document action bar,
// document context menu, document tools). Every journey drives the real app in browser QA mode
// with pointer and keyboard input and asserts what a user can observe: DOM state, focus, tabs,
// visible text and persisted storage.
const ACTIVE = '[data-vr-pane-state="active"]';
const TAB = "[data-vr-tab-path]";
const SELECTED_TAB = '[data-vr-tab-path][aria-selected="true"]';
const QA_ROOT = "D:\\ViewRight QA";
const shortcutModifiers = process.platform === "darwin" ? 4 : 2;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function toolkit(cdp, navigate) {
  const ui = workflowActions(cdp);
  const q = (label, expression) => evaluateJson(cdp, label, expression);
  async function boot(doc, { local = {}, clear = true } = {}) {
    await navigate(doc);
    await waitFor(cdp, `${doc} app shell`, `!!document.querySelector('${TAB}')`);
    if (clear || Object.keys(local).length) {
      await evaluate(
        cdp,
        "seed browser storage",
        `(() => { ${clear ? "localStorage.clear(); sessionStorage.clear();" : ""} for (const [k, v] of Object.entries(${JSON.stringify(local)})) localStorage.setItem(k, v); return true; })()`,
      );
      await navigate(doc);
      await waitFor(cdp, `${doc} app shell after seed`, `!!document.querySelector('${TAB}')`);
    }
    await waitFor(
      cdp,
      "sidebar mounted",
      `!!document.querySelector('[data-vr-sidebar]') && !!document.querySelector('${ACTIVE}')`,
    );
    await waitForAnimationFrames(cdp, "shell paint", 3);
  }
  async function rect(selector, label = selector) {
    return q(
      `rect ${label}`,
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}); const r = el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom}; })()`,
    );
  }
  async function mouse(selector, button, label = selector) {
    await waitFor(cdp, `present ${label}`, `!!document.querySelector(${JSON.stringify(selector)})`);
    const r = await rect(selector, label);
    assert(r && r.w > 0 && r.h > 0, `${label} has no box`);
    await mouseMove(cdp, r.x, r.y);
    const buttons = button === "right" ? 2 : button === "middle" ? 4 : 1;
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: r.x,
      y: r.y,
      button,
      buttons,
      clickCount: 1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: r.x,
      y: r.y,
      button,
      buttons: 0,
      clickCount: 1,
    });
  }
  async function closeTab(path) {
    const tab = `[data-vr-tab-path=${JSON.stringify(path)}]`;
    const r = await rect(tab, "tab to close");
    await mouseMove(cdp, r.x, r.y);
    await waitFor(
      cdp,
      "close control revealed",
      `(() => { const b = document.querySelector(${JSON.stringify(`${tab} .vr-tab-x`)}); const r = b?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0; })()`,
    );
    await ui.click(`${tab} .vr-tab-x`);
  }
  const rightClick = (selector, label) => mouse(selector, "right", label);
  const middleClick = (selector, label) => mouse(selector, "middle", label);
  const pressKey = (name, code, vk, modifiers = 0) => key(cdp, name, code, vk, modifiers);
  const toggleSidebarShortcut = () => key(cdp, "\\", "Backslash", 220, shortcutModifiers);
  const tabs = () =>
    q(
      "tab identities",
      `[...document.querySelectorAll('${TAB}')].map((el) => ({path: el.dataset.vrTabPath, selected: el.getAttribute('aria-selected') === 'true', tabindex: el.tabIndex, id: el.id, label: el.getAttribute('aria-label')}))`,
    );
  const selectedPath = () =>
    q("selected tab", `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath ?? null`);
  async function typeInto(selector, text) {
    await ui.replace(selector, text);
  }
  return {
    ui,
    q,
    boot,
    rect,
    mouse,
    rightClick,
    closeTab,
    middleClick,
    pressKey,
    toggleSidebarShortcut,
    tabs,
    selectedPath,
    typeInto,
  };
}

const quote = JSON.stringify;
const sidebarMode = () =>
  `document.querySelector('[data-vr-sidebar]')?.getAttribute('data-vr-sidebar')`;

const attr = (name, value) => `[${name}=${JSON.stringify(value)}]`;
const recentRow = (path) => attr("data-vr-recent-path", path);
const LOCATIONS = '#vr-x-sec-locations [role="tree"]';
const locationRow = (label) => `${LOCATIONS} [role="treeitem"][aria-label=${quote(label)}]`;
const toastTexts = `[...document.querySelectorAll('.vr-toast-row')].map((el) => el.textContent.trim())`;

// Sidebar shell: rail vs expanded, toggle + persistence, titlebar/footer layout, New menu,
// width resize and the collapsed-state hand-off of the in-window menus to the toolbar.
export async function runChromeSidebarShell(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};

  // Collapsed profile: the thin rail owns expand, New, Recent and Settings, with no explorer.
  await t.boot("md", { local: { "vr.sidebar.pinned": "0" } });
  const rail = await t.q(
    "collapsed rail",
    `(() => {
      const rail = document.querySelector('[data-vr-sidebar="rail"]');
      const labels = [...(rail?.querySelectorAll('button') ?? [])].map((el) => el.getAttribute('aria-label'));
      return {
        rail: !!rail,
        expanded: !!document.querySelector('[data-vr-sidebar="expanded"]'),
        explorer: !!document.querySelector('[data-vr-sidebar-explorer]'),
        labels,
      };
    })()`,
  );
  assert(
    rail.rail && !rail.expanded && !rail.explorer,
    `Collapsed profile shape: ${JSON.stringify(rail)}`,
  );
  for (const label of ["New document", "Recent files", "Settings"])
    assert(rail.labels.includes(label), `Rail lacks ${label}: ${JSON.stringify(rail.labels)}`);
  assert(
    rail.labels.some((label) => /^Show sidebar/.test(label ?? "")),
    `Rail lacks Show sidebar: ${JSON.stringify(rail.labels)}`,
  );
  // The app shell reacts to the collapsed state: document menus move into the toolbar header.
  assert(
    await t.q(
      "collapsed menus in toolbar",
      `!!document.querySelector('header button[aria-label="File"]') && !document.querySelector('aside button[aria-label="File"]')`,
    ),
    "Collapsed sidebar did not hand the document menus to the toolbar",
  );

  // Ctrl/Cmd+\ (the window toggle event) opens the sidebar and persists the choice.
  await t.toggleSidebarShortcut();
  await waitFor(cdp, "shortcut expands sidebar", `${sidebarMode()} === 'expanded'`);
  await waitFor(
    cdp,
    "expanded choice persisted",
    `localStorage.getItem('vr.sidebar.pinned') === '1'`,
  );
  assert(
    await t.q(
      "expanded menus in sidebar",
      `!!document.querySelector('aside[data-vr-sidebar="expanded"] button[aria-label="File"]') && !document.querySelector('header button[aria-label="File"]')`,
    ),
    "Expanded sidebar did not host the document menus",
  );
  receipts.toggle = { rail, persisted: "1" };

  // Expanded layout: 52px titlebar row holds the collapse button; sections; footer brand; no divider.
  const layout = await t.q(
    "expanded layout",
    `(() => {
      const aside = document.querySelector('aside[data-vr-sidebar="expanded"]');
      const title = aside.querySelector('[data-vr-sidebar-titlebar]');
      const collapse = aside.querySelector('button[aria-label="Collapse sidebar"]');
      const sections = [...aside.querySelectorAll('.vr-x-sec-h .vr-x-sec-label')].map((el) => el.textContent.trim());
      const footer = aside.querySelector('[data-vr-sidebar-footer-brand]');
      const settings = aside.querySelector('button[aria-label="Settings"]');
      const style = getComputedStyle(aside);
      return {
        titleHeight: title.getBoundingClientRect().height,
        collapseInTitle: title.contains(collapse),
        sections,
        footerText: footer?.textContent.trim() ?? null,
        headerBrand: !!aside.querySelector('[data-vr-sidebar-header-brand]'),
        settingsText: settings?.textContent.trim() ?? null,
        borderRight: parseFloat(style.borderRightWidth),
        divider: !!aside.querySelector('[data-vr-sidebar-divider]'),
        width: aside.getBoundingClientRect().width,
        min: document.querySelector('[role="separator"][aria-label="Resize sidebar"]')?.getAttribute('aria-valuemin'),
        max: document.querySelector('[role="separator"][aria-label="Resize sidebar"]')?.getAttribute('aria-valuemax'),
      };
    })()`,
  );
  assert(
    layout.titleHeight === 52 && layout.collapseInTitle,
    `Titlebar row: ${JSON.stringify(layout)}`,
  );
  assert(
    layout.sections.includes("Recent") &&
      layout.sections.includes("Locations") &&
      !layout.sections.includes("Pinned"),
    `Sections with nothing pinned: ${JSON.stringify(layout.sections)}`,
  );
  assert(
    layout.footerText === "ViewRight" && !layout.headerBrand,
    `Wordmark placement: ${JSON.stringify(layout)}`,
  );
  assert(layout.settingsText === "", `Settings is not icon-only: ${JSON.stringify(layout)}`);
  assert(
    layout.borderRight === 0 && !layout.divider,
    `Sidebar draws a divider: ${JSON.stringify(layout)}`,
  );
  assert(
    layout.width === 256 && layout.min === "224" && layout.max === "420",
    `Default width: ${JSON.stringify(layout)}`,
  );
  receipts.layout = layout;

  // Collapse through the titlebar button.
  await t.ui.click('button[aria-label="Collapse sidebar"]');
  await waitFor(cdp, "collapse button shows rail", `${sidebarMode()} === 'rail'`);
  await waitFor(cdp, "collapse persisted", `localStorage.getItem('vr.sidebar.pinned') === '0'`);

  // New menu offers Open URL… and From clipboard in the collapsed rail and the expanded sidebar.
  for (const mode of ["rail", "expanded"]) {
    if ((await t.q("sidebar mode", sidebarMode())) !== mode) {
      if (mode === "rail") await t.ui.click('button[aria-label="Collapse sidebar"]');
      else await t.ui.click('button[aria-label^="Show sidebar"]');
      await waitFor(cdp, `${mode} mode`, `${sidebarMode()} === ${quote(mode)}`);
    }
    const newButton =
      mode === "rail" ? 'button[aria-label="New document"]' : 'button[title="New document"]';
    await t.ui.click(newButton);
    await waitFor(cdp, `${mode} New menu`, `!!document.querySelector('[role="menuitem"]')`);
    // Popover keyboard contract: first item focused, arrows move, Escape closes and returns focus.
    const focusedText = `document.activeElement?.getAttribute('role') === 'menuitem' ? document.activeElement.textContent.trim() : null`;
    await waitFor(cdp, `${mode} first item focused`, `${focusedText} === 'New text'`);
    await t.pressKey("ArrowDown", "ArrowDown", 40);
    await waitFor(cdp, `${mode} ArrowDown moves`, `${focusedText} === 'New Markdown'`);
    await t.pressKey("Escape", "Escape", 27);
    await waitFor(
      cdp,
      `${mode} Escape closes menu`,
      `!document.querySelector('[role="menuitem"]')`,
    );
    await waitFor(
      cdp,
      `${mode} focus returns to opener`,
      `document.activeElement === document.querySelector(${quote(newButton)})`,
    );
    await t.ui.click(newButton);
    await waitFor(
      cdp,
      `${mode} New menu reopened`,
      `!!document.querySelector('[role="menuitem"]')`,
    );
    await t.ui.button("Open URL…");
    await waitFor(
      cdp,
      `${mode} Open URL dialog`,
      `!!document.querySelector('[role="dialog"] input[placeholder^="e.g. localhost:5173"]')`,
    );
    assert(
      !(await t.q(
        "menu closed after choice",
        `!![...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === 'From clipboard')`,
      )),
      `${mode} New menu stayed open after Open URL…`,
    );
    await t.pressKey("Escape", "Escape", 27);
    await waitFor(cdp, `${mode} URL dialog closes`, `!document.querySelector('[role="dialog"]')`);
    await t.ui.click(newButton);
    await waitFor(cdp, `${mode} New menu again`, `!!document.querySelector('[role="menuitem"]')`);
    await t.ui.button("From clipboard");
    await waitFor(
      cdp,
      `${mode} clipboard outcome`,
      `${toastTexts}.some((text) => text.includes('Nothing on the clipboard to open'))`,
    );
    assert(
      !(await t.q(
        "menu closed after clipboard",
        `!![...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === 'Open URL…')`,
      )),
      `${mode} New menu stayed open after From clipboard`,
    );
    await waitFor(cdp, `${mode} toast clears`, `${toastTexts}.length === 0`, 15_000);
  }
  receipts.newMenu = { rail: true, expanded: true };

  // Resize: drag the separator to 340px (persisted), then to the edge (collapses to the rail).
  await waitFor(cdp, "expanded for resize", `${sidebarMode()} === 'expanded'`);
  const sep = await t.rect('[role="separator"][aria-label="Resize sidebar"]');
  await mouseDrag(cdp, [
    { x: sep.x, y: 300 },
    { x: sep.x + 40, y: 300 },
    { x: sep.x + 84, y: 300 },
  ]);
  await waitFor(
    cdp,
    "sidebar resized to 340",
    `Math.round(document.querySelector('aside[data-vr-sidebar="expanded"]').getBoundingClientRect().width) === 340 && localStorage.getItem('vr.sidebar.width') === '340'`,
  );
  const sep2 = await t.rect('[role="separator"][aria-label="Resize sidebar"]');
  await mouseDrag(cdp, [
    { x: sep2.x, y: 300 },
    { x: sep2.x - 150, y: 300 },
    { x: 24, y: 300 },
  ]);
  await waitFor(cdp, "drag to edge collapses", `${sidebarMode()} === 'rail'`);
  receipts.resize = { width: 340, collapsedAtEdge: true };
  return receipts;
}

const SEARCH_INPUT = 'input[aria-label="Document name"]';
const SEARCH_BUTTON = 'button[aria-label="Search documents"]';
const searchNames = `[...document.querySelectorAll('[data-vr-document-search-results] button')].map((el) => el.querySelector('.vr-x-name')?.textContent.trim())`;

// Filename search: inline expansion, focus, matching across recents/tree/open tabs without
// duplicates, activation of already-open files, and Escape restoring the sidebar.
export async function runChromeSidebarSearch(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  await t.boot("md");
  const scratch = `${QA_ROOT}\\scratch.txt`;
  const notes = `${QA_ROOT}\\source-notes.md`;
  assert(
    (await t.q("initial tab count", `document.querySelectorAll('${TAB}').length`)) === 1,
    "Search journey expects one initial tab",
  );

  await t.ui.click(SEARCH_BUTTON);
  await waitFor(cdp, "search input mounted", `!!document.querySelector('${SEARCH_INPUT}')`);
  await waitFor(
    cdp,
    "search input focused",
    `document.activeElement === document.querySelector('${SEARCH_INPUT}')`,
  );
  assert(
    await t.q("no text-find control", `!document.querySelector('[aria-label="Find text"]')`),
    "Sidebar search must not expose a document text find",
  );

  // Case-insensitive filename filter hides non-matching recents; clicking a hit opens it.
  await t.typeInto(SEARCH_INPUT, "SCRATCH");
  await waitFor(cdp, "scratch hit only", `JSON.stringify(${searchNames}) === '["scratch.txt"]'`);
  assert(
    !(await t.q(
      "others hidden",
      `document.querySelector('aside').innerText.includes('local-preview.html')`,
    )),
    "Non-matching recents are still visible while searching",
  );
  await t.ui.click(`[data-vr-document-search-path=${quote(scratch)}]`);
  await waitFor(
    cdp,
    "search hit opens tab",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(scratch)}`,
  );

  // Escape closes the search, restores the recents list and returns focus to the trigger.
  await t.ui.click(SEARCH_INPUT);
  await t.pressKey("Escape", "Escape", 27);
  await waitFor(cdp, "Escape closes search", `!document.querySelector('${SEARCH_INPUT}')`);
  await waitFor(
    cdp,
    "recents restored",
    `!!document.querySelector(${quote(recentRow("D:\\ViewRight QA\\local-preview.html"))}) && !document.querySelector('[data-vr-document-search-results]')`,
  );
  await waitFor(
    cdp,
    "focus returns to search button",
    `document.activeElement === document.querySelector('${SEARCH_BUTTON}')`,
  );
  receipts.openAndEscape = true;

  // Duplicates across recents, both tree roots and open tabs collapse to one hit; clicking an
  // already-open file activates its tab instead of opening another.
  await t.ui.click(SEARCH_BUTTON);
  await t.typeInto(SEARCH_INPUT, "source-notes");
  await waitFor(
    cdp,
    "single deduplicated hit",
    `JSON.stringify(${searchNames}) === '["source-notes.md"]'`,
  );
  assert(
    (await t.q(
      "status",
      `document.querySelector('[data-vr-document-search-results] [role="status"]')?.textContent`,
    )) === "1 document",
    "Search status does not report one document",
  );
  const before = (await t.tabs()).length;
  await t.ui.click(`[data-vr-document-search-path=${quote(notes)}]`);
  await waitFor(
    cdp,
    "open file activated",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(notes)}`,
  );
  assert((await t.tabs()).length === before, "Searching an open file opened a duplicate tab");
  receipts.dedupeActivate = true;

  // Unsupported files never appear.
  await t.typeInto(SEARCH_INPUT, "installer");
  await waitFor(
    cdp,
    "unsupported file not offered",
    `document.querySelector('[data-vr-document-search-results] [role="status"]')?.textContent === 'No matching documents' && ${searchNames}.length === 0`,
  );
  await t.ui.click('button[aria-label="Close document search"]');
  await waitFor(cdp, "search closed", `!document.querySelector('${SEARCH_INPUT}')`);
  return receipts;
}

// Explorer sections and lazy tree: collapse, active-file highlighting, exact listings, keyboard
// navigation, opening only supported files, row context menus and active-file reveal.
export async function runChromeExplorer(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  await t.boot("md");
  const notes = `${QA_ROOT}\\source-notes.md`;
  const scratch = `${QA_ROOT}\\scratch.txt`;
  const roadmap = `${QA_ROOT}\\Notes\\roadmap.md`;

  // Active file: the Recent row carries the single highlight; the Locations duplicate keeps only
  // the open-in-a-tab dot.
  const marks = await t.q(
    "active file marks",
    `(() => {
      const recent = document.querySelector(${quote(recentRow(notes))});
      const dup = [...document.querySelectorAll(${quote(`${LOCATIONS} [role="treeitem"]`)})].filter((el) => el.dataset.vrTreePath === ${quote(notes)});
      return {
        recentCurrent: recent?.getAttribute('aria-current'),
        recentDot: !!recent?.querySelector('.vr-x-open'),
        dups: dup.length,
        dupSelected: dup.map((el) => el.getAttribute('aria-selected')),
        dupDots: dup.map((el) => !!el.querySelector('.vr-x-open')),
      };
    })()`,
  );
  assert(
    marks.recentCurrent === "true" && !marks.recentDot,
    `Recent highlight: ${JSON.stringify(marks)}`,
  );
  assert(
    marks.dups > 0 && marks.dupSelected.every((v) => v === "false") && marks.dupDots.every(Boolean),
    `Locations duplicate marks: ${JSON.stringify(marks)}`,
  );
  receipts.marks = marks;

  // Clicking a Recent row opens that file in a new tab.
  const preview = `${QA_ROOT}\\local-preview.html`;
  const tabsAtStart = (await t.tabs()).length;
  await t.ui.click(recentRow(preview));
  await waitFor(
    cdp,
    "recent row opens tab",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(preview)}`,
  );
  assert((await t.tabs()).length === tabsAtStart + 1, "Recent click did not add exactly one tab");
  await t.ui.click(recentRow(notes));
  await waitFor(
    cdp,
    "recent row activates open tab",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(notes)}`,
  );

  // Listing shows exactly what the bridge returned (nothing hidden is invented) under Home.
  const listing = await t.q(
    "home listing",
    `(() => {
      const group = document.querySelector(${quote(LOCATIONS)}).querySelector('[role="group"]');
      return [...group.children].map((el) => el.getAttribute('aria-label'));
    })()`,
  );
  assert(
    JSON.stringify(listing) ===
      JSON.stringify([
        "Notes",
        "Specs",
        "source-notes.md",
        "local-preview.html",
        "scratch.txt",
        "installer.msi",
      ]),
    `Home listing: ${JSON.stringify(listing)}`,
  );
  assert(
    !(await t.q("hidden files", `document.querySelector('aside').innerText.includes('.DS_Store')`)),
    "Hidden file leaked into the explorer",
  );

  // Collapse the folder holding the active file; reveal must not re-open it.
  await t.ui.click(locationRow("Home"));
  await waitFor(
    cdp,
    "Home collapsed",
    `document.querySelector(${quote(locationRow("Home"))}).getAttribute('aria-expanded') === 'false' && !document.querySelector(${quote(`${LOCATIONS} [role="treeitem"][aria-label="installer.msi"]`)})`,
  );
  await waitForAnimationFrames(cdp, "reveal settle", 30);
  assert(
    await t.q(
      "stays collapsed",
      `document.querySelector(${quote(locationRow("Home"))}).getAttribute('aria-expanded') === 'false' && !document.querySelector(${quote(`${LOCATIONS} [role="treeitem"][aria-label="scratch.txt"]`)})`,
    ),
    "Reveal re-opened the folder the user collapsed",
  );
  // Re-expanding shows the full cached listing again.
  await t.ui.click(locationRow("Home"));
  await waitFor(
    cdp,
    "Home re-expanded",
    `document.querySelector(${quote(locationRow("Home"))}).getAttribute('aria-expanded') === 'true' && !!document.querySelector(${quote(locationRow("installer.msi"))})`,
  );
  receipts.collapseReexpand = true;

  // Section header collapses its body and flips aria-expanded.
  await t.ui.click('button[aria-controls="vr-x-sec-recent"]');
  await waitFor(
    cdp,
    "Recent collapsed",
    `document.querySelector('button[aria-controls="vr-x-sec-recent"]').getAttribute('aria-expanded') === 'false' && getComputedStyle(document.querySelector('#vr-x-sec-recent')).display === 'none'`,
  );
  await t.ui.click('button[aria-controls="vr-x-sec-recent"]');
  await waitFor(
    cdp,
    "Recent expanded",
    `document.querySelector('button[aria-controls="vr-x-sec-recent"]').getAttribute('aria-expanded') === 'true' && getComputedStyle(document.querySelector('#vr-x-sec-recent')).display !== 'none'`,
  );

  // Arrow-key tree navigation: collapsed dir expands with Right, second Right enters the first child.
  await t.ui.click(locationRow("Notes"));
  await waitFor(
    cdp,
    "Notes expanded",
    `document.querySelector(${quote(locationRow("Notes"))}).getAttribute('aria-expanded') === 'true' && !!document.querySelector(${quote(locationRow("roadmap.md"))})`,
  );
  await t.ui.click(locationRow("Notes"));
  await waitFor(
    cdp,
    "Notes collapsed",
    `document.querySelector(${quote(locationRow("Notes"))}).getAttribute('aria-expanded') === 'false' && !document.querySelector(${quote(locationRow("roadmap.md"))})`,
  );
  assert(
    await t.q(
      "Notes focused",
      `document.activeElement === document.querySelector(${quote(locationRow("Notes"))})`,
    ),
    "Clicked tree row did not keep focus",
  );
  await t.pressKey("ArrowRight", "ArrowRight", 39);
  await waitFor(
    cdp,
    "Right expands",
    `document.querySelector(${quote(locationRow("Notes"))}).getAttribute('aria-expanded') === 'true' && !!document.querySelector(${quote(locationRow("roadmap.md"))})`,
  );
  await t.pressKey("ArrowRight", "ArrowRight", 39);
  await waitFor(
    cdp,
    "Right enters first child",
    `document.activeElement === document.querySelector(${quote(locationRow("roadmap.md"))})`,
  );
  receipts.keyboard = true;

  // Supported rows open or activate their tab; unsupported rows are inert.
  const tabsBefore = await t.tabs();
  await t.ui.click(locationRow("scratch.txt"));
  await waitFor(
    cdp,
    "tree opens scratch",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(scratch)}`,
  );
  await t.ui.click(locationRow("source-notes.md"));
  await waitFor(
    cdp,
    "tree activates open notes",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(notes)}`,
  );
  assert(
    (await t.tabs()).length === tabsBefore.length + 1,
    "Tree click on an open file opened a duplicate tab",
  );
  const installer = locationRow("installer.msi");
  assert(
    (await t.q(
      "installer disabled",
      `document.querySelector(${quote(installer)}).getAttribute('aria-disabled')`,
    )) === "true",
    "Unsupported row is not disabled",
  );
  const countBefore = (await t.tabs()).length;
  await t.mouse(installer, "left");
  await t.pressKey("Enter", "Enter", 13);
  await waitForAnimationFrames(cdp, "inert row settle", 20);
  assert((await t.tabs()).length === countBefore, "Unsupported row opened a tab");
  assert((await t.selectedPath()) === notes, "Unsupported row changed the selected tab");
  receipts.openRules = true;

  // Context menus: unsupported files offer only Reveal and Copy Path; supported files add Open and Pin.
  const menuItems = `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((el) => el.textContent.trim())`;
  await t.rightClick(installer, "installer row");
  await waitFor(cdp, "unsupported menu", `${menuItems}.length > 0`);
  const other = await t.q("unsupported menu items", menuItems);
  assert(
    JSON.stringify(other) === JSON.stringify(["Reveal in Finder", "Copy Path"]) ||
      JSON.stringify(other) === JSON.stringify(["Reveal in File Explorer", "Copy Path"]),
    `Unsupported menu: ${JSON.stringify(other)}`,
  );
  await t.pressKey("Escape", "Escape", 27);
  await waitFor(cdp, "menu dismissed", `document.querySelectorAll('[role="menu"]').length === 0`);
  await t.rightClick(locationRow("scratch.txt"), "scratch row");
  await waitFor(cdp, "supported menu", `${menuItems}.length > 0`);
  const supported = await t.q("supported menu items", menuItems);
  assert(
    supported.includes("Open") && supported.includes("Pin") && supported.includes("Copy Path"),
    `Supported menu: ${JSON.stringify(supported)}`,
  );
  await t.pressKey("Escape", "Escape", 27);
  await waitFor(
    cdp,
    "supported menu dismissed",
    `document.querySelectorAll('[role="menu"]').length === 0`,
  );
  receipts.contextMenus = { other, supported };

  // Search finds files from browsed (listed) folders, and activating a hit reveals it: the
  // collapsed ancestor re-opens and the file row is the selected one.
  await t.ui.click(locationRow("Notes"));
  await waitFor(
    cdp,
    "Notes collapsed again",
    `document.querySelector(${quote(locationRow("Notes"))}).getAttribute('aria-expanded') === 'false'`,
  );
  await t.ui.click(SEARCH_BUTTON);
  await t.typeInto(SEARCH_INPUT, "ROADMAP");
  await waitFor(cdp, "listed file found", `JSON.stringify(${searchNames}) === '["roadmap.md"]'`);
  await t.ui.click(`[data-vr-document-search-path=${quote(roadmap)}]`);
  await waitFor(
    cdp,
    "search opens roadmap",
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(roadmap)}`,
  );
  await t.ui.click('button[aria-label="Close document search"]');
  await waitFor(
    cdp,
    "reveal expands ancestors and selects row",
    `document.querySelector(${quote(locationRow("Notes"))}).getAttribute('aria-expanded') === 'true' && document.querySelector(${quote(locationRow("roadmap.md"))})?.getAttribute('aria-selected') === 'true'`,
  );
  receipts.reveal = true;
  return receipts;
}

// Titlebar tab strip: ARIA tab semantics, activation by pointer and keyboard, closing, position
// of the overview, the empty strip and the unsaved hint on the overview bulk-close action.
export async function runChromeTabStrip(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  await t.boot("md");
  const notes = `${QA_ROOT}\\source-notes.md`;
  const scratch = `${QA_ROOT}\\scratch.txt`;
  const preview = `${QA_ROOT}\\local-preview.html`;
  const tabSel = (path) => `[data-vr-tab-path=${quote(path)}]`;
  const selectedIs = (path) =>
    `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath === ${quote(path)}`;

  // Open two more documents from Recent so the strip holds three tabs.
  await t.ui.click(recentRow(scratch));
  await waitFor(cdp, "scratch tab", `${selectedIs(scratch)}`);
  await t.ui.click(recentRow(preview));
  await waitFor(cdp, "preview tab", `${selectedIs(preview)}`);

  const strip = await t.q(
    "tablist shape",
    `(() => {
      const list = document.querySelector('[role="tablist"][aria-label="Open documents"]');
      const tabs = [...(list?.querySelectorAll('[role="tab"]') ?? [])];
      const overview = document.querySelector('button[aria-label="Show all tabs"]');
      const firstTab = tabs[0]?.getBoundingClientRect();
      return {
        list: !!list,
        paths: tabs.map((el) => el.dataset.vrTabPath),
        selected: tabs.map((el) => el.getAttribute('aria-selected')),
        controls: tabs.map((el) => el.getAttribute('aria-controls')),
        ids: tabs.map((el) => el.id),
        tabindex: tabs.map((el) => el.tabIndex),
        overviewBeforeList: !!overview && !!list && !!(overview.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING),
        overviewLeftOfTabs: overview.getBoundingClientRect().right <= firstTab.left + 1,
      };
    })()`,
  );
  assert(
    strip.list && JSON.stringify(strip.paths) === JSON.stringify([notes, scratch, preview]),
    `Tab order: ${JSON.stringify(strip)}`,
  );
  assert(
    JSON.stringify(strip.selected) === '["false","false","true"]',
    `Selected flags: ${JSON.stringify(strip.selected)}`,
  );
  assert(
    strip.controls.every((value) => value === "vr-doc-pane") &&
      JSON.stringify(strip.ids) === '["vr-tab-0","vr-tab-1","vr-tab-2"]',
    `Tab ids: ${JSON.stringify(strip)}`,
  );
  assert(
    strip.tabindex.filter((value) => value === 0).length === 1 &&
      strip.tabindex.every((value) => value === 0 || value === -1),
    `Roving tabindex: ${JSON.stringify(strip.tabindex)}`,
  );
  assert(
    strip.overviewBeforeList && strip.overviewLeftOfTabs,
    `Overview placement: ${JSON.stringify(strip)}`,
  );
  assert(
    await t.q(
      "pane named by selected tab",
      `document.querySelector('#vr-doc-pane')?.getAttribute('aria-labelledby') === 'vr-tab-2'`,
    ),
    "Document pane is not labelled by the selected tab",
  );
  receipts.strip = strip;

  // Pointer activation.
  await t.ui.click(tabSel(notes));
  await waitFor(cdp, "click activates", selectedIs(notes));
  await waitFor(
    cdp,
    "roving follows click",
    `document.querySelector(${quote(tabSel(notes))}).tabIndex === 0 && document.querySelector(${quote(tabSel(preview))}).tabIndex === -1`,
  );

  // Arrow keys move focus and activate, wrapping at both ends; Home/End jump to the ends.
  const focusIs = (path) =>
    `document.activeElement === document.querySelector(${quote(tabSel(path))})`;
  await t.pressKey("ArrowLeft", "ArrowLeft", 37);
  await waitFor(cdp, "ArrowLeft wraps to last", `${selectedIs(preview)} && ${focusIs(preview)}`);
  await t.pressKey("ArrowRight", "ArrowRight", 39);
  await waitFor(cdp, "ArrowRight wraps to first", `${selectedIs(notes)} && ${focusIs(notes)}`);
  await t.pressKey("ArrowRight", "ArrowRight", 39);
  await waitFor(cdp, "ArrowRight moves on", `${selectedIs(scratch)} && ${focusIs(scratch)}`);
  await t.pressKey("End", "End", 35);
  await waitFor(cdp, "End jumps last", `${selectedIs(preview)} && ${focusIs(preview)}`);
  await t.pressKey("Home", "Home", 36);
  await waitFor(cdp, "Home jumps first", `${selectedIs(notes)} && ${focusIs(notes)}`);
  receipts.keyboard = true;

  // Activation from outside the strip hands the single Tab stop to the newly selected tab.
  await evaluate(cdp, "move focus off the strip", "document.activeElement?.blur()");
  await t.pressKey("Tab", "Tab", 9, 2);
  await waitFor(
    cdp,
    "off-strip activation owns roving slot",
    `${selectedIs(scratch)} && document.querySelector(${quote(tabSel(scratch))}).tabIndex === 0 && document.querySelector(${quote(tabSel(notes))}).tabIndex === -1`,
  );
  await t.ui.click(tabSel(notes));
  await waitFor(cdp, "notes reselected", selectedIs(notes));
  receipts.offStripRoving = true;

  // Middle-click closes a background tab without activating it or moving the selection.
  await t.middleClick(tabSel(scratch), "scratch tab");
  await waitFor(cdp, "middle click closes", `!document.querySelector(${quote(tabSel(scratch))})`);
  assert((await t.selectedPath()) === notes, "Middle-click changed the selection");
  // The tab's own × closes through the same flow.
  await t.closeTab(preview);
  await waitFor(cdp, "x closes", `!document.querySelector(${quote(tabSel(preview))})`);
  assert((await t.selectedPath()) === notes, "Closing another tab moved the selection");
  receipts.close = true;

  // Sidebar actions never leak into the strip, even with the sidebar collapsed.
  await t.ui.click('button[aria-label="Collapse sidebar"]');
  await waitFor(cdp, "rail shown", `${sidebarMode()} === 'rail'`);
  assert(
    await t.q(
      "strip owns no sidebar actions",
      `(() => {
        const strip = document.querySelector('.vr-tabstrip');
        return !!strip && !strip.querySelector('button[aria-label="New document"]') && !strip.querySelector('button[aria-label^="Show sidebar"]') && !strip.querySelector('button[title="New document"]');
      })()`,
    ),
    "Sidebar actions leaked into the tab strip",
  );
  await t.ui.click('button[aria-label^="Show sidebar"]');
  await waitFor(cdp, "sidebar restored", `${sidebarMode()} === 'expanded'`);

  // Overview bulk-close warns about unsaved tabs: edit scratch.txt, then filter to it.
  await t.ui.click(recentRow(scratch));
  await waitFor(cdp, "scratch reopened", selectedIs(scratch));
  await t.typeInto(`${ACTIVE} .cm-content`, "unsaved edit for overview");
  await waitFor(
    cdp,
    "scratch dirty",
    `!!document.querySelector(${quote(`${tabSel(scratch)}.vr-tab-dirty`)})`,
  );
  await t.ui.click('button[aria-label="Show all tabs"]');
  await waitFor(
    cdp,
    "overview opens",
    `document.activeElement?.getAttribute('aria-label') === 'Search open tabs'`,
  );
  await t.typeInto('input[aria-label="Search open tabs"]', "scratch");
  await waitFor(
    cdp,
    "unsaved hint on bulk close",
    `document.querySelector('.vr-ov-close')?.textContent.trim() === 'Close 1 tab · 1 unsaved, will ask'`,
  );
  await t.ui.click(".vr-ov-close");
  await waitFor(
    cdp,
    "close asks first",
    `!!document.querySelector('[role="alertdialog"][aria-label="Save changes before closing?"]')`,
  );
  assert(
    !!(await t.q("scratch still open", `!!document.querySelector(${quote(tabSel(scratch))})`)),
    "Unsaved tab closed without asking",
  );
  await t.ui.button("Cancel", '[role="alertdialog"][aria-label="Save changes before closing?"]');
  receipts.overviewHint = true;

  // Closing every document leaves the strip (tablist + overview) in place, with zero tabs.
  await t.closeTab(scratch);
  await waitFor(
    cdp,
    "chooser for dirty close",
    `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
  );
  await t.ui.button("Don't save", '[role="alertdialog"][aria-label="Save changes?"]');
  await waitFor(cdp, "scratch closed", `!document.querySelector(${quote(tabSel(scratch))})`);
  await t.closeTab(notes);
  await waitFor(cdp, "all tabs closed", `document.querySelectorAll('${TAB}').length === 0`);
  assert(
    await t.q(
      "empty strip",
      `!!document.querySelector('[role="tablist"][aria-label="Open documents"]') && !!document.querySelector('button[aria-label="Show all tabs"]') && document.querySelectorAll('[role="tab"]').length === 0`,
    ),
    "Empty strip lost its tablist or overview",
  );
  receipts.empty = true;
  return receipts;
}

const MENU_ITEMS = `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((el) => el.textContent.trim().replace(/(⌘|Ctrl)[^]*$/, '').trim())`;

// Open an in-window document menu by label and return its items (✓ prefix marks the active item).
async function openMenu(t, cdp, label) {
  await t.ui.click(`button[aria-haspopup="menu"][aria-label^=${quote(label)}]`);
  await waitFor(
    cdp,
    `${label} menu`,
    `document.querySelectorAll('[role="menu"] [role="menuitem"]').length > 0`,
  );
  return t.q(`${label} items`, MENU_ITEMS);
}
// Menu items carry a ✓ prefix and shortcut hint, so pick by cleaned label and click for real.
async function pickMenuItem(t, name) {
  const found = await t.q(
    `mark ${name}`,
    `(() => {
      for (const el of document.querySelectorAll('[data-qa-pick]')) el.removeAttribute('data-qa-pick');
      const el = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((node) => node.textContent.trim().replace(/^✓/, '').replace(/(⌘|Ctrl)[^]*$/, '').trim() === ${JSON.stringify(name)});
      if (!el) return false;
      el.setAttribute('data-qa-pick', '1');
      return true;
    })()`,
  );
  assert(found, `Menu item missing: ${name}`);
  await t.ui.click('[role="menu"] [data-qa-pick]');
}
async function closeMenu(t, cdp) {
  await t.pressKey("Escape", "Escape", 27);
  await waitFor(cdp, "menu closed", `document.querySelectorAll('[role="menu"]').length === 0`);
}
async function runMenuItem(t, cdp, menu, item) {
  await openMenu(t, cdp, menu);
  await pickMenuItem(t, item);
  await waitFor(
    cdp,
    `${menu} menu dismissed`,
    `document.querySelectorAll('[role="menu"]').length === 0`,
  );
}
const activeItem = (items, name) => items.includes(`✓${name}`);
const SAVE_ITEMS = ["Save", "Save As…", "Print", "Close"];

// Document menus and mode controls per format: which actions each document offers, their current
// state, and what choosing them does to the document view.
export async function runChromeDocumentMenus(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  const sourceVisible = `(() => { const el = document.querySelector('${ACTIVE} .cm-content'); const r = el?.getBoundingClientRect(); return !!el && !el.closest('[aria-hidden="true"]') && !!r && r.width > 0 && r.height > 0; })()`;

  // Markdown: full edit set, a Raw source view switch that reports its state, and view toggles.
  await t.boot("md");
  await waitFor(
    cdp,
    "md live editor",
    `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
  );
  const mdFile = await openMenu(t, cdp, "File");
  assert(
    JSON.stringify(mdFile) === JSON.stringify(SAVE_ITEMS),
    `Markdown File menu: ${JSON.stringify(mdFile)}`,
  );
  await closeMenu(t, cdp);
  const mdEdit = await openMenu(t, cdp, "Edit");
  assert(
    JSON.stringify(mdEdit) ===
      JSON.stringify(["Undo", "Redo", "Cut", "Copy", "Paste", "Select all"]),
    `Markdown Edit menu: ${JSON.stringify(mdEdit)}`,
  );
  await closeMenu(t, cdp);
  const mdView = await openMenu(t, cdp, "View");
  assert(
    JSON.stringify(mdView) === JSON.stringify(["Raw source", "✓Spell check", "✓Word wrap"]),
    `Markdown View menu: ${JSON.stringify(mdView)}`,
  );
  await pickMenuItem(t, "Raw source");
  await waitFor(
    cdp,
    "Raw source opens source",
    `${sourceVisible} && document.querySelector('button[aria-label="Show raw Markdown source"]')?.getAttribute('aria-pressed') === 'true'`,
  );
  const mdViewSource = await openMenu(t, cdp, "View");
  assert(
    activeItem(mdViewSource, "Return to live editor"),
    `View menu does not report source state: ${JSON.stringify(mdViewSource)}`,
  );
  await pickMenuItem(t, "Return to live editor");
  await waitFor(
    cdp,
    "live editor restored",
    `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]') && document.querySelector('button[aria-label="Show live editor"]')?.getAttribute('aria-pressed') === 'true'`,
  );
  // Spell check toggles its checked state.
  await runMenuItem(t, cdp, "View", "Spell check");
  const afterSpell = await openMenu(t, cdp, "View");
  assert(
    !activeItem(afterSpell, "Spell check") && afterSpell.includes("Spell check"),
    `Spell check state: ${JSON.stringify(afterSpell)}`,
  );
  await pickMenuItem(t, "Spell check");
  await waitFor(cdp, "menu dismissed", `document.querySelectorAll('[role="menu"]').length === 0`);
  receipts.markdown = { mdFile, mdEdit, mdView };

  // MDX: Preview | Source switch in the document bar and the View menu agree.
  await t.boot("mdx", { clear: false });
  await waitFor(cdp, "mdx preview", `!!document.querySelector('iframe[title="MDX preview"]')`);
  await t.ui.click('button[aria-label="Show MDX source"]');
  await waitFor(
    cdp,
    "MDX source shown",
    `${sourceVisible} && document.querySelector('button[aria-label="Show MDX source"]')?.getAttribute('aria-pressed') === 'true'`,
  );
  const mdxView = await openMenu(t, cdp, "View");
  assert(
    activeItem(mdxView, "Source") && mdxView.includes("Preview"),
    `MDX View menu: ${JSON.stringify(mdxView)}`,
  );
  await pickMenuItem(t, "Preview");
  await waitFor(
    cdp,
    "MDX preview restored",
    `!!document.querySelector('iframe[title="MDX preview"]') && document.querySelector('button[aria-label="Show MDX preview"]')?.getAttribute('aria-pressed') === 'true'`,
  );
  receipts.mdx = { view: mdxView };

  // Plain text: File/Edit/View with only the two editor toggles in View.
  await t.boot("txt", { clear: false });
  const txtView = await openMenu(t, cdp, "View");
  assert(
    JSON.stringify(txtView) === JSON.stringify(["✓Spell check", "✓Word wrap"]),
    `Text View menu: ${JSON.stringify(txtView)}`,
  );
  await closeMenu(t, cdp);

  // HTML: Interactive/Safe pair with a matching scripts switch.
  await t.boot("html", { clear: false });
  const htmlView = await openMenu(t, cdp, "View");
  assert(
    activeItem(htmlView, "Interactive") && htmlView.includes("Safe"),
    `HTML View menu: ${JSON.stringify(htmlView)}`,
  );
  await pickMenuItem(t, "Safe");
  await waitFor(
    cdp,
    "Safe applied",
    `document.querySelector('button[role="switch"][aria-label^="Scripts"]')?.getAttribute('aria-checked') === 'false'`,
  );
  const htmlSafe = await openMenu(t, cdp, "View");
  assert(
    activeItem(htmlSafe, "Safe") && htmlSafe.includes("Interactive"),
    `HTML Safe state: ${JSON.stringify(htmlSafe)}`,
  );
  await pickMenuItem(t, "Interactive");
  await waitFor(
    cdp,
    "Interactive applied",
    `document.querySelector('button[role="switch"][aria-label^="Scripts"]')?.getAttribute('aria-checked') === 'true'`,
  );
  receipts.html = { htmlView, htmlSafe };

  // PDF and image: File only; the image adds external editing; neither has Edit/View menus.
  await t.boot("pdf", { clear: false });
  const pdfMenus = await t.q(
    "pdf menus",
    `[...document.querySelectorAll('[data-vr-sidebar-titlebar] button[aria-haspopup="menu"]')].map((el) => el.getAttribute('aria-label'))`,
  );
  assert(JSON.stringify(pdfMenus) === '["File"]', `PDF menus: ${JSON.stringify(pdfMenus)}`);
  await t.boot("image", { clear: false });
  const imageMenus = await t.q(
    "image menus",
    `[...document.querySelectorAll('[data-vr-sidebar-titlebar] button[aria-haspopup="menu"]')].map((el) => el.getAttribute('aria-label'))`,
  );
  assert(JSON.stringify(imageMenus) === '["File"]', `Image menus: ${JSON.stringify(imageMenus)}`);
  const imageFile = await openMenu(t, cdp, "File");
  assert(
    imageFile.includes("Edit image externally…"),
    `Image File menu: ${JSON.stringify(imageFile)}`,
  );
  await closeMenu(t, cdp);
  receipts.binary = { pdfMenus, imageFile };

  // DOCX while editing: File, Format and Insert menus with their full action sets.
  await t.boot("txt", { clear: false });
  await t.ui.button("New", "aside");
  await t.ui.button("New DOCX");
  await waitFor(
    cdp,
    "docx editor",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages') && !!document.querySelector('button[title="Insert table"]')`,
    30_000,
  );
  await waitFor(
    cdp,
    "docx menus",
    `!!document.querySelector('button[aria-haspopup="menu"][aria-label^="Insert"]')`,
  );
  const docxFile = await openMenu(t, cdp, "File");
  assert(
    JSON.stringify(docxFile) ===
      JSON.stringify(["Save", "Save As…", "Page setup…", "Print", "Close"]),
    `DOCX File: ${JSON.stringify(docxFile)}`,
  );
  await closeMenu(t, cdp);
  const docxFormat = await openMenu(t, cdp, "Format");
  assert(
    JSON.stringify(docxFormat) ===
      JSON.stringify([
        "Bold",
        "Italic",
        "Underline",
        "Strikethrough",
        "Superscript",
        "Subscript",
        "Clear formatting",
      ]),
    `DOCX Format: ${JSON.stringify(docxFormat)}`,
  );
  await closeMenu(t, cdp);
  const docxInsert = await openMenu(t, cdp, "Insert");
  assert(
    JSON.stringify(docxInsert) ===
      JSON.stringify(["Table (3 × 3)", "Image…", "Link…", "Page break", "Table of contents"]),
    `DOCX Insert: ${JSON.stringify(docxInsert)}`,
  );
  await pickMenuItem(t, "Table (3 × 3)");
  await waitFor(
    cdp,
    "table inserted",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages .layout-table')`,
  );
  receipts.docx = { docxFile, docxFormat, docxInsert };
  return receipts;
}

// Titlebar: where the document menus and mode controls live on each platform, traffic-light
// clearance only for a collapsed macOS sidebar, and the empty-window titlebar.
export async function runChromeToolbar(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  const menusIn = (container) =>
    `!!document.querySelector('${container} button[aria-haspopup="menu"][aria-label^="File"]')`;
  const lights = `(() => { const el = document.querySelector('.vr-tabstrip-lead-lights'); const r = el?.getBoundingClientRect(); return {present: !!el, width: r?.width ?? 0}; })()`;

  for (const platform of ["windows", "mac"]) {
    await t.boot(`html&qaPlatform=${platform}`);
    await waitFor(cdp, `${platform} html pane`, `!!document.querySelector('${ACTIVE}')`);
    // Expanded sidebar hosts the document menus in its titlebar row; the toolbar does not.
    assert(
      await t.q(
        `${platform} expanded menus`,
        `${menusIn('aside[data-vr-sidebar="expanded"] [data-vr-sidebar-titlebar]')} && !${menusIn("header")}`,
      ),
      `${platform}: expanded sidebar does not host the document menus`,
    );
    const fileTitle = await t.q(
      `${platform} File title`,
      `document.querySelector('button[aria-haspopup="menu"][aria-label^="File"]').title`,
    );
    assert(
      platform === "windows" ? fileTitle === "File (Alt+F)" : fileTitle === "File",
      `${platform}: File menu title ${fileTitle}`,
    );
    assert(
      (await t.q("expanded lights", lights)).present === false,
      `${platform}: traffic-light spacer shown with sidebar open`,
    );

    // Collapsed: menus move into the titlebar; only macOS reserves room for the traffic lights.
    await t.ui.click('button[aria-label="Collapse sidebar"]');
    await waitFor(cdp, `${platform} collapsed`, `${sidebarMode()} === 'rail'`);
    await waitFor(cdp, `${platform} menus in titlebar`, `${menusIn("header")}`);
    const collapsedLights = await t.q("collapsed lights", lights);
    if (platform === "mac")
      assert(
        collapsedLights.present && collapsedLights.width > 0,
        `mac: no traffic-light clearance: ${JSON.stringify(collapsedLights)}`,
      );
    else assert(!collapsedLights.present, `windows: traffic-light spacer present`);
    // No custom window controls are drawn by the page chrome.
    assert(
      await t.q(
        "no window buttons",
        `!document.querySelector('header button[aria-label="Minimize"], header button[aria-label="Maximize"], header button[aria-label="Close"]')`,
      ),
      `${platform}: unexpected custom window controls in browser chrome`,
    );

    // Mode controls (HTML scripts switch) live in the document bar's right cluster beside the
    // view tools, never in the titlebar, which prints no mode words.
    const layout = await t.q(
      "mode controls",
      `(() => {
        const header = document.querySelector('header');
        const bar = document.querySelector('[data-vr-doc-bar]');
        const sw = bar?.querySelector('button[role="switch"][aria-label^="Scripts"]');
        const tools = bar?.querySelector('button[aria-label="Text size"]');
        return {
          switchInBar: !!sw,
          switchOutsideHeader: !header.querySelector('button[role="switch"]'),
          besideTools: !!sw && !!tools && sw.getBoundingClientRect().right <= tools.getBoundingClientRect().left,
          rightHalf: !!sw && sw.getBoundingClientRect().left > innerWidth / 2,
          tabTitle: header.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('aria-label'),
          words: /interactive|safe/i.test(header.innerText),
        };
      })()`,
    );
    assert(
      layout.switchInBar &&
        layout.switchOutsideHeader &&
        layout.besideTools &&
        layout.rightHalf &&
        layout.tabTitle === "local-preview.html" &&
        !layout.words,
      `${platform}: document bar layout ${JSON.stringify(layout)}`,
    );
    receipts[platform] = { fileTitle, collapsedLights, layout };
  }

  // No document: the titlebar shows no product name (the wordmark lives in the sidebar footer).
  await t.boot("txt");
  await t.ui.click(`${SELECTED_TAB} .vr-tab-x`);
  await waitFor(cdp, "all tabs closed", `document.querySelectorAll('${TAB}').length === 0`);
  assert(
    await t.q(
      "titlebar name",
      `!/ViewRight/.test(document.querySelector('header').innerText) && document.querySelector('[data-vr-sidebar-footer-brand]')?.textContent === 'ViewRight'`,
    ),
    "Titlebar prints the app name with no document open",
  );
  receipts.empty = true;
  return receipts;
}

const WEB_PAGE =
  "<!doctype html><html><body><h1>Web preview fixture</h1><p>read only page</p></body></html>";

// Every editable format opens ready to edit and saveable with no Read/Edit switch; a live web
// preview stays read-only with no document menus.
export async function runChromeReadEdit(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  const switchLabels = `[...document.querySelectorAll('button, [role="switch"], [role="tab"]')].filter((el) => /^(read|edit)( mode)?$/i.test(el.getAttribute('aria-label') ?? el.textContent.trim()) && !el.closest('#vr-doc-pane') && !el.closest('[role="menu"]') && el.getAttribute('aria-haspopup') !== 'menu').map((el) => el.outerHTML.slice(0, 80))`;
  for (const doc of ["md", "mdx", "txt", "html", "pdf", "image"]) {
    await t.boot(doc, { clear: false });
    await waitFor(cdp, `${doc} pane`, `!!document.querySelector('${ACTIVE}')`);
    const file = await openMenu(t, cdp, "File");
    assert(
      file.includes("Save") && file.includes("Save As…"),
      `${doc} is not saveable: ${JSON.stringify(file)}`,
    );
    await closeMenu(t, cdp);
    const switches = await t.q("mode switch", switchLabels);
    assert(switches.length === 0, `${doc} exposes a Read/Edit switch: ${JSON.stringify(switches)}`);
    receipts[doc] = file;
  }
  // Surfaces that accept typing open editable immediately.
  await t.boot("txt", { clear: false });
  await waitFor(
    cdp,
    "text editor",
    `document.querySelector('${ACTIVE} .cm-content')?.getAttribute('contenteditable') === 'true'`,
  );
  await t.boot("md", { clear: false });
  await waitFor(
    cdp,
    "markdown editor",
    `document.querySelector('${ACTIVE} .ProseMirror')?.getAttribute('contenteditable') === 'true'`,
  );
  await t.boot("txt", { clear: false });
  await t.ui.button("New", "aside");
  await pickMenuItem(t, "New DOCX");
  await waitFor(
    cdp,
    "docx editor",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages') && !!document.querySelector('button[title="Insert table"]')`,
    30_000,
  );
  const docxFile = await openMenu(t, cdp, "File");
  assert(docxFile.includes("Save"), `DOCX is not saveable: ${JSON.stringify(docxFile)}`);
  await closeMenu(t, cdp);
  receipts.docx = docxFile;

  // Web preview: read-only, no editor, no document menus.
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
    });
    response.end(WEB_PAGE);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    await t.boot("txt", { clear: false });
    await t.ui.button("New", "aside");
    await pickMenuItem(t, "Open URL…");
    await t.ui.replace(
      'input[placeholder^="e.g. localhost:5173"]',
      `http://127.0.0.1:${address.port}/page.html`,
    );
    await t.ui.button("Open", '[role="dialog"][aria-label="Open URL"]');
    await waitFor(
      cdp,
      "web preview mounted",
      `!!document.querySelector('${ACTIVE} iframe[title="Live URL preview"]')`,
      30_000,
    );
    const web = await t.q(
      "web read-only",
      `(() => {
        const pane = document.querySelector('${ACTIVE}');
        return {
          menus: document.querySelectorAll('[data-vr-sidebar-titlebar] button[aria-haspopup="menu"]').length,
          editors: pane.querySelectorAll('.cm-content, .ProseMirror, [contenteditable="true"], textarea').length,
          webTab: document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath.startsWith('web:') ?? false,
        };
      })()`,
    );
    assert(
      web.menus === 0 && web.editors === 0 && web.webTab,
      `Web preview is not read-only: ${JSON.stringify(web)}`,
    );
    receipts.web = web;
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  return receipts;
}

const MENU_LABELS = `[...document.querySelectorAll('[role="menu"][aria-label="Document actions"] [role="menuitem"]')].map((el) => el.textContent.trim())`;
const MENU_DISABLED = `[...document.querySelectorAll('[role="menu"][aria-label="Document actions"] [role="menuitem"]')].filter((el) => el.disabled).map((el) => el.textContent.trim())`;
const docMenuOpen = `!!document.querySelector('[role="menu"][aria-label="Document actions"]')`;

// Document surface context menu: opens only on document content, offers the right edit set for
// editable vs read-only surfaces, runs Copy contents, and fits a tiny viewport.
export async function runChromeDocumentContextMenu(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  await cdp.send("Browser.grantPermissions", {
    permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
  });
  async function dismiss() {
    await t.pressKey("Escape", "Escape", 27);
    await waitFor(cdp, "document menu dismissed", `!${docMenuOpen}`);
  }
  async function openAt(selector, label) {
    await t.rightClick(selector, label);
    await waitFor(cdp, `document menu over ${label}`, docMenuOpen);
  }
  // Native menu is suppressed on a document surface: the right-click's default is prevented.
  await t.boot("txt");
  await waitFor(cdp, "text editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await evaluate(
    cdp,
    "record contextmenu default",
    `window.__ctxPrevented = null; window.addEventListener('contextmenu', (e) => { window.__ctxPrevented = e.defaultPrevented; });`,
  );
  const editor = `${ACTIVE} .cm-content`;
  await t.ui.click(editor);
  await openAt(editor, "text editor");
  assert(
    (await t.q("default prevented", "window.__ctxPrevented")) === true,
    "Right-click did not suppress the native menu",
  );

  // Editable surface, no selection: Cut/Copy disabled; Paste, Select all and Copy contents enabled.
  const items = await t.q("editable items", MENU_LABELS);
  assert(
    JSON.stringify(items) ===
      JSON.stringify(["Cut", "Copy", "Paste", "Select all", "Copy contents"]),
    `Editable menu: ${JSON.stringify(items)}`,
  );
  assert(
    JSON.stringify(await t.q("disabled", MENU_DISABLED)) === JSON.stringify(["Cut", "Copy"]),
    "Cut/Copy must be disabled without a selection",
  );
  // The divider sits right before Select all.
  assert(
    await t.q(
      "separator before Select all",
      `(() => {
        const wrappers = [...document.querySelectorAll('[role="menu"][aria-label="Document actions"] > div')];
        const at = wrappers.findIndex((el) => el.textContent.trim() === 'Select all');
        return at > 0 && !!wrappers[at].querySelector('.h-px') && wrappers.filter((el) => el.querySelector('.h-px')).length === 1;
      })()`,
    ),
    "Divider is not placed before Select all",
  );
  // Select all then re-open: everything is enabled and the editor holds the selection.
  await pickDocMenu(t, "Select all");
  await waitFor(cdp, "menu closed after Select all", `!${docMenuOpen}`);
  await openAt(editor, "selected editor");
  assert(
    JSON.stringify(await t.q("disabled after select", MENU_DISABLED)) === "[]",
    "Cut/Copy stay disabled with a selection",
  );
  // Copy contents copies the whole document and closes the menu.
  await pickDocMenu(t, "Copy contents");
  await waitFor(
    cdp,
    "copy confirmation",
    `${toastTexts}.some((text) => text.includes('Document contents copied'))`,
  );
  assert(!(await t.q("menu closed", docMenuOpen)), "Menu stayed open after Copy contents");
  assert(
    (await evaluate(cdp, "clipboard", "navigator.clipboard.readText()")).startsWith(
      "Plain text QA",
    ),
    "Clipboard does not hold the document text",
  );
  receipts.editable = items;

  // Read-only region of a text format (the page margin beside the Markdown editor): Copy,
  // Select all and Copy contents, but no Cut/Paste.
  await t.boot("md");
  const plane = `#vr-doc-pane`;
  await waitFor(cdp, "markdown editor", `!!document.querySelector('${ACTIVE} .ProseMirror')`);
  const margin = await t.q(
    "page margin point",
    `(() => {
      const pm = document.querySelector('${ACTIVE} .ProseMirror').getBoundingClientRect();
      const plane = document.querySelector('${plane}').getBoundingClientRect();
      const x = (pm.right + plane.right) / 2;
      const y = plane.top + plane.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, inPm: !!hit?.closest('.ProseMirror'), inPlane: !!hit?.closest('[data-vr-content-plane]'), gap: plane.right - pm.right };
    })()`,
  );
  assert(
    margin.gap > 4 && !margin.inPm && margin.inPlane,
    `No read-only margin to test: ${JSON.stringify(margin)}`,
  );
  await rightClickAt(cdp, margin.x, margin.y);
  await waitFor(cdp, "document menu over margin", docMenuOpen);
  const readOnly = await t.q("read-only items", MENU_LABELS);
  assert(
    JSON.stringify(readOnly) === JSON.stringify(["Copy", "Select all", "Copy contents"]),
    `Read-only menu: ${JSON.stringify(readOnly)}`,
  );
  assert(
    JSON.stringify(await t.q("read-only disabled", MENU_DISABLED)) === '["Copy"]',
    "Read-only Copy must be disabled without a selection",
  );
  await dismiss();
  receipts.readOnly = readOnly;

  // Chrome never opens the document menu.
  await t.rightClick("aside", "sidebar");
  await waitForAnimationFrames(cdp, "chrome right-click settle", 10);
  assert(!(await t.q("chrome menu", docMenuOpen)), "Document menu opened over app chrome");
  await t.rightClick("header", "titlebar");
  await waitForAnimationFrames(cdp, "titlebar right-click settle", 10);
  assert(!(await t.q("titlebar menu", docMenuOpen)), "Document menu opened over the titlebar");

  // HTML preview iframe keeps its own menu: ours stays closed.
  await t.boot("html");
  await waitFor(cdp, "html frame", `!!document.querySelector('${ACTIVE} iframe')`);
  await t.rightClick(`${ACTIVE} iframe`, "html frame");
  await waitForAnimationFrames(cdp, "iframe right-click settle", 10);
  assert(!(await t.q("iframe menu", docMenuOpen)), "Document menu opened over the HTML preview");
  receipts.guarded = true;

  // Formats without whole-document text omit Copy contents (PDF surface).
  await t.boot("pdf");
  await waitFor(
    cdp,
    "pdf surface",
    `!!document.querySelector('#vr-doc-pane .textLayer span')`,
    45_000,
  );
  await openAt("#vr-doc-pane", "pdf surface");
  const pdfItems = await t.q("pdf items", MENU_LABELS);
  assert(
    JSON.stringify(pdfItems) === JSON.stringify(["Copy", "Select all"]),
    `PDF menu: ${JSON.stringify(pdfItems)}`,
  );
  assert(
    JSON.stringify(await t.q("pdf disabled", MENU_DISABLED)) === '["Copy"]',
    "PDF Copy must be disabled without a selection",
  );
  await dismiss();
  // Selecting PDF text enables Copy on the same read-only menu.
  const span = "#vr-doc-pane .textLayer span";
  await waitFor(cdp, "pdf text layer", `!!document.querySelector('${span}')`, 30_000);
  const word = await t.rect(span, "pdf text");
  for (const clickCount of [1, 2]) {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: word.left + 10,
      y: word.y,
      button: "left",
      buttons: 1,
      clickCount,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: word.left + 10,
      y: word.y,
      button: "left",
      buttons: 0,
      clickCount,
    });
  }
  await waitFor(cdp, "pdf text selected", `!window.getSelection().isCollapsed`);
  await rightClickAt(cdp, word.left + 10, word.y);
  await waitFor(cdp, "pdf menu with selection", docMenuOpen);
  assert(
    JSON.stringify(await t.q("pdf selected disabled", MENU_DISABLED)) === "[]",
    "PDF Copy stays disabled with selected text",
  );
  await dismiss();
  receipts.pdf = pdfItems;

  // Tiny viewport: the menu stays inside it, compact and scrollable.
  await t.boot("txt");
  await waitFor(cdp, "editor before resize", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 220,
    height: 170,
    deviceScaleFactor: 1,
    mobile: false,
  });
  try {
    await waitForAnimationFrames(cdp, "small viewport layout", 6);
    const spot = await t.rect("#vr-doc-pane");
    assert(
      spot.bottom >= 133 && spot.top <= 131,
      `Tiny viewport plane misses the click point: ${JSON.stringify(spot)}`,
    );
    await rightClickAt(cdp, 212, 132);
    await waitFor(cdp, "menu in tiny viewport", docMenuOpen);
    const fit = await t.q(
      "tiny viewport menu",
      `(() => {
        const menu = document.querySelector('[role="menu"][aria-label="Document actions"]');
        const r = menu.getBoundingClientRect();
        const style = getComputedStyle(menu);
        const item = menu.querySelector('[role="menuitem"]');
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight, overflowY: style.overflowY, scrolls: menu.scrollHeight > menu.clientHeight, itemFont: parseFloat(getComputedStyle(item).fontSize) };
      })()`,
    );
    assert(spot.w > 0, "Document plane vanished in tiny viewport");
    assert(
      fit.left >= 8 - 0.5 &&
        fit.top >= 8 - 0.5 &&
        fit.right <= fit.vw - 8 + 0.5 &&
        fit.bottom <= fit.vh - 8 + 0.5 &&
        (fit.overflowY === "auto" || fit.overflowY === "scroll") &&
        fit.itemFont <= 12,
      `Tiny viewport menu: ${JSON.stringify(fit)}`,
    );
    receipts.tiny = fit;
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
  }
  return receipts;
}

async function rightClickAt(cdp, x, y) {
  await mouseMove(cdp, x, y);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "right",
    buttons: 2,
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "right",
    buttons: 0,
    clickCount: 1,
  });
}

async function pickDocMenu(t, name) {
  const found = await t.q(
    `mark ${name}`,
    `(() => {
      for (const el of document.querySelectorAll('[data-qa-pick]')) el.removeAttribute('data-qa-pick');
      const el = [...document.querySelectorAll('[role="menu"][aria-label="Document actions"] [role="menuitem"]')].find((node) => node.textContent.trim() === ${JSON.stringify(name)});
      if (!el) return false;
      el.setAttribute('data-qa-pick', '1');
      return true;
    })()`,
  );
  assert(found, `Document menu item missing: ${name}`);
  await t.ui.click('[role="menu"][aria-label="Document actions"] [data-qa-pick]');
}

const cssVar = (name) => `document.documentElement.style.getPropertyValue(${quote(name)})`;
const AA = 'button[aria-label="Text size"]';

// Document tools (Aa popover): reading font, content width mode persistence, source surfaces;
// plus the status-row autosave switch.
export async function runChromeDocumentTools(cdp, navigate) {
  const t = toolkit(cdp, navigate);
  const receipts = {};
  const openAa = async () => {
    await t.ui.click(AA);
    await waitFor(cdp, "Aa popover", `!!document.querySelector('#vr-aa-popover')`);
  };
  const closeAa = async () => {
    await t.pressKey("Escape", "Escape", 27);
    await waitFor(cdp, "Aa popover closed", `!document.querySelector('#vr-aa-popover')`);
  };

  // Reading font: changes the document font only; monospace faces are not offered.
  await t.boot("md");
  await waitFor(cdp, "markdown pane", `!!document.querySelector('${ACTIVE} .ProseMirror')`);
  await openAa();
  const fonts = await t.q(
    "reading fonts",
    `[...document.querySelectorAll('#vr-aa-popover [role="radio"]')].map((el) => ({name: el.textContent.replace('✓', '').trim(), checked: el.getAttribute('aria-checked')}))`,
  );
  assert(
    fonts.some((f) => f.name === "Sentient" && f.checked === "true") &&
      !fonts.some((f) => f.name === "JetBrains Mono"),
    `Reading fonts: ${JSON.stringify(fonts)}`,
  );
  const appFontBefore = await t.q("app font before", cssVar("--app-font"));
  await t.ui.button("Geist", "#vr-aa-popover");
  const afterFont = await t.q(
    "font after pick",
    `(() => ({checked: [...document.querySelectorAll('#vr-aa-popover [role="radio"]')].filter((el) => el.getAttribute('aria-checked') === 'true').map((el) => el.textContent.replace('✓', '').trim()), doc: ${cssVar("--doc-font")}, app: ${cssVar("--app-font")}}))()`,
  );
  assert(
    afterFont.checked.length === 1 && afterFont.checked[0] === "Geist",
    `Font not selected: ${JSON.stringify(afterFont)}`,
  );
  assert(
    afterFont.doc === "'Geist', system-ui, sans-serif",
    `Document font var does not follow the pick: ${JSON.stringify(afterFont)}`,
  );
  assert(
    afterFont.app === appFontBefore,
    `Interface font changed with the document font: ${JSON.stringify(afterFont)}`,
  );
  await closeAa();
  receipts.font = afterFont;

  // Existing settings without a width mode default to full width; Reading column is opt-in,
  // reveals its slider at the saved width and persists the choice.
  await t.boot("md", { local: { "vr.settings.v1": JSON.stringify({ readingWidthPx: 900 }) } });
  await waitFor(cdp, "markdown pane (width)", `!!document.querySelector('${ACTIVE} .ProseMirror')`);
  await openAa();
  const pressed = (name) =>
    `[...document.querySelectorAll('#vr-aa-popover button[aria-pressed]')].find((el) => el.textContent.trim() === ${quote(name)})?.getAttribute('aria-pressed')`;
  assert(
    (await t.q("full pressed", pressed("Full width"))) === "true",
    "Full width is not the default",
  );
  assert(
    (await t.q("full measure", cssVar("--doc-measure"))) === "100cqi",
    "Full width measure not applied",
  );
  assert(
    await t.q("no slider", `!document.querySelector('input[aria-label="Reading column width"]')`),
    "Slider shown in full width",
  );
  await t.ui.button("Reading column", "#vr-aa-popover");
  await waitFor(
    cdp,
    "column mode",
    `${pressed("Reading column")} === 'true' && document.querySelector('input[aria-label="Reading column width"]')?.value === '900' && ${cssVar("--doc-measure")} === '900px'`,
  );
  await t.ui.button("Full width", "#vr-aa-popover");
  await waitFor(
    cdp,
    "full again",
    `${cssVar("--doc-measure")} === '100cqi' && JSON.parse(localStorage.getItem('vr.settings.v1')).readingWidthMode === 'full'`,
  );
  await closeAa();

  // An explicitly saved reading column survives a reload.
  await t.boot("md", {
    local: {
      "vr.settings.v1": JSON.stringify({ readingWidthPx: 700, readingWidthMode: "column" }),
    },
  });
  await waitFor(
    cdp,
    "markdown pane (column)",
    `!!document.querySelector('${ACTIVE} .ProseMirror')`,
  );
  await openAa();
  assert(
    (await t.q("column pressed", pressed("Reading column"))) === "true",
    "Saved reading column not restored",
  );
  assert(
    (await t.q("column measure", cssVar("--doc-measure"))) === "700px",
    "Saved column width not applied",
  );
  await closeAa();
  receipts.width = true;

  // Source surfaces keep size controls but offer no reading font.
  await t.ui.click('button[aria-label="Show raw Markdown source"]');
  await waitFor(cdp, "source surface", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await openAa();
  assert(
    await t.q(
      "no font group",
      `!document.querySelector('#vr-aa-popover [role="radiogroup"]') && !!document.querySelector('#vr-aa-popover button[aria-label="Increase text size"]')`,
    ),
    "Source surface offers a reading font group",
  );
  await closeAa();
  receipts.source = true;

  // Autosave switch: off by default; on saves after a pause, off leaves edits unsaved.
  await t.boot("txt");
  const switchSel = 'button[role="switch"][title="Save automatically after you pause"]';
  const editor = `${ACTIVE} .cm-content`;
  await waitFor(
    cdp,
    "autosave switch",
    `document.querySelector('${switchSel}')?.getAttribute('aria-checked') === 'false'`,
  );
  await t.ui.click(switchSel);
  await waitFor(
    cdp,
    "autosave on",
    `document.querySelector('${switchSel}')?.getAttribute('aria-checked') === 'true'`,
  );
  const path = `${QA_ROOT}\\scratch.txt`;
  await t.typeInto(editor, "autosaved by pause");
  await waitFor(
    cdp,
    "autosave persisted edit",
    `window.__viewrightQaText.read(${quote(path)}).content === 'autosaved by pause' && ${toastTexts}.length >= 0 && !document.querySelector('[aria-label="Unsaved changes. Save"]')`,
    20_000,
  );
  await t.ui.click(switchSel);
  await waitFor(
    cdp,
    "autosave off",
    `document.querySelector('${switchSel}')?.getAttribute('aria-checked') === 'false'`,
  );
  await t.typeInto(editor, "manual only");
  await waitFor(
    cdp,
    "unsaved indicator",
    `!!document.querySelector('[aria-label="Unsaved changes. Save"]')`,
  );
  await waitForAnimationFrames(cdp, "autosave idle window", 150);
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  assert(
    (await t.q("disk unchanged", `window.__viewrightQaText.read(${quote(path)}).content`)) ===
      "autosaved by pause" &&
      (await t.q(
        "still unsaved",
        `!!document.querySelector('[aria-label="Unsaved changes. Save"]')`,
      )),
    "Edit saved although autosave is off",
  );
  receipts.autosave = true;
  return receipts;
}
