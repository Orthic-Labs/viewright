import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate,
  evaluateJson,
  key,
  pageNavigate,
  pageReload,
  setEmulatedMedia,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { calls, installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Settings, theme, motion, file-association, update/license and Open URL outcomes, driven through
// the running app in hidden browser QA. Replaces the SettingsPanel/settings/themes/motion/caret/
// chrome/MacFileAssociationsBlock unit cases (ledger: lanes/L3-settings.md).

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_VERSION = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
const SETTINGS_KEY = "vr.settings.v1";
const LICENSE_KEY = "vr.updateLicense.v1";
const UPDATE_CACHE_KEY = "vr.updateCheck.v2";
const SETTINGS = '[role="dialog"]';
const ACTIVE = '[data-vr-pane-state="active"]';
const R2 = "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev";
const WINDOWS_INSTALLER = `${R2}/viewright/installers/windows/current/ViewRight_x64-setup.exe`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function same(actual, expected, message) {
  assert(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
  );
}

async function appUrl(cdp, params) {
  const base = await evaluateJson(cdp, "app origin", "location.origin");
  return `${base}/?${new URLSearchParams(params).toString()}`;
}

async function mounted(cdp, label) {
  await waitFor(cdp, `${label} app mounted`, "!!document.querySelector('[data-vr-content-plane]')");
  await waitForAnimationFrames(cdp, `${label} paint`, 3);
}

async function load(cdp, params, label) {
  await pageNavigate(cdp, await appUrl(cdp, params));
  await mounted(cdp, label);
}

async function openSettings(cdp, ui, section) {
  if (!(await evaluateJson(cdp, "settings open", "!!document.querySelector('[role=dialog]')"))) {
    if (
      await evaluateJson(
        cdp,
        "sidebar collapsed",
        "!!document.querySelector('button[aria-label^=\"Show sidebar\"]')",
      )
    )
      await ui.click('button[aria-label^="Show sidebar"]');
    await ui.click('button[aria-label="Settings"]');
    await waitFor(cdp, "settings dialog", "!!document.querySelector('[role=dialog]')");
  }
  if (section) await ui.button(section, SETTINGS);
}

const storedSettings = (cdp, label) =>
  evaluateJson(
    cdp,
    label,
    `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}")`,
  );

async function snapshotStorage(cdp, keys) {
  return evaluateJson(
    cdp,
    "capture storage",
    `Object.fromEntries(${JSON.stringify(keys)}.map(k=>[k,localStorage.getItem(k)]))`,
  );
}

async function restoreStorage(cdp, snapshot) {
  await evaluate(
    cdp,
    "restore storage",
    `(()=>{const s=${JSON.stringify(snapshot)};for(const [k,v] of Object.entries(s)){if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}})()`,
  ).catch(() => {});
}

// Seeds a stored settings blob, then reloads so the real provider migrates it on startup.
async function reloadWithSettings(cdp, seed, label) {
  await evaluate(
    cdp,
    `seed ${label}`,
    `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(JSON.stringify(seed))})`,
  );
  await pageReload(cdp, { ignoreCache: true });
  await mounted(cdp, label);
}

const cssVar = (cdp, name) =>
  evaluateJson(
    cdp,
    `css ${name}`,
    `document.documentElement.style.getPropertyValue(${JSON.stringify(name)})`,
  );

// ---------------------------------------------------------------------------------------------
// 1. Stored settings migrations and published theme/font tokens
// ---------------------------------------------------------------------------------------------
export async function runSettingsStoreMigrations(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  await navigate("txt");
  await mounted(cdp, "migration");
  const original = await snapshotStorage(cdp, [SETTINGS_KEY]);
  try {
    // Old copper default migrates to the system-following default; a customized copper stays.
    await reloadWithSettings(cdp, { themeId: "ink-copper" }, "copper default");
    await waitFor(
      cdp,
      "copper default migrated",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="auto"`,
    );
    await reloadWithSettings(
      cdp,
      { themeId: "ink-copper", customPrimary: "#C46A3D" },
      "customized copper",
    );
    same((await storedSettings(cdp, "customized copper"))?.themeId, "ink-copper", "custom copper");
    receipts.copper = { migratedDefault: "auto", customKept: "ink-copper" };

    // rgb()/rgba() custom accents publish opacity-aware channel variables.
    await reloadWithSettings(
      cdp,
      {
        themeId: "viewright-paper",
        customPrimary: "rgb(12, 34, 56)",
        customSecondary: "rgba(98, 76, 54, 0.5)",
      },
      "rgb custom colors",
    );
    await waitFor(
      cdp,
      "rgb channels published",
      `document.documentElement.style.getPropertyValue('--copper-rgb')!==''`,
    );
    same(await cssVar(cdp, "--copper-rgb"), "12 34 56", "rgb primary channels");
    same(await cssVar(cdp, "--copper-hi-rgb"), "12 34 56", "rgb primary hover channels");
    same(await cssVar(cdp, "--accent-2-rgb"), "98 76 54", "rgba secondary channels");
    receipts.rgbChannels = true;

    // Paper publishes RGB channels for opacity-aware text and surface utilities.
    await reloadWithSettings(cdp, { themeId: "viewright-paper" }, "paper channels");
    await waitFor(
      cdp,
      "paper channels published",
      `document.documentElement.style.getPropertyValue('--paper-rgb')!==''`,
    );
    same(await cssVar(cdp, "--paper-rgb"), "33 28 24", "paper text channels");
    same(await cssVar(cdp, "--panel-2-rgb"), "243 238 230", "paper panel-2 channels");
    same(await cssVar(cdp, "--chrome-paper-rgb"), "33 28 24", "paper chrome text channels");
    same(await cssVar(cdp, "--chrome-2-rgb"), "224 216 203", "paper chrome-2 channels");
    receipts.paperChannels = true;

    // Fresh install: system UI font, Sentient documents.
    await evaluate(
      cdp,
      "clear settings",
      `localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)})`,
    );
    await pageReload(cdp, { ignoreCache: true });
    await mounted(cdp, "fresh fonts");
    await waitFor(
      cdp,
      "fresh font default persisted",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").fontFamily==="sentient"`,
    );
    same(await cssVar(cdp, "--app-font"), "", "interface stays on the system font");
    same(await cssVar(cdp, "--doc-font"), "'Sentient', Georgia, serif", "document font");
    receipts.freshFonts = true;

    // Old app-font default chain ends on the Sentient document default with all flags set.
    await reloadWithSettings(
      cdp,
      { fontFamily: "sentient", brandDefaultMigrated: true },
      "app-font chain",
    );
    await waitFor(
      cdp,
      "app-font chain migrated",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").appFontInterMigrated===true`,
    );
    const chain = await storedSettings(cdp, "app-font chain");
    same(
      [
        chain.fontFamily,
        chain.docFontMigrated,
        chain.appFontDefaultMigrated,
        chain.appFontInterMigrated,
      ],
      ["sentient", true, true, true],
      "app-font migration chain",
    );
    receipts.fontChain = true;

    // A user still on an old UI-font default moves to Sentient; an explicit choice is kept.
    const migrated = { brandDefaultMigrated: true, appFontDefaultMigrated: true };
    await reloadWithSettings(cdp, { fontFamily: "spline-sans-mono", ...migrated }, "old ui font");
    await waitFor(
      cdp,
      "old UI font moved",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").fontFamily==="sentient"`,
    );
    await reloadWithSettings(cdp, { fontFamily: "geist", ...migrated }, "explicit font");
    await waitFor(
      cdp,
      "explicit font settled",
      `!!localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`,
    );
    same((await storedSettings(cdp, "explicit font")).fontFamily, "geist", "explicit font kept");
    receipts.fontExplicit = true;

    // Removed or split theme ids migrate to current themes and drop the split-theme keys.
    const themeCases = [
      [{ themeId: "parchment-sienna" }, "viewright-paper"],
      [{ themeId: "viewright-night" }, "black-grey"],
      [{ themeId: "slate-amber" }, "black-grey"],
      [
        { themeId: "auto", shellThemeId: "viewright-night", bodyThemeId: "daylight-slate" },
        "viewright-paper",
      ],
      [{ themeId: "no-such-theme" }, "viewright-paper"],
    ];
    receipts.themeMigrations = [];
    for (const [seed, expected] of themeCases) {
      await reloadWithSettings(cdp, seed, `theme ${JSON.stringify(seed)}`);
      await openSettings(cdp, ui, "Editor");
      await ui.click('button[title="Spell check off"]');
      await waitFor(
        cdp,
        "spell check saved",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="${expected}"`,
      );
      const saved = await storedSettings(cdp, "migrated theme");
      assert(
        saved.themeId === expected &&
          (saved.shellThemeId ?? null) === null &&
          (saved.bodyThemeId ?? null) === null,
        `Theme migration ${JSON.stringify(seed)} -> ${JSON.stringify(saved)} (expected ${expected})`,
      );
      receipts.themeMigrations.push({ from: seed.themeId, to: saved.themeId });
    }
    return { status: "pass", receipts };
  } finally {
    await restoreStorage(cdp, original);
    await pageReload(cdp, { ignoreCache: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
// 2. Theme accessibility, motion safety and caret contrast on the running app
// ---------------------------------------------------------------------------------------------
function parseColor(value, background) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const n = Number.parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\)$/i.exec(value.trim());
  if (rgba && background) {
    const alpha = Number(rgba[4]);
    return {
      r: Number(rgba[1]) * alpha + background.r * (1 - alpha),
      g: Number(rgba[2]) * alpha + background.g * (1 - alpha),
      b: Number(rgba[3]) * alpha + background.b * (1 - alpha),
    };
  }
  throw new Error(`Unsupported theme color: ${value}`);
}

function luminance({ r, g, b }) {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrastRatio(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export async function runThemeAccessibility(cdp, navigate) {
  const ui = workflowActions(cdp);
  await navigate("md");
  await mounted(cdp, "theme accessibility");
  const original = await snapshotStorage(cdp, [SETTINGS_KEY]);
  const pairs = [
    ["--paper", "--ink"],
    ["--paper", "--panel"],
    ["--paper", "--panel-2"],
    ["--muted", "--ink"],
    ["--muted", "--panel"],
    ["--muted", "--panel-2"],
    ["--muted-2", "--ink"],
    ["--muted-2", "--panel"],
    ["--muted-2", "--panel-2"],
    ["--chrome-paper", "--chrome"],
    ["--chrome-paper", "--chrome-2"],
    ["--chrome-muted", "--chrome"],
    ["--chrome-muted", "--chrome-2"],
    ["--chrome-muted-2", "--chrome"],
    ["--chrome-muted-2", "--chrome-2"],
    ["--chrome-paper", "--chrome-hover"],
  ];
  try {
    await openSettings(cdp, ui, "Theme");
    const names = await evaluateJson(
      cdp,
      "theme swatches",
      `[...document.querySelectorAll('${SETTINGS} button[aria-label^="Theme: "]')].map(b=>b.getAttribute('aria-label')).filter(l=>l!=="Theme: Auto")`,
    );
    assert(names.length >= 2, `Expected rendered theme swatches, got ${names.length}`);
    const failures = [];
    for (const label of names) {
      await ui.click(`button[aria-label=${JSON.stringify(label)}]`);
      await waitFor(
        cdp,
        `${label} applied`,
        `document.querySelector('button[aria-label=${JSON.stringify(label)}]')?.getAttribute('aria-pressed')==='true'`,
      );
      await waitForAnimationFrames(cdp, `${label} tokens`, 2);
      const tokens = await evaluateJson(
        cdp,
        `${label} tokens`,
        `(()=>{const s=document.documentElement.style;return Object.fromEntries(${JSON.stringify([...new Set(pairs.flat())])}.map(n=>[n,s.getPropertyValue(n).trim()]));})()`,
      );
      for (const [fg, bg] of pairs) {
        const background = parseColor(tokens[bg]);
        const foreground = parseColor(tokens[fg], background);
        const ratio = contrastRatio(foreground, background);
        if (ratio < 4.5) failures.push(`${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1`);
      }
    }
    same(failures, [], "readable theme tokens at WCAG AA");
    return { status: "pass", themes: names.length, pairsPerTheme: pairs.length };
  } finally {
    await restoreStorage(cdp, original);
    await pageReload(cdp, { ignoreCache: true }).catch(() => {});
  }
}

export async function runMotionAndCaretSafety(cdp, navigate) {
  const receipts = {};
  async function motion(value) {
    await setEmulatedMedia(cdp, { features: { "prefers-reduced-motion": value } });
    await waitForAnimationFrames(cdp, `motion ${value}`, 3);
  }
  try {
    await motion("no-preference");
    await navigate("md");
    await mounted(cdp, "motion");
    await waitFor(
      cdp,
      "markdown surface",
      `!!document.querySelector('${ACTIVE} .vr-pm-markdown-doc[contenteditable="true"]')`,
    );

    // Shell theme cross-fade lives on .vr-chrome; the sidebar shell composes width with colour.
    const normal = await evaluateJson(
      cdp,
      "normal motion",
      `(()=>{const chrome=getComputedStyle(document.querySelector('.vr-chrome'));const side=document.querySelector('.vr-chrome.vr-sidebar-shell');const sideStyle=side&&getComputedStyle(side);const reader=getComputedStyle(document.querySelector('${ACTIVE}'));return {chromeProps:chrome.transitionProperty,chromeDuration:chrome.transitionDuration,sidebarProps:sideStyle?.transitionProperty??null,sidebarDuration:sideStyle?.transitionDuration??null,readerProps:reader.transitionProperty,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches};})()`,
    );
    assert(!normal.reduce, "reduced motion should be off");
    assert(
      normal.chromeProps.includes("--panel") && Number.parseFloat(normal.chromeDuration) >= 0.19,
      `Shell theme cross-fade missing: ${JSON.stringify(normal)}`,
    );
    assert(
      normal.sidebarProps?.includes("width") && normal.sidebarProps.includes("--panel"),
      `Sidebar shell width + colour motion missing: ${JSON.stringify(normal)}`,
    );
    const registered = await evaluateJson(
      cdp,
      "registered custom properties",
      `(()=>{const probe=document.createElement('div');probe.style.cssText='--panel:#ff0000;--reader-surface:#ff0000;position:absolute';document.body.append(probe);const s=getComputedStyle(probe);const out={panel:s.getPropertyValue('--panel').trim(),reader:s.getPropertyValue('--reader-surface').trim()};probe.remove();return out;})()`,
    );
    assert(
      registered.panel === "rgb(255, 0, 0)" && registered.reader === "#ff0000",
      `--panel must interpolate and --reader-surface must stay unregistered: ${JSON.stringify(registered)}`,
    );
    receipts.normal = normal;

    // Empty-state entrance plays a plain CSS animation (once) and honours reduced motion.
    const rise = await evaluateJson(
      cdp,
      "rise animation",
      `(()=>{const el=document.createElement('div');el.className='vr-rise';document.body.append(el);const s=getComputedStyle(el);const out={name:s.animationName,count:s.animationIterationCount,duration:s.animationDuration};el.remove();return out;})()`,
    );
    assert(
      rise.name === "vr-rise-in" && rise.count === "1" && Number.parseFloat(rise.duration) > 0.05,
      `Empty-state entrance animation drifted: ${JSON.stringify(rise)}`,
    );
    receipts.rise = rise;

    await motion("reduce");
    const reduced = await evaluateJson(
      cdp,
      "reduced motion",
      `(()=>{const chrome=getComputedStyle(document.querySelector('.vr-chrome'));const el=document.createElement('div');el.className='vr-rise';document.body.append(el);const r=getComputedStyle(el);const out={reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,transition:chrome.transitionDuration,animation:r.animationDuration};el.remove();return out;})()`,
    );
    assert(
      reduced.reduce &&
        Number.parseFloat(reduced.transition) <= 0.011 &&
        Number.parseFloat(reduced.animation) <= 0.011,
      `Reduced motion did not zero transitions and animations: ${JSON.stringify(reduced)}`,
    );
    receipts.reduced = reduced;
    await motion("no-preference");

    // Markdown caret uses the theme accent, not the vendored editor's leaked black caret.
    const caret = await evaluateJson(
      cdp,
      "markdown caret",
      `(()=>{const doc=document.querySelector('${ACTIVE} .vr-pm-markdown-doc[contenteditable="true"]');const probe=document.createElement('span');probe.style.color='var(--copper)';document.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return {caret:getComputedStyle(doc).caretColor,accent};})()`,
    );
    assert(
      caret.caret === caret.accent && caret.caret !== "rgb(0, 0, 0)",
      `Markdown caret is not the accent: ${JSON.stringify(caret)}`,
    );
    receipts.caret = caret;

    // The DOCX editor ships the global black caret rule that the Markdown override defends against.
    const ui = workflowActions(cdp);
    await navigate("txt");
    await mounted(cdp, "docx caret");
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    await waitFor(
      cdp,
      "docx editor surface",
      `!!document.querySelector('${ACTIVE} .paged-editor__pages') && !!document.querySelector('[contenteditable="true"]')`,
    );
    const leaked = await evaluateJson(
      cdp,
      "vendored caret rule",
      `(()=>{const probe=document.createElement('div');probe.setAttribute('contenteditable','true');document.body.append(probe);const generic=getComputedStyle(probe).caretColor;const md=document.createElement('div');md.className='vr-pm-markdown-doc';md.setAttribute('contenteditable','true');document.body.append(md);const accent=document.createElement('span');accent.style.color='var(--copper)';document.body.append(accent);const out={generic,markdown:getComputedStyle(md).caretColor,accent:getComputedStyle(accent).color};probe.remove();md.remove();accent.remove();return out;})()`,
    );
    assert(
      leaked.generic === "rgb(0, 0, 0)" &&
        leaked.markdown === leaked.accent &&
        leaked.markdown !== "rgb(0, 0, 0)",
      `Vendored caret leak/override relationship changed: ${JSON.stringify(leaked)}`,
    );
    receipts.vendoredCaret = leaked;
    return { status: "pass", receipts };
  } finally {
    await setEmulatedMedia(cdp).catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
// 3. About, update checks, purchase link and one-device license activation (browser storage path)
// ---------------------------------------------------------------------------------------------
const STUBS = `
  window.__qaOpened = [];
  window.open = (url) => { window.__qaOpened.push(String(url)); return null; };
  window.__qaFetches = [];
  window.__qaRelease = null;
  window.__qaActivation = null;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    window.__qaFetches.push(url);
    if (url.includes('/releases/status.json') && window.__qaRelease)
      return new Response(JSON.stringify(window.__qaRelease), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/v1/licenses/activate') && window.__qaActivation)
      return new Response(JSON.stringify(window.__qaActivation), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/v1/licenses/deactivate'))
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    return realFetch(input, init);
  };
`;

async function loadWindowsSettings(cdp, ui, extra = {}) {
  await evaluate(
    cdp,
    "clear update cache",
    `(()=>{localStorage.removeItem(${JSON.stringify(UPDATE_CACHE_KEY)});localStorage.removeItem(${JSON.stringify(LICENSE_KEY)});})()`,
  );
  await load(cdp, { qa: "1", qaPlatform: "windows", doc: "txt", ...extra }, "windows settings");
  await evaluate(cdp, "install network stubs", STUBS);
  await openSettings(cdp, ui, "About");
  await waitFor(
    cdp,
    "updates section ready",
    `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Check for updates')`,
  );
}

async function textPresent(cdp, label, text) {
  await waitFor(cdp, label, `document.body.innerText.includes(${JSON.stringify(text)})`);
}

const opened = (cdp) => evaluateJson(cdp, "opened urls", "window.__qaOpened");

export async function runAboutUpdatesAndLicense(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  await navigate("txt");
  await mounted(cdp, "about");
  const original = await snapshotStorage(cdp, [
    SETTINGS_KEY,
    LICENSE_KEY,
    UPDATE_CACHE_KEY,
    "vr.deviceId.v1",
  ]);
  try {
    // About: product contact, license order and links.
    await loadWindowsSettings(cdp, ui);
    const about = await evaluateJson(
      cdp,
      "about content",
      `(()=>{
        const dialog=document.querySelector('${SETTINGS}');
        const leaf=(text)=>[...dialog.querySelectorAll('*')].find(el=>el.children.length===0&&el.textContent.trim()===text);
        const license=leaf('Right Suite Desktop License v1.0'), updates=leaf('App updates'), updateLicense=[...dialog.querySelectorAll('*')].find(el=>el.textContent.trim()==='Update license'&&el.children.length===0);
        const follows=(a,b)=>!!a&&!!b&&!!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
        const versions=[...dialog.querySelectorAll('*')].filter(el=>el.children.length===0&&el.textContent.trim()==='ViewRight ${PACKAGE_VERSION}');
        const link=(text)=>[...dialog.querySelectorAll('a')].find(a=>a.textContent.trim()===text)?.getAttribute('href');
        return {license:!!license,updatesBeforeLicenseHeading:follows(updates,updateLicense),updateLicenseBeforeLegal:follows(updateLicense,license),versionCount:versions.length,mail:link('hello@viewright.cc'),site:link('viewright.cc')};
      })()`,
    );
    assert(
      about.license &&
        about.updatesBeforeLicenseHeading &&
        about.updateLicenseBeforeLegal &&
        about.versionCount === 1 &&
        about.mail === "mailto:hello@viewright.cc" &&
        about.site === "https://viewright.cc",
      `About details drifted: ${JSON.stringify(about)}`,
    );
    receipts.about = about;

    // Buy update license opens the pricing page externally.
    await ui.button("Buy update license", SETTINGS);
    await waitFor(cdp, "pricing opened", "window.__qaOpened.length===1");
    same(await opened(cdp), ["https://viewright.cc/pricing/"], "purchase page");
    receipts.buy = true;

    // A paid-only RightApps release shows the Pro nudge and never opens a public installer.
    await loadWindowsSettings(cdp, ui);
    await evaluate(
      cdp,
      "paid-only release",
      `window.__qaRelease={schema:1,appKey:"viewright",platform:"windows",patchVersion:null,updateVersion:"0.2.0"}`,
    );
    await ui.button("Check for updates", SETTINGS);
    await textPresent(cdp, "pro nudge", "An update license is required for this channel.");
    same(await opened(cdp), [], "no installer opened for paid-only release");
    assert(
      !(await evaluateJson(
        cdp,
        "public installer button",
        `[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Download public installer')`,
      )),
      "Paid-only release offered a public installer fallback",
    );
    receipts.proNudge = true;

    // A newer public patch falls back to a manual download of the platform installer.
    await loadWindowsSettings(cdp, ui);
    await evaluate(
      cdp,
      "public patch release",
      `window.__qaRelease={schema:1,appKey:"viewright",platform:"windows",patchVersion:"0.2.0",updateVersion:null}`,
    );
    await ui.button("Check for updates", SETTINGS);
    await textPresent(cdp, "manual download", "ViewRight 0.2.0 is available as a manual download.");
    same(await opened(cdp), [], "nothing opened before the user clicks download");
    await ui.button("Download public installer", SETTINGS);
    await waitFor(cdp, "installer opened", "window.__qaOpened.length===1");
    same(await opened(cdp), [WINDOWS_INSTALLER], "public installer URL");
    receipts.manualDownload = true;

    // No release for this platform reports current without opening anything.
    await loadWindowsSettings(cdp, ui);
    await evaluate(
      cdp,
      "no release",
      `window.__qaRelease={schema:1,appKey:"viewright",platform:"windows",patchVersion:null,updateVersion:null}`,
    );
    await ui.button("Check for updates", SETTINGS);
    await textPresent(cdp, "up to date", "You’re up to date.");
    same(await opened(cdp), [], "nothing opened when current");
    receipts.upToDate = true;

    // Activating a key stores a one-device license (token, not the raw key) and swaps the UI.
    await loadWindowsSettings(cdp, ui);
    await evaluate(
      cdp,
      "activation response",
      `window.__qaActivation={activationToken:"act_abc",licenseId:"lic_123",message:"Activated",ok:true,status:"active",updatesUntil:null}`,
    );
    await ui.replace('input[aria-label="Update license key"]', "VR-TEST-KEY");
    await waitFor(
      cdp,
      "activate enabled after device id settles",
      `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Activate'&&!b.disabled)`,
    );
    await ui.button("Activate", SETTINGS);
    await textPresent(cdp, "license active", "Lifetime updates active on this device");
    const active = await evaluateJson(
      cdp,
      "activated license ui",
      `(()=>{const d=document.querySelector('${SETTINGS}');const has=(t)=>[...d.querySelectorAll('*')].some(el=>el.children.length===0&&el.textContent.trim()===t);const btn=(t)=>[...d.querySelectorAll('button')].some(b=>b.textContent.trim()===t);return {buy:btn('Buy update license'),activate:btn('Activate'),plan:has('Plan'),planLabel:has('Lifetime updates — active'),remove:btn('Remove license'),keyInput:!!d.querySelector('input[aria-label="Update license key"]'),webStorageLicenseAbsent:localStorage.getItem(${JSON.stringify(LICENSE_KEY)})===null};})()`,
    );
    assert(
      !active.buy &&
        !active.activate &&
        active.plan &&
        active.planLabel &&
        active.remove &&
        !active.keyInput &&
        active.webStorageLicenseAbsent === true,
      `License activation outcome drifted: ${JSON.stringify(active)}`,
    );
    receipts.activation = active;
    return { status: "pass", receipts };
  } finally {
    await restoreStorage(cdp, original);
    await pageReload(cdp, { ignoreCache: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
// 4. Open URL dialog: accepted inputs open a tab, invalid input is rejected inline
// ---------------------------------------------------------------------------------------------
export async function runOpenUrlDialogInputs(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<!doctype html><title>qa</title><p>loopback</p>");
  });
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", done);
  });
  const port = server.address().port;
  const dialog = '[role="dialog"][aria-label="Open URL"]';
  const input = 'input[placeholder^="e.g. localhost:5173"]';
  async function openDialog() {
    if (
      await evaluateJson(
        cdp,
        "sidebar collapsed",
        `!!document.querySelector('aside button[aria-label^="Show sidebar"]')`,
      )
    ) {
      await ui.click('aside button[aria-label^="Show sidebar"]');
      await waitFor(
        cdp,
        "sidebar expanded",
        `!!document.querySelector('aside[data-vr-sidebar="expanded"]')`,
      );
    }
    await waitFor(cdp, "menu closed", `!document.querySelector('[role="menu"]')`);
    await ui.button("New", "aside");
    await waitFor(cdp, "New menu", `!!document.querySelector('[role="menu"]')`);
    await ui.button("Open URL…");
    await waitFor(cdp, "Open URL dialog", `!!document.querySelector('${dialog}')`);
  }
  const tabPaths = () =>
    evaluateJson(
      cdp,
      "tab paths",
      `[...document.querySelectorAll('[data-vr-tab-path]')].map(t=>t.dataset.vrTabPath)`,
    );
  try {
    await navigate("txt");
    await mounted(cdp, "open url");
    const accepted = [
      ["bare localhost port", `localhost:${port}`, `web:http://localhost:${port}/`],
      [
        "explicit web URL",
        "https://dev.oneclickdrive.biz/license/",
        "web:https://dev.oneclickdrive.biz/license/",
      ],
      ["local file path", "D:\\Docs\\file.md", "D:\\Docs\\file.md"],
    ];
    receipts.accepted = [];
    for (const [name, value, expectedTab] of accepted) {
      await openDialog();
      await ui.replace(input, value);
      await ui.button("Open", dialog);
      await waitFor(cdp, `${name} dialog closed`, `!document.querySelector('${dialog}')`);
      await waitFor(
        cdp,
        `${name} opened as the active tab`,
        `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(expectedTab)}`,
      );
      receipts.accepted.push({ name, tab: expectedTab });
    }
    // Invalid input stays in the dialog with inline validation and opens nothing new.
    const beforeInvalid = await tabPaths();
    await openDialog();
    await ui.replace(input, "not a url");
    await ui.button("Open", dialog);
    await waitFor(
      cdp,
      "inline validation",
      `document.querySelector('${dialog}')?.textContent.includes('Enter a URL, localhost preview, bare domain, or local file path.')`,
    );
    same(await tabPaths(), beforeInvalid, "invalid input opened a tab");
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "dialog dismissed", `!document.querySelector('${dialog}')`);
    return { status: "pass", receipts };
  } finally {
    await new Promise((done) => server.close(done));
  }
}

// ---------------------------------------------------------------------------------------------
// 5. File associations: selection, apply + verify (macOS) and protected hand-off (Windows)
// ---------------------------------------------------------------------------------------------
const ASSOCIATION_IDS = ["md", "mdx", "txt", "pdf", "html", "docx", "image"];
const association = (id) => `[data-testid="file-association-format-${id}"]`;

const associationState = (cdp) =>
  evaluateJson(
    cdp,
    "association state",
    `(()=>{
      const rows=[...document.querySelector('[data-testid="file-association-formats"]').children].map(row=>{
        const parts=row.innerText.split('\\n').map(t=>t.trim()).filter(Boolean);
        return {label:parts[0],count:parts[1],owner:parts[2]??null};
      });
      const checked=${JSON.stringify(ASSOCIATION_IDS)}.filter(id=>document.querySelector('[data-testid="file-association-format-'+id+'"]')?.checked);
      const apply=document.querySelector('[data-testid="file-association-apply"]');
      return {rows,checked,all:document.querySelector('[data-testid="file-association-select-all"]')?.checked,applyText:apply?.textContent.trim(),applyDisabled:apply?.disabled,result:document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()??null,details:document.querySelector('details')?.open};
    })()`,
  );

export async function runFileAssociationsOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  await navigate("txt");
  await mounted(cdp, "associations");
  const original = await snapshotStorage(cdp, [SETTINGS_KEY]);
  async function openAssociations(platform) {
    await load(cdp, { qa: "1", qaPlatform: platform, doc: "txt" }, `${platform} associations`);
    await openSettings(cdp, ui, "File associations");
    await waitFor(
      cdp,
      "association rows",
      `document.querySelector('[data-testid="file-association-formats"]')?.children.length===7`,
    );
  }
  try {
    // macOS
    await openAssociations("mac");
    let state = await associationState(cdp);
    assert(
      state.all && state.checked.length === 7,
      `All formats start selected: ${JSON.stringify(state)}`,
    );
    assert(state.applyText === "Make ViewRight default", `Apply label drifted: ${state.applyText}`);
    assert(
      (await evaluateJson(
        cdp,
        "type count",
        `document.body.innerText.includes('86 file types')`,
      )) &&
        state.rows.map((r) => r.count).join() ===
          "2 file types,1 file type,70 file types,1 file type,2 file types,1 file type,9 file types",
      `Per-format extension counts drifted: ${JSON.stringify(state.rows)}`,
    );

    // Raw extensions stay behind Technical details until opened, and come from canonical entries.
    assert(state.details === false, "Technical details start collapsed");
    const hidden = await evaluateJson(
      cdp,
      "collapsed extension visibility",
      `(()=>{const el=[...document.querySelectorAll('details div')].find(d=>d.textContent.trim()===".md, .markdown");return !!el&&!el.checkVisibility({contentVisibilityAuto:true});})()`,
    );
    assert(hidden, "Raw .md extensions must be hidden before Technical details opens");
    await ui.click("details > summary");
    await waitFor(
      cdp,
      "technical details open",
      `[...document.querySelectorAll('details div')].some(d=>d.textContent.trim()===".md, .markdown"&&d.checkVisibility({contentVisibilityAuto:true}))`,
    );
    const image = await evaluateJson(
      cdp,
      "image extensions",
      `[...document.querySelectorAll('details div')].some(d=>d.textContent.trim()===".png, .jpg, .jpeg, .webp, .gif, .bmp, .svg, .ico, .avif")`,
    );
    assert(image, "Image extension preview drifted");
    receipts.technicalDetails = true;

    // Master and per-format selection.
    await ui.click('[data-testid="file-association-select-all"]');
    state = await associationState(cdp);
    assert(
      !state.all && state.checked.length === 0 && state.applyDisabled,
      `Master off: ${JSON.stringify(state)}`,
    );
    await ui.click('[data-testid="file-association-select-all"]');
    await ui.click(association("pdf"));
    state = await associationState(cdp);
    same(state.checked, ["md", "mdx", "txt", "html", "docx", "image"], "pdf deselected");
    assert(
      !state.all && state.applyText === "Apply selected defaults",
      `Partial label: ${JSON.stringify(state)}`,
    );
    await ui.click(association("pdf"));
    state = await associationState(cdp);
    assert(state.all && state.checked.length === 7, `pdf reselected: ${JSON.stringify(state)}`);
    assert(
      state.result === "Selected formats are not all verified",
      `Unapplied selection claimed verification: ${state.result}`,
    );
    receipts.selection = true;

    // Apply only Markdown: it alone becomes owned, and verification covers selected formats only.
    await ui.click('[data-testid="file-association-select-all"]');
    await ui.click(association("md"));
    await ui.click('[data-testid="file-association-apply"]');
    await waitFor(
      cdp,
      "markdown verified",
      `document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()==="Selected formats verified"`,
    );
    state = await associationState(cdp);
    same(
      state.rows.map((r) => [r.label, r.owner]),
      [
        ["Markdown", "ViewRight"],
        ["MDX", "Other app"],
        ["Plain text & code", "Other app"],
        ["PDF", "Other app"],
        ["HTML", "Other app"],
        ["DOCX", "Other app"],
        ["Images", "Other app"],
      ],
      "only the applied format is owned",
    );
    assert(!state.applyDisabled, "Apply must clear its busy state");
    await ui.click(association("pdf"));
    await waitFor(
      cdp,
      "selected-only verification",
      `document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()==="Selected formats are not all verified"`,
    );
    await ui.click(association("pdf"));
    await waitFor(
      cdp,
      "verified again after deselect",
      `document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()==="Selected formats verified"`,
    );
    await ui.click(association("md"));
    await waitFor(
      cdp,
      "empty selection disables apply",
      `document.querySelector('[data-testid="file-association-apply"]').disabled&&document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()==="Selected formats are not all verified"`,
    );
    receipts.mac = true;

    // Windows protects default-app choices: hand off, claim no change.
    await openAssociations("windows");
    assert(
      await evaluateJson(
        cdp,
        "windows association controls",
        `!document.querySelector('[data-testid="file-association-select-all"]')&&!document.querySelector('[data-testid="file-association-apply"]')&&document.body.innerText.includes('Windows protects default-app choices')&&document.body.innerText.includes('86 file types')`,
      ),
      "Windows branch controls drifted",
    );
    const ownershipBefore = (await associationState(cdp)).rows;
    await ui.click('[data-testid="file-association-open-windows"]');
    await textPresent(cdp, "windows hand-off notice", "Windows Settings opened");
    state = await associationState(cdp);
    assert(
      JSON.stringify(state.rows) === JSON.stringify(ownershipBefore) &&
        !state.applyText &&
        state.result === null &&
        !(await evaluateJson(cdp, "no error", `!!document.querySelector('.text-red-300')`)),
      `Windows hand-off claimed a change: ${JSON.stringify(state)}`,
    );
    receipts.windows = true;
    return { status: "pass", receipts };
  } finally {
    await restoreStorage(cdp, original);
    await pageReload(cdp, { ignoreCache: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------
// 6. Native-IPC boundary journeys. The webview runs with a scripted Tauri IPC (the same boundary
//    the desktop shell crosses), so mirror hydration, secure license storage, updater install and
//    macOS/Windows association status are exercised through the real UI against deterministic
//    native answers. Every journey records IPC calls so effects are asserted, not implied.
// ---------------------------------------------------------------------------------------------
const LEGAL = JSON.parse(readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"));
const LEGAL_RECEIPT = {
  legalAcceptanceVersion: LEGAL.acceptanceVersion,
  legalAcceptedAt: "2026-10-07T00:00:00.000Z",
  legalEligibilityBasis: "individual",
  legalMaterialSha256: LEGAL.materialSha256,
};
const MIGRATED = { brandDefaultMigrated: true, appFontDefaultMigrated: true };

// Module-specific native answers; everything else comes from the shared host's built-ins.
const IPC_DEFAULTS = { secure_device_id_get_or_create: { id: "native-device" } };

const ipcCalls = async (cdp, cmd, settingsOnly = false) =>
  (
    await calls(cdp, {
      cmd,
      where: settingsOnly ? `c.args?.key===${JSON.stringify(SETTINGS_KEY)}` : undefined,
    })
  ).map((call) => call.args ?? null);

// Runs `body` with the webview presenting scripted native IPC. `settings` is the stored settings
// seed (null leaves localStorage empty so the SQLite mirror is consulted).
async function withNativeIpc(
  cdp,
  navigate,
  {
    responses = {},
    http = [],
    expectedErrors = [],
    settings = {},
    storage = {},
    params = {},
    nativeDocument,
  },
  body,
) {
  await navigate("txt");
  await mounted(cdp, "native ipc seed");
  const original = await snapshotStorage(cdp, [
    SETTINGS_KEY,
    LICENSE_KEY,
    UPDATE_CACHE_KEY,
    "vr.deviceId.v1",
  ]);
  const host = await installNativeHost(cdp, {
    responses: { ...IPC_DEFAULTS, ...responses },
    // The native settings document the host serves (revision 0), merged and compare-and-swapped
    // by the host's settings_get / settings_set like the native store.
    settings: nativeDocument === undefined ? {} : { [SETTINGS_KEY]: nativeDocument },
    http,
    expectedErrors,
    streams: false,
    localStorage: {
      [UPDATE_CACHE_KEY]: null,
      [LICENSE_KEY]: null,
      [SETTINGS_KEY]: settings === null ? null : { ...MIGRATED, ...LEGAL_RECEIPT, ...settings },
      ...storage,
    },
  });
  try {
    await host.seed();
    await pageNavigate(cdp, await appUrl(cdp, { qa: "1", ...params }));
    return await body();
  } finally {
    await host.dispose();
    await load(cdp, { qa: "1", doc: "txt" }, "native ipc restore").catch(() => {});
    await restoreStorage(cdp, original);
  }
}

async function acceptLegalGate(cdp, ui) {
  await waitFor(cdp, "legal gate", "!!document.querySelector('.rk-legal-gate')");
  await ui.click('.rk-legal-gate input[type="radio"][value="individual"]');
  await ui.click('.rk-legal-gate input[type="checkbox"]');
  await ui.button("Agree & continue", ".rk-legal-gate");
  await mounted(cdp, "after legal gate");
}

const themePressed = (cdp, name) =>
  evaluateJson(
    cdp,
    `theme ${name} pressed`,
    `document.querySelector('button[aria-label="Theme: ${name}"]')?.getAttribute('aria-pressed')==='true'`,
  );

export async function runNativeSettingsMirror(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const staleMirror = (themeId) =>
    JSON.stringify({ themeId, ...MIGRATED, fontFamily: "spline-sans-mono" });

  // Empty local storage hydrates from the durable mirror and writes it back for the fast path.
  await withNativeIpc(
    cdp,
    navigate,
    {
      settings: null,
      nativeDocument: JSON.stringify({
        ...LEGAL_RECEIPT,
        ...MIGRATED,
        themeId: "black-grey",
        fontFamily: "spline-sans-mono",
      }),
    },
    async () => {
      await mounted(cdp, "mirror hydration");
      await waitFor(cdp, "mirror theme applied", `document.documentElement.dataset.theme==='dark'`);
      await waitFor(
        cdp,
        "mirror written back to local storage",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="black-grey"`,
      );
      const reads = await ipcCalls(cdp, "settings_get", true);
      same(reads, [{ key: SETTINGS_KEY, withRevision: true }], "mirror read key");
      receipts.hydrate = true;
    },
  );

  // The native document is authoritative: a different boot cache is replaced by it (read once), and
  // the cache is rewritten from the document.
  await withNativeIpc(
    cdp,
    navigate,
    {
      settings: { themeId: "viewright-paper" },
      nativeDocument: JSON.stringify({ themeId: "black-grey", ...MIGRATED }),
    },
    async () => {
      await mounted(cdp, "native wins");
      await waitFor(cdp, "native theme applied", `document.documentElement.dataset.theme==='dark'`);
      await waitFor(
        cdp,
        "cache replaced by native document",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="black-grey"`,
      );
      same(
        await ipcCalls(cdp, "settings_get", true),
        [{ key: SETTINGS_KEY, withRevision: true }],
        "native document read once",
      );
      receipts.nativeWins = true;

      // A save commits to the native document first; the boot cache follows with the same payload.
      await openSettings(cdp, ui, "Theme");
      await ui.click('button[aria-label="Theme: Paper"]');
      await waitFor(
        cdp,
        "native save",
        `window.__nativeHost.calls.some(c=>c.cmd==='settings_set'&&JSON.parse(c.args.value).themeId==='viewright-paper')`,
      );
      await waitFor(
        cdp,
        "cache save",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="viewright-paper"`,
      );
      const writes = await ipcCalls(cdp, "settings_set", true);
      assert(
        writes.at(-1).key === SETTINGS_KEY &&
          JSON.parse(writes.at(-1).value).themeId === "viewright-paper",
        `Native write drifted: ${JSON.stringify(writes.at(-1))}`,
      );
      receipts.nativeCommitThenCache = true;
    },
  );

  // A null mirror never overwrites defaults (browser/QA and first-run installs alike).
  await withNativeIpc(
    cdp,
    navigate,
    { settings: null },
    async () => {
      await acceptLegalGate(cdp, ui);
      await openSettings(cdp, ui, "Theme");
      assert(await themePressed(cdp, "Auto"), "Default Auto theme must survive an empty mirror");
      same((await ipcCalls(cdp, "settings_get", true)).length, 1, "mirror consulted once");
      receipts.nullMirror = true;
    },
  );

  // Boot cache: boot.js paints the last ink from localStorage before the bundle runs, even when the
  // native document is empty (m10-boot-cache).
  await withNativeIpc(
    cdp,
    navigate,
    { settings: null, storage: { "vr.lastInk": "#123456" } },
    async () => {
      await mounted(cdp, "boot cache");
      same(
        await evaluateJson(
          cdp,
          "boot ink",
          "document.documentElement.style.getPropertyValue('--vr-boot-bg')",
        ),
        "#123456",
        "boot.js paints the cached ink",
      );
      receipts.bootCache = true;
    },
  );

  // A user change made while the mirror read is still pending beats the stale mirror.
  await withNativeIpc(
    cdp,
    navigate,
    { settings: null, responses: { settings_get: { __pending: "mirror" } } },
    async () => {
      await acceptLegalGate(cdp, ui);
      await openSettings(cdp, ui, "Theme");
      await ui.click('button[aria-label="Theme: Paper"]');
      await waitFor(
        cdp,
        "paper chosen while hydrating",
        `${JSON.stringify(true)}&&document.querySelector('button[aria-label="Theme: Paper"]')?.getAttribute('aria-pressed')==='true'`,
      );
      await evaluate(
        cdp,
        "resolve stale mirror",
        `window.__nativeHost.pending.mirror(${JSON.stringify(staleMirror("black-grey"))})`,
      );
      await waitForAnimationFrames(cdp, "stale mirror settles", 12);
      assert(await themePressed(cdp, "Paper"), "Stale mirror replaced the user's theme change");
      same(
        (await storedSettings(cdp, "stored after stale mirror")).themeId,
        "viewright-paper",
        "stored theme",
      );
      assert(
        !(await evaluateJson(cdp, "legal gate", "!!document.querySelector('.rk-legal-gate')")),
        "Stale mirror re-opened the legal gate",
      );
      receipts.updateBeatsStaleMirror = true;
    },
  );

  // Reset during hydration also beats the stale mirror and returns to the system default.
  await withNativeIpc(
    cdp,
    navigate,
    { settings: null, responses: { settings_get: { __pending: "mirror" } } },
    async () => {
      await acceptLegalGate(cdp, ui);
      await openSettings(cdp, ui, "Theme");
      await ui.click('button[aria-label="Theme: Paper"]');
      await ui.button("Reset", SETTINGS);
      // Reset restores preferences but keeps the legal receipt, so the gate stays closed.
      await waitFor(
        cdp,
        "reset applied",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").themeId==="auto"`,
      );
      await evaluate(
        cdp,
        "resolve stale mirror",
        `window.__nativeHost.pending.mirror(${JSON.stringify(staleMirror("midnight"))})`,
      );
      await waitForAnimationFrames(cdp, "stale mirror settles", 12);
      same(
        (await storedSettings(cdp, "stored after reset")).themeId,
        "auto",
        "stored theme after reset",
      );
      assert(
        !(await evaluateJson(
          cdp,
          "legal gate after reset",
          "!!document.querySelector('.rk-legal-gate')",
        )),
        "Reset sent the user back through the legal gate",
      );
      receipts.resetKeepsLegalReceipt = true;
      await openSettings(cdp, ui, "Theme");
      assert(await themePressed(cdp, "Auto"), "Stale mirror replaced the user's reset");
      receipts.resetBeatsStaleMirror = true;
    },
  );

  // Clear all history: Cancel purges nothing; a failed purge says so; a confirmed purge calls the
  // native purge once and reports success.
  await withNativeIpc(cdp, navigate, { responses: { purge_user_paths: null } }, async () => {
    await mounted(cdp, "clear history");
    await openSettings(cdp, ui, "Privacy");
    await ui.button("Clear all history", SETTINGS);
    await waitFor(cdp, "confirm dialog", "!!document.querySelector('[role=alertdialog]')");
    await ui.button("Cancel", "[role=alertdialog]");
    same((await ipcCalls(cdp, "purge_user_paths")).length, 0, "Cancel must not purge");
    await ui.button("Clear all history", SETTINGS);
    await ui.button("Clear history", "[role=alertdialog]");
    await textPresent(cdp, "history cleared toast", "History cleared");
    same((await ipcCalls(cdp, "purge_user_paths")).length, 1, "Confirm purges exactly once");
    receipts.clearAllHistory = true;
  });
  return { status: "pass", receipts };
}

const SAVED_LIFETIME = {
  activationToken: "act_saved",
  deviceId: "native-device",
  licenseId: "lic_saved",
  licenseKind: "lifetime",
  signedToken: "signed_saved",
  status: "active",
};

const LICENSE_LOADED = `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Check for updates')`;

async function openNativeAbout(cdp, ui) {
  await mounted(cdp, "native about");
  await openSettings(cdp, ui, "About");
  await waitFor(cdp, "native updates section", LICENSE_LOADED);
}

const hasLeaf = (cdp, text) =>
  evaluateJson(
    cdp,
    `leaf ${text}`,
    `[...document.querySelectorAll('${SETTINGS} *')].some(el=>el.children.length===0&&el.textContent.trim()===${JSON.stringify(text)})`,
  );
const hasButton = (cdp, text) =>
  evaluateJson(
    cdp,
    `button ${text}`,
    `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()===${JSON.stringify(text)})`,
  );
const dialogText = (cdp) =>
  evaluateJson(cdp, "dialog text", `document.querySelector('${SETTINGS}').innerText`);

export async function runNativeLicenseStates(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const ACTIVE_LIFETIME = { kind: "active_lifetime", isPro: true };
  const SIGNED_REQUIRED = "A current signed update license is required.";

  // Activation in the desktop shell stores the license in secure storage only.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: { license_lifecycle_snapshot: ACTIVE_LIFETIME, secure_update_license_set: null },
      http: [
        {
          match: "/v1/licenses/activate",
          status: 200,
          json: {
            activationToken: "act_secure",
            licenseId: "lic_secure",
            ok: true,
            status: "active",
          },
        },
      ],
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await ui.replace('input[aria-label="Update license key"]', "VR-SECURE-KEY");
      await waitFor(
        cdp,
        "activate enabled",
        `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Activate'&&!b.disabled)`,
      );
      await ui.button("Activate", SETTINGS);
      await textPresent(cdp, "secure license active", "Lifetime updates active on this device");
      const stored = await ipcCalls(cdp, "secure_update_license_set");
      const value = stored.at(-1)?.value;
      assert(
        value?.activationToken === "act_secure" &&
          value.licenseId === "lic_secure" &&
          value.status === "active" &&
          (value.key ?? null) === null,
        `Secure license payload drifted: ${JSON.stringify(stored)}`,
      );
      assert(
        (await evaluateJson(
          cdp,
          "browser license",
          `localStorage.getItem(${JSON.stringify(LICENSE_KEY)})`,
        )) === null,
        "Activation must not leave a browser-storage license in the desktop shell",
      );
      receipts.secureActivation = true;
    },
  );

  // A saved lifetime license the native verdict cannot confirm needs verification, not "Free".
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: { ...SAVED_LIFETIME, message: SIGNED_REQUIRED },
        license_lifecycle_snapshot: { kind: "free", isPro: false },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "needs verification", "Update license needs verification");
      assert(await hasLeaf(cdp, "Lifetime updates — verification required"), "Plan label missing");
      assert(await hasButton(cdp, "Verify purchase"), "Verify purchase missing");
      const text = await dialogText(cdp);
      assert(
        !text.includes("Free public build") && !text.includes(SIGNED_REQUIRED),
        `Unverified purchase mislabeled: ${text}`,
      );
      receipts.unverifiedLifetime = true;
    },
  );

  // An invalid native snapshot triggers one automatic re-anchor and recovers to active.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: SAVED_LIFETIME,
        license_lifecycle_snapshot: {
          __after: "license_refresh_and_reanchor",
          before: { kind: "invalid", isPro: false, message: SIGNED_REQUIRED },
          after: ACTIVE_LIFETIME,
        },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "auto refreshed license", "Lifetime updates active on this device");
      same(
        (await ipcCalls(cdp, "license_refresh_and_reanchor")).length,
        1,
        "automatic refresh count",
      );
      const text = await dialogText(cdp);
      assert(
        !text.includes(SIGNED_REQUIRED) && !text.includes("Free public build"),
        `Recovered license still shows stale state: ${text}`,
      );
      receipts.autoRefresh = true;
    },
  );

  // An expired trial is never presented as a lifetime purchase needing verification.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: {
          deviceId: "native-device",
          licenseKind: "trial",
          status: "active",
        },
        license_lifecycle_snapshot: { kind: "expired_trial", isPro: false },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "trial expired", "Update trial expired");
      assert(await hasLeaf(cdp, "Trial updates — expired"), "Trial plan label missing");
      assert(!(await hasButton(cdp, "Verify purchase")), "Expired trial offered Verify purchase");
      assert(!/Lifetime updates/.test(await dialogText(cdp)), "Expired trial mislabeled lifetime");
      receipts.expiredTrial = true;
    },
  );

  // A lifetime token at its signed boundary offers the one-time online confirmation.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: {
          activationToken: "act_confirm",
          deviceId: "native-device",
          signedToken: "signed_confirm",
          status: "active",
          validUntil: null,
        },
        license_lifecycle_snapshot: {
          __after: "license_refresh_and_reanchor",
          before: {
            kind: "verification_required",
            isPro: false,
            confirmationDueAtUnix: 1_800_000_000,
          },
          after: ACTIVE_LIFETIME,
        },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "verify purchase offered", "Verify purchase");
      same(
        (await ipcCalls(cdp, "license_refresh_and_reanchor")).length,
        0,
        "no refresh before the click",
      );
      await ui.button("Verify purchase", SETTINGS);
      await textPresent(cdp, "confirmed lifetime", "Lifetime updates active on this device");
      same(
        (await ipcCalls(cdp, "license_refresh_and_reanchor")).length,
        1,
        "confirmation refresh count",
      );
      receipts.onlineConfirmation = true;
    },
  );
  return { status: "pass", receipts };
}

