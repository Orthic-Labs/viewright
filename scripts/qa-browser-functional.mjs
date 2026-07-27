#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  collapsedCloseRect,
  collapsedTabState,
  connect,
  evaluate,
  evaluateJson,
  findBrowser,
  getFreePort,
  key,
  mouseClick,
  mouseMove,
  screenshot,
  stopProcessTreeByProfile,
  waitFor,
  waitForHttp,
  waitForPage,
} from "./qa-browser-functional-helpers.mjs";

const ROOT = process.cwd();
const OUT_DIR = resolve(".gstack/qa-reports/screenshots");
const LOG_DIR = resolve(".cache/qa-functional");
const WIDTH = 900;
const HEIGHT = 900;
const legalContract = JSON.parse(readFileSync(resolve("src/generated/legal-contract.json"), "utf8"));
const qaSettings = JSON.stringify({
  legalAcceptanceVersion: legalContract.acceptanceVersion,
  legalAcceptedAt: new Date().toISOString(),
  legalEligibilityBasis: "individual",
  legalMaterialSha256: legalContract.materialSha256,
});

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

const appPort = getFreePort();
const debugPort = getFreePort();
const profileDir = resolve(`.cache/qa-cdp-profile-${debugPort}`);
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });

// Browser QA mocks are deliberately development-only. Serve Vite dev here; production output is
// checked independently by `vite build` in CI/release verification.
const vite = spawn(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(appPort), "--strictPort"], {
  cwd: ROOT,
  env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
const viteOut = [];
const viteErr = [];
vite.stdout.on("data", (chunk) => viteOut.push(chunk));
vite.stderr.on("data", (chunk) => viteErr.push(chunk));

let browser = null;
try {
  const appUrl = `http://127.0.0.1:${appPort}/?qa=1&doc=md`;
  await waitForHttp(appUrl);

  browser = spawn(
    findBrowser(),
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-extensions",
      "--disable-sync",
      "--no-default-browser-check",
      "--no-first-run",
      "--force-device-scale-factor=1",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true },
  );
  browser.unref?.();

  const page = await waitForPage(debugPort);
  const cdp = await connect(page.webSocketDebuggerUrl);
  try {
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `localStorage.setItem("vr.settings.v1", ${JSON.stringify(qaSettings)});`,
    });

    const routeChecks = [
      ["md", "source-notes", "viewright-functional-md.png"],
      ["txt", "scratch", "viewright-functional-txt.png"],
      ["html", "local-preview", "viewright-functional-html.png"],
      ["image", "sample", "viewright-functional-image.png"],
    ];
    const routeResults = [];
    for (const [doc, expectedTitle, shotName] of routeChecks) {
      await cdp.send("Page.navigate", { url: `http://127.0.0.1:${appPort}/?qa=1&doc=${doc}` });
      await waitFor(cdp, `${doc} app mounted`, "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5");
      await waitFor(cdp, `${doc} tab opened`, `document.body.innerText.includes(${JSON.stringify(expectedTitle)})`);
      const frame = await evaluateJson(
        cdp,
        `${doc} frame`,
        `(() => {
          const plane = document.querySelector('[data-vr-content-plane]');
          const before = plane ? getComputedStyle(plane, '::before') : null;
          return {
            planeClass: String(plane?.getAttribute('class') ?? ''),
            cornerBackground: before ? before.backgroundImage : '',
            bootVisible: !!document.querySelector('#vr-boot'),
          };
        })()`,
      );
      // The curved corner is a painted ::before overlay, not a border-radius clip.
      if (!frame.planeClass.includes("overflow-hidden") || !frame.cornerBackground.includes("radial-gradient")) {
        throw new Error(`${doc} route lost the curved content frame: class=${frame.planeClass} background=${frame.cornerBackground}`);
      }
      if (frame.bootVisible) throw new Error(`${doc} route still shows boot screen after app readiness.`);
      if (doc === "md") {
        await waitFor(
          cdp,
          "md hybrid prose visible",
          `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            return !!editor && editor.textContent.includes("Source editor QA") && editor.textContent.includes("This markdown file exists only in browser QA mode.");
          })()`,
        );
        const mdVisual = await evaluateJson(
          cdp,
          "md hybrid visual style",
          `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const heading = editor?.querySelector("h1");
            const style = heading ? getComputedStyle(heading) : null;
            return {
              text: heading?.textContent || "",
              color: style?.color || "",
              display: style?.display || "",
            };
          })()`,
        );
        if (mdVisual.text !== "Source editor QA" || mdVisual.color === "rgba(0, 0, 0, 0)" || mdVisual.display === "none") {
          throw new Error(`Markdown Hybrid prose is not visibly styled: ${JSON.stringify(mdVisual)}`);
        }
      }
      routeResults.push({ doc, expectedTitle, screenshot: await screenshot(cdp, OUT_DIR, shotName) });
    }

    await cdp.send("Page.navigate", { url: appUrl });
    await waitFor(cdp, "settings trigger", "!!document.querySelector('[aria-label=\"Settings\"]')");
    const settingsOpened = await evaluate(
      cdp,
      "open settings trigger",
      `(() => { const trigger = document.querySelector('[aria-label="Settings"]'); trigger.click(); return true; })()`,
    );
    if (!settingsOpened) throw new Error("Settings trigger could not be activated.");
    await screenshot(cdp, OUT_DIR, "viewright-functional-settings-click.png");
    await waitFor(cdp, "settings dialog", "!!document.querySelector('[role=\"dialog\"][aria-labelledby=\"settings-title\"]')");
    const themeTarget = await evaluateJson(
      cdp,
      "theme target",
      `(() => { const r = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Theme').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseClick(cdp, themeTarget.x, themeTarget.y);
    await waitFor(cdp, "macOS material control", "!!document.querySelector('[aria-label=\"Mac shell solid\"]')");
    const solidTarget = await evaluateJson(
      cdp,
      "solid material target",
      `(() => { const r = document.querySelector('[aria-label="Mac shell solid"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseClick(cdp, solidTarget.x, solidTarget.y);
    await waitFor(cdp, "solid shell state", "document.documentElement.dataset.shellMaterial === 'solid'");
    const translucentTarget = await evaluateJson(
      cdp,
      "translucent material target",
      `(() => { const r = document.querySelector('[aria-label="Mac shell translucent"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseClick(cdp, translucentTarget.x, translucentTarget.y);
    await waitFor(cdp, "translucent shell state", "document.documentElement.dataset.shellMaterial === 'translucent'");
    const materialStyle = await evaluateJson(
      cdp,
      "translucent shell style",
      `(() => {
        const sidebar = document.querySelector('[data-vr-sidebar]');
        const titlebar = document.querySelector('header.vr-chrome');
        const main = document.querySelector('.vr-app-shell > main');
        const content = document.querySelector('[data-vr-content-plane]');
        const style = getComputedStyle(sidebar);
        const titlebarStyle = getComputedStyle(titlebar);
        const corner = getComputedStyle(content, '::before');
        return {
          sidebarBackground: style.backgroundColor,
          titlebarBackground: titlebarStyle.backgroundColor,
          mainBackground: getComputedStyle(main).backgroundColor,
          borderRightWidth: style.borderRightWidth,
          cornerDisplay: corner.display,
          cornerRadius: getComputedStyle(content).borderTopLeftRadius,
          panel: style.getPropertyValue('--panel').trim(),
        };
      })()`,
    );
    if (
      materialStyle.sidebarBackground !== materialStyle.titlebarBackground ||
      !materialStyle.sidebarBackground.endsWith(", 0.22)") ||
      materialStyle.mainBackground !== "rgba(0, 0, 0, 0)" ||
      materialStyle.borderRightWidth !== "1px" ||
      materialStyle.cornerDisplay !== "none" ||
      materialStyle.cornerRadius !== "24px" ||
      !materialStyle.panel.startsWith("rgb(")
    ) {
      throw new Error(`Mac shell material styling missing: ${JSON.stringify(materialStyle)}`);
    }
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const backdrop = document.createElement("div");
        backdrop.dataset.qaShellBackdrop = "true";
        Object.assign(backdrop.style, {
          position: "fixed",
          inset: "0",
          zIndex: "0",
          background: "linear-gradient(135deg, #2d7ff9 0 25%, #f97316 25% 50%, #8b5cf6 50% 75%, #22c55e 75%)",
        });
        document.body.prepend(backdrop);
        const shell = document.querySelector(".vr-app-shell");
        shell.style.position = "relative";
        shell.style.zIndex = "1";
      })()`,
    });
    await key(cdp, "Escape", "Escape", 27, 0);
    await waitFor(cdp, "settings closed", "!document.querySelector('[role=\"dialog\"][aria-labelledby=\"settings-title\"]')");
    const materialScreenshot = await screenshot(cdp, OUT_DIR, "viewright-functional-mac-shell-material.png");

    await cdp.send("Page.navigate", { url: appUrl });
    await waitFor(cdp, "md app mounted for close-X", "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5");
    for (let i = 0; i < 4; i++) {
      await key(cdp, "n", "KeyN", 78, 2);
      await sleep(350);
    }
    await waitFor(cdp, "five tabs created", "document.querySelectorAll('[data-vr-tab-path]').length >= 5");
    await key(cdp, "e", "KeyE", 69, 2);
    await waitFor(cdp, "sidebar collapsed", "!!(document.querySelector('aside.w-10') || document.querySelector('[title=\"Show sidebar\"]'))");
    await sleep(500);

    const beforeClose = await evaluateJson(
      cdp,
      "close-X before",
      `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, activePath: document.querySelector('[data-vr-tab-path].vr-collapsed-tab-fuse')?.dataset.vrTabPath || null }))()`,
    );
    const focusRoute = await evaluateJson(
      cdp,
      "close-X focus target",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        if (!(el instanceof HTMLButtonElement)) return { ok: false, reason: "missing tab" };
        el.focus();
        return { ok: true, label: el.getAttribute("aria-label") || el.getAttribute("title") || null };
      })()`,
    );
    if (!focusRoute.ok) throw new Error(`Collapsed close-X focus setup failed: ${JSON.stringify(focusRoute)}`);
    await waitFor(cdp, "focus close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await key(cdp, "Tab", "Tab", 9);
    const focusCloseState = await evaluateJson(
      cdp,
      "close-X focus state",
      `(() => {
        const close = document.querySelector('.vr-collapsed-tab-close');
        const active = document.activeElement;
        return {
          closeFocused: !!close && active === close,
          activeLabel: active?.getAttribute?.("aria-label") || active?.getAttribute?.("title") || active?.textContent || null,
          closeLabel: close?.getAttribute("aria-label") || null
        };
      })()`,
    );
    if (!focusCloseState.closeFocused) {
      throw new Error(`Collapsed close-X did not receive keyboard focus: ${JSON.stringify(focusCloseState)}`);
    }
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-focus.png");
    await key(cdp, "Tab", "Tab", 9, 8);
    const focusReturnState = await evaluateJson(
      cdp,
      "close-X focus return",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        return {
          returnedToTab: !!el && document.activeElement === el,
          activeLabel: document.activeElement?.getAttribute?.("aria-label") || document.activeElement?.getAttribute?.("title") || document.activeElement?.textContent || null
        };
      })()`,
    );
    if (!focusReturnState.returnedToTab) {
      throw new Error(`Collapsed close-X Shift+Tab did not return focus to the tab: ${JSON.stringify(focusReturnState)}`);
    }

    const target = await evaluateJson(
      cdp,
      "close-X target",
      `(() => { const tabs = [...document.querySelectorAll('[data-vr-tab-path]')]; const el = tabs[1]; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseMove(cdp, target.x, target.y);
    await waitFor(cdp, "close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-before.png");
    const close1 = await collapsedCloseRect(cdp, "close-X first rect");
    await mouseClick(cdp, close1.x, close1.y);
    await sleep(800);
    const afterFirst = await collapsedTabState(cdp, "close-X after first");
    const afterFirstActive = await evaluateJson(
      cdp,
      "active path after inactive close",
      `(() => ({ activePath: document.querySelector('[data-vr-tab-path].vr-collapsed-tab-fuse')?.dataset.vrTabPath || null }))()`,
    );
    if (afterFirst.count !== beforeClose.count - 1 || afterFirst.closeLabel || afterFirstActive.activePath !== beforeClose.activePath) {
      throw new Error(`Collapsed inactive close did not leave the active document alone: ${JSON.stringify({ beforeClose, afterFirst, afterFirstActive })}`);
    }
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-after-first.png");
    const target2 = await evaluateJson(
      cdp,
      "close-X second target",
      `(() => { const tabs = [...document.querySelectorAll('[data-vr-tab-path]')]; const el = tabs[1]; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await mouseMove(cdp, target2.x, target2.y);
    await waitFor(cdp, "second close-X appears after fresh hover", "!!document.querySelector('.vr-collapsed-tab-close')");
    const close2 = await collapsedCloseRect(cdp, "close-X second rect");
    await mouseClick(cdp, close2.x, close2.y);
    await sleep(800);
    const afterSecond = await collapsedTabState(cdp, "close-X after second");
    if (afterSecond.count !== beforeClose.count - 2 || afterSecond.closeLabel) {
      throw new Error(`Collapsed close-X second fresh hover did not close the next inactive tab cleanly: ${JSON.stringify({ beforeClose, afterFirst, afterSecond })}`);
    }
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-after-second.png");

    const activeTarget = await evaluateJson(
      cdp,
      "active close-X target",
      `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs.find((tab) => tab.classList.contains('vr-collapsed-tab-fuse')) || tabs.at(-1);
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`,
    );
    await mouseMove(cdp, activeTarget.x, activeTarget.y);
    await waitFor(cdp, "active tab close-X appears", "!!document.querySelector('.vr-collapsed-tab-close')");
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-active-before.png");
    const activeClose = await collapsedCloseRect(cdp, "active close-X rect");
    await mouseClick(cdp, activeClose.x, activeClose.y);
    await sleep(800);
    const afterActive = await collapsedTabState(cdp, "close-X after active tab");
    const activeAfterClose = await evaluateJson(
      cdp,
      "active path after active close",
      `(() => ({ activePath: document.querySelector('[data-vr-tab-path].vr-collapsed-tab-fuse')?.dataset.vrTabPath || null }))()`,
    );
    if (afterActive.count !== afterSecond.count - 1 || afterActive.closeLabel || !activeAfterClose.activePath) {
      throw new Error(`Collapsed close-X did not focus a remaining tab: ${JSON.stringify({ afterSecond, activeTarget, afterActive, activeAfterClose })}`);
    }
    await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-active-after.png");

    console.log(
      JSON.stringify(
        {
          status: "ok",
          routes: routeResults,
          macShellMaterial: { materialStyle, screenshot: materialScreenshot },
          collapsedClose: {
            beforeClose,
            focusRoute,
            focusCloseState,
            focusReturnState,
            afterFirst,
            afterSecond,
            afterActive,
            activeAfterClose,
            firstLabel: close1.label,
            secondLabel: close2.label,
            activeLabel: activeClose.label,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    cdp.close();
  }
} finally {
  writeFileSync(join(LOG_DIR, `vite-${appPort}.out.log`), Buffer.concat(viteOut));
  writeFileSync(join(LOG_DIR, `vite-${appPort}.err.log`), Buffer.concat(viteErr));
  if (browser && !browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
}