// Licence under network failure. Intended offline behaviour (docs/LICENSE-SERVER.md: "The installed
// app keeps working without a token"; refresh is explicit, single-attempt): a failed refresh or
// activation never writes, replaces or deletes the stored licence, never blocks Settings, and a
// later retry that succeeds recovers.
export async function runNativeLicenseNetworkFailure(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const NETWORK = "network unreachable: connection timed out";
  const destructive = async () => [
    ...(await ipcCalls(cdp, "secure_update_license_set")),
    ...(await ipcCalls(cdp, "secure_update_license_delete")),
  ];
  const activateWith = async (label, key) => {
    await openNativeAbout(cdp, ui);
    await ui.replace('input[aria-label="Update license key"]', key);
    await waitFor(
      cdp,
      `${label} activate enabled`,
      `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Activate'&&!b.disabled)`,
    );
    await ui.button("Activate", SETTINGS);
    await waitFor(
      cdp,
      `${label} activate settled`,
      `[...document.querySelectorAll('${SETTINGS} button')].some(b=>b.textContent.trim()==='Activate'&&!b.disabled)`,
    );
    const text = await dialogText(cdp);
    same((await destructive()).length, 0, `${label}: licence store writes`);
    assert(
      !text.includes("Lifetime updates active"),
      `${label}: failed activation presented as active: ${text}`,
    );
    assert(
      (await evaluateJson(
        cdp,
        `${label} browser licence`,
        `localStorage.getItem(${JSON.stringify(LICENSE_KEY)})`,
      )) === null,
      `${label}: failed activation left a browser-storage licence`,
    );
  };

  // Activation: HTTP 503 from the licence server.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: { license_lifecycle_snapshot: { kind: "free", isPro: false } },
      http: [{ match: "/v1/licenses/activate", status: 503, json: { ok: false } }],
      expectedErrors: ["activate"],
    },
    async () => {
      await activateWith("activation 503", "VR-SERVER-DOWN");
      receipts.activation5xx = true;
    },
  );

  // Activation: the request itself fails (offline / timeout surfaced as a transport error).
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: { license_lifecycle_snapshot: { kind: "free", isPro: false } },
      commands: {
        "plugin:http|fetch_send": `() => { throw ${JSON.stringify(NETWORK)}; }`,
      },
      expectedErrors: ["activate"],
    },
    async () => {
      await activateWith("activation offline", "VR-OFFLINE-KEY");
      receipts.activationOffline = true;
    },
  );

  // Saved lifetime licence, launch offline: the automatic refresh fails, the stored licence is
  // untouched, the pane stays "needs verification" (not Free, not wiped) with an explicit retry.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: SAVED_LIFETIME,
        license_lifecycle_snapshot: { kind: "free", isPro: false },
        license_refresh_and_reanchor: { __error: NETWORK },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "offline needs verification", "Update license needs verification");
      assert(await hasButton(cdp, "Verify purchase"), "Offline launch lost the Verify purchase retry");
      assert(
        !(await dialogText(cdp)).includes("Free public build"),
        "Offline launch downgraded a saved purchase to Free",
      );
      same((await destructive()).length, 0, "offline launch licence store writes");
      receipts.offlineLaunchKeepsLicense = true;
    },
  );

  // Explicit Verify while offline fails without touching the stored licence or blocking Settings;
  // the retry once the network is back recovers to active.
  await withNativeIpc(
    cdp,
    navigate,
    {
      responses: {
        secure_update_license_get: SAVED_LIFETIME,
        license_refresh_and_reanchor: { __seq: [{ __error: NETWORK }, null] },
        license_lifecycle_snapshot: {
          __after: "license_refresh_and_reanchor",
          before: { kind: "verification_required", isPro: false, confirmationDueAtUnix: 1_800_000_000 },
          after: { kind: "active_lifetime", isPro: true },
        },
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await textPresent(cdp, "verify offered", "Verify purchase");
      await ui.button("Verify purchase", SETTINGS);
      await waitFor(
        cdp,
        "failed verify settled",
        `[...document.querySelectorAll('${SETTINGS} button')].every(b=>!b.disabled)`,
      );
      same((await ipcCalls(cdp, "license_refresh_and_reanchor")).length, 1, "first verify attempt");
      same((await destructive()).length, 0, "failed verify licence store writes");
      assert(
        (await dialogText(cdp)).includes("network unreachable"),
        "Failed verify showed no non-blocking status message",
      );
      // Settings stays usable and the retry is still offered (the stored licence was not wiped).
      assert(await hasButton(cdp, "Verify purchase"), "Retry disappeared after a failed verify");
      await ui.button("Verify purchase", SETTINGS);
      await textPresent(cdp, "verify recovered", "Lifetime updates active on this device");
      same((await destructive()).length, 0, "recovered verify licence store writes");
      receipts.offlineVerifyKeepsLicenseAndRecovers = true;
    },
  );
  return { status: "pass", receipts };
}

export async function runNativeUpdateInstallFailure(cdp, navigate) {
  const ui = workflowActions(cdp);
  const update = {
    rid: 7,
    currentVersion: PACKAGE_VERSION,
    version: "0.2.0",
    rawJson: { tier: "patch" },
  };
  return withNativeIpc(
    cdp,
    navigate,
    {
      params: { qaPlatform: "windows" },
      expectedErrors: ["[vr] error update:install-failed"],
      responses: {
        "plugin:updater|check": update,
        "plugin:updater|download_and_install": {
          __seq: [{ __error: "Failed to move the new app into place" }, null],
        },
        rk_shell_open_external: null,
        "plugin:process|restart": null,
      },
    },
    async () => {
      await openNativeAbout(cdp, ui);
      await ui.button("Check for updates", SETTINGS);
      await textPresent(cdp, "patch ready", "Install & relaunch");
      await ui.button("Install & relaunch", SETTINGS);
      await textPresent(
        cdp,
        "install failure explained",
        "The update downloaded, but ViewRight couldn't replace the installed app.",
      );
      const text = await dialogText(cdp);
      assert(
        !text.includes("Couldn't check releases."),
        "Install failure was reported as a check failure",
      );
      assert(
        text.includes("Failed to move the new app into place"),
        "Native failure detail hidden",
      );
      assert(await hasButton(cdp, "Try install again"), "Retry recovery missing");
      same((await ipcCalls(cdp, "plugin:process|restart")).length, 0, "no relaunch after failure");
      same(
        await evaluateJson(cdp, "diagnostic error log", "window.__nativeHost.expectedErrors"),
        ["[vr] error update:install-failed Failed to move the new app into place"],
        "install failure is logged for diagnostics",
      );

      await ui.button("Download signed installer", SETTINGS);
      await waitFor(
        cdp,
        "installer opened",
        `window.__nativeHost.calls.some(c=>c.cmd==='rk_shell_open_external')`,
      );
      same(
        (await ipcCalls(cdp, "rk_shell_open_external")).map((args) => args.url),
        [WINDOWS_INSTALLER],
        "recovery installer URL",
      );

      await ui.button("Try install again", SETTINGS);
      await waitFor(
        cdp,
        "relaunch after retry",
        `window.__nativeHost.calls.filter(c=>c.cmd==='plugin:process|restart').length===1`,
      );
      return {
        status: "pass",
        installAttempts: (await ipcCalls(cdp, "plugin:updater|download_and_install")).length,
      };
    },
  );
}

// Wire shape of rk_shell_associations_status / _set (AssociationStatus / AssociationSetResult).
const handlerRow = (target, preferred) => ({
  target,
  preferredHandler: preferred,
  isDefault: preferred === "app.viewright",
});
const associationStatus = (allSet, overrides = {}) => ({
  groups: ASSOCIATION_IDS.map((id) => ({
    id,
    extensions: [],
    handlers: overrides[id] ?? [handlerRow(`app.viewright.${id}`, allSet ? "app.viewright" : null)],
    allSet: overrides[id] ? false : allSet,
  })),
});
const associationSetResult = (allSet, overrides = {}) => ({
  ...associationStatus(allSet, overrides),
  allSet,
  userActionRequired: false,
});

async function openNativeAssociations(cdp, ui) {
  await mounted(cdp, "native associations");
  await openSettings(cdp, ui, "File associations");
  await waitFor(
    cdp,
    "native association rows",
    `document.querySelector('[data-testid="file-association-formats"]')?.children.length===7`,
  );
}

export async function runNativeFileAssociations(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};

  // macOS: apply sends exactly the selected formats, then re-queries status to verify.
  await withNativeIpc(
    cdp,
    navigate,
    {
      params: { qaPlatform: "mac" },
      responses: {
        rk_shell_associations_status: {
          __after: "rk_shell_associations_set",
          before: associationStatus(false),
          after: associationStatus(true),
        },
        rk_shell_associations_set: associationSetResult(true),
      },
    },
    async () => {
      await openNativeAssociations(cdp, ui);
      await ui.click('[data-testid="file-association-select-all"]');
      await ui.click(association("md"));
      await ui.click('[data-testid="file-association-apply"]');
      await waitFor(
        cdp,
        "verified from fresh status",
        `document.querySelector('[data-testid="file-association-result"]')?.textContent.trim()==="Selected formats verified"`,
      );
      same(
        (await ipcCalls(cdp, "rk_shell_associations_set")).map((call) => call.groupIds),
        [["md"]],
        "selected format ids sent",
      );
      assert(
        (await ipcCalls(cdp, "rk_shell_associations_status")).length >= 2,
        "Apply must re-query association status",
      );
      receipts.applyAndVerify = true;
    },
  );

  // macOS: partial consent is explained and the busy state clears.
  await withNativeIpc(
    cdp,
    navigate,
    {
      params: { qaPlatform: "mac" },
      responses: {
        rk_shell_associations_status: associationStatus(false),
        rk_shell_associations_set: associationSetResult(false),
      },
    },
    async () => {
      await openNativeAssociations(cdp, ui);
      await ui.click('[data-testid="file-association-apply"]');
      await textPresent(
        cdp,
        "partial consent explained",
        "macOS did not approve every selected content type",
      );
      const state = await associationState(cdp);
      assert(
        !state.applyDisabled && state.applyText === "Make ViewRight default",
        `Busy state did not clear: ${JSON.stringify(state)}`,
      );
      assert(
        state.result === "Selected formats are not all verified",
        `Partial consent claimed verification: ${state.result}`,
      );
      receipts.partialConsent = true;
    },
  );

  // macOS: handler diagnostics stay inside Technical details.
  await withNativeIpc(
    cdp,
    navigate,
    {
      params: { qaPlatform: "mac" },
      responses: {
        rk_shell_associations_status: associationStatus(false, {
          md: [
            handlerRow("net.daringfireball.markdown", "app.viewright"),
            handlerRow("io.typora.markdown", "other.app"),
            handlerRow("public.plain-text", null),
          ],
        }),
      },
    },
    async () => {
      await openNativeAssociations(cdp, ui);
      await ui.click("details > summary");
      await waitFor(
        cdp,
        "handler diagnostics",
        `(()=>{const lines=[...document.querySelectorAll('details div')].map(d=>d.textContent.trim());return ["net.daringfireball.markdown → ViewRight","io.typora.markdown → other.app","public.plain-text → no handler"].every(l=>lines.includes(l));})()`,
      );
      receipts.handlerDiagnostics = true;
    },
  );

  // Windows: ownership is reported per format (partial ownership is not collapsed), and the
  // hand-off opens protected Default Apps with every format without claiming a change.
  await withNativeIpc(
    cdp,
    navigate,
    {
      params: { qaPlatform: "windows" },
      responses: {
        rk_shell_associations_status: associationStatus(false, {
          md: [
            handlerRow("extension:.md", "app.viewright"),
            handlerRow("extension:.markdown", "other.app"),
          ],
        }),
        rk_shell_open_default_apps: null,
      },
    },
    async () => {
      await openNativeAssociations(cdp, ui);
      await waitFor(
        cdp,
        "windows ownership rendered",
        `document.querySelector('[data-testid="file-association-formats"]').children[0].innerText.includes('1/2 ViewRight')`,
      );
      const before = (await associationState(cdp)).rows;
      same(before[0].owner, "1/2 ViewRight", "partial Windows ownership");
      same(
        before.slice(1).map((r) => r.owner),
        Array(6).fill("Other app"),
        "other formats' owners",
      );
      await ui.click('[data-testid="file-association-open-windows"]');
      await textPresent(cdp, "windows hand-off notice", "Windows Settings opened");
      assert(
        (await ipcCalls(cdp, "rk_shell_open_default_apps")).length === 1,
        "Default Apps hand-off must open exactly once",
      );
      same(
        await ipcCalls(cdp, "rk_shell_associations_set"),
        [],
        "Windows must not write defaults",
      );
      same((await associationState(cdp)).rows, before, "ownership unchanged by hand-off");
      receipts.windowsOwnership = true;
    },
  );
  return { status: "pass", receipts };
}
