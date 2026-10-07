#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import {
  tabCloseRect,
  tabStripState,
  connect,
  evaluate,
  evaluateJson,
  fail,
  findBrowser,
  getFreePort,
  key,
  mouseClick,
  mouseDoubleClick,
  mouseDrag,
  mouseMove,
  screenshot,
  stopProcessTreeByProfile,
  waitFor,
  waitForAnimationFrames,
  waitForHttp,
  waitForPage,
} from "./qa-browser-functional-helpers.mjs";

import { runProtectedAuthoring } from "./qa-protected-authoring.mjs";
import { runHtmlAuthoring } from "./qa-html-authoring.mjs";
import { runDocumentCorpus } from "./qa-document-corpus.mjs";
import { runSourceMap } from "./qa-source-map.mjs";
import { runMarkdownTables } from "./qa-markdown-tables.mjs";
import { runMarkdownCommands } from "./qa-markdown-commands.mjs";
import { runMarkdownStructural } from "./qa-markdown-structural.mjs";
import { runDocxAuthoring } from "./qa-docx-authoring.mjs";
import { runDocxCorpusConsolidation } from "./qa-docx-corpus-consolidation.mjs";
import { materializeDocxCorpus } from "./lib/docx-corpus-qa-fixtures.mjs";
import { runMarkdownInsertion } from "./qa-markdown-insertion.mjs";
import { runHtmlInteractive } from "./qa-html-interactive.mjs";
import { runMarkdownLarge } from "./qa-markdown-large.mjs";
import { runQualityJourneys } from "./qa-quality-journeys.mjs";
import { runImageViewer } from "./qa-image-viewer.mjs";
import { runPdfAuthoring } from "./qa-pdf-authoring.mjs";
import { runAppLifecycle } from "./qa-app-lifecycle.mjs";
import { checkTabOverview } from "./qa-tab-overview.mjs";
import { checkTabReorder } from "./qa-tab-reorder.mjs";
import { qaBuildFingerprint, qaBuildMatches, recordQaBuild } from "./qa-build-cache.mjs";
import {
  runMarkdownConsolidation,
  runMarkdownOutcomeExtensions,
} from "./qa-markdown-consolidation.mjs";
import { runHtmlConsolidation } from "./qa-html-consolidation.mjs";
import {
  runNativeBlockDraftLifecycle,
  runShellConsolidation,
  runShellExtensions,
} from "./qa-shell-consolidation.mjs";
import { runMdxConsolidation } from "./qa-mdx-consolidation.mjs";
import { runFormatsConsolidation } from "./qa-formats-consolidation.mjs";
import { runSearchConsolidation } from "./qa-search-consolidation.mjs";
import { runPreferencesConsolidation } from "./qa-preferences-consolidation.mjs";
import { runStateConsolidation } from "./qa-state-consolidation.mjs";
import { runWebConsolidation } from "./qa-web-consolidation.mjs";
import { runPlatformConsolidation } from "./qa-platform-consolidation.mjs";

const ROOT = process.cwd();
const LOG_DIR = resolve(process.env.VIEWRIGHT_QA_ARTIFACT_DIR ?? ".cache/qa-functional");
const OUT_DIR = process.env.VIEWRIGHT_QA_ARTIFACT_DIR
  ? join(LOG_DIR, "screenshots")
  : resolve(".gstack/qa-reports/screenshots");
const QA_BUILD_DIR = join(LOG_DIR, "dist");
const WIDTH = 900;
const HEIGHT = 900;

// Wave-2 titlebar strip: a dirty document marks its ACTIVE tab — `.vr-tab-dirty`, the
// `[data-vr-tab-dirty-indicator]` dot, and an " — Unsaved edits" aria-label suffix. No visible
// "unsaved" text exists anywhere in the shell anymore (the old status bar is gone), so dirtied/
// clean assertions read the tab marker rather than `innerText`.
const QA_ACTIVE_TAB_DIRTY = `(() => {
  const tab = document.querySelector('[data-vr-tab-path][aria-selected="true"]');
  if (!tab) return false;
  return (
    tab.classList.contains('vr-tab-dirty') &&
    !!tab.querySelector('[data-vr-tab-dirty-indicator]') &&
    (tab.getAttribute('aria-label') ?? '').includes('Unsaved edits')
  );
})()`;

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

async function navigateQa(cdp, url) {
  const navigationToken = `${Date.now()}-${Math.random()}`;
  await evaluate(
    cdp,
    "mark previous QA document",
    `window.__qaNavigationToken=${JSON.stringify(navigationToken)}`,
  );
  let settled = false;
  const navigation = cdp.send("Page.navigate", { url }).finally(() => {
    settled = true;
  });
  // Markdown interaction intentionally dirties its fixture. Accept only this QA browser's native
  // unsaved-work prompt so subsequent format routes remain reachable.
  for (let attempt = 0; attempt < 20 && !settled; attempt += 1) {
    await sleep(50);
    try {
      await cdp.send("Page.handleJavaScriptDialog", { accept: true });
    } catch {
      // No dialog on clean routes.
    }
  }
  await Promise.race([
    navigation,
    sleep(10_000).then(() => {
      throw new Error(`Timed out navigating browser QA to ${url}`);
    }),
  ]);
  await waitFor(
    cdp,
    "fresh QA app mounted after navigation",
    `window.__qaNavigationToken!==${JSON.stringify(navigationToken)}&&location.href===${JSON.stringify(url)}&&(document.querySelector('[data-vr-content-plane]')||document.body?.innerText.includes('Agree & continue'))`,
  );
  await waitForAnimationFrames(cdp, "fresh QA app effects settle", 3);
}

async function appShortcut(cdp, keyName, code) {
  await evaluate(
    cdp,
    `dispatch Ctrl+${keyName.toUpperCase()}`,
    `window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(keyName)}, code: ${JSON.stringify(code)}, ctrlKey: true, bubbles: true, cancelable: true }))`,
  );
}

async function openAppFind(cdp, selector) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await appShortcut(cdp, "f", "KeyF");
    await sleep(100);
    if (
      await evaluateJson(
        cdp,
        "find shortcut result",
        `!!document.querySelector(${JSON.stringify(selector)})`,
      )
    )
      return;
  }
  throw new Error("Timed out waiting for app Find shortcut.");
}

async function waitForHtmlPreviewContent(cdp) {
  await waitFor(
    cdp,
    "interactive HTML authored content",
    `(() => {
      const iframe = document.querySelector('iframe[title="Interactive HTML preview"]');
      const srcdoc = iframe?.getAttribute('srcdoc') ?? '';
      if (!srcdoc.includes('Local HTML preview')) return false;
      const parsed = new DOMParser().parseFromString(srcdoc, 'text/html');
      parsed.querySelectorAll('script,style').forEach((node) => node.remove());
      return (parsed.body?.innerText ?? parsed.body?.textContent ?? '').includes('Local HTML preview');
    })()`,
  );
  await evaluate(
    cdp,
    "reset interactive HTML visual position",
    `(() => {
      const iframe = document.querySelector('iframe[title="Interactive HTML preview"]');
      const srcdoc = iframe?.getAttribute('srcdoc') ?? '';
      const match = srcdoc.match(/const sessionId = ([^;]+);/);
      if (!match || !iframe?.contentWindow) return false;
      iframe.contentWindow.postMessage({
        type: 'viewright:interactive-html-scroll-top',
        sessionId: JSON.parse(match[1]),
      }, '*');
      return true;
    })()`,
  );
  await waitForAnimationFrames(cdp, "interactive HTML child paint", 6);
  await sleep(1_000);
}

async function waitForSafeHtmlPreviewContent(cdp) {
  await waitFor(
    cdp,
    "safe HTML authored content",
    `(() => {
      const iframe = document.querySelector('iframe[title="HTML preview"]');
      const srcdoc = iframe?.getAttribute('srcdoc') ?? '';
      if (!srcdoc.includes('Local HTML preview')) return false;
      const parsed = new DOMParser().parseFromString(srcdoc, 'text/html');
      parsed.querySelectorAll('script,style').forEach((node) => node.remove());
      return (parsed.body?.innerText ?? parsed.body?.textContent ?? '').includes('Local HTML preview');
    })()`,
  );
  await waitForAnimationFrames(cdp, "safe HTML child paint", 6);
  await sleep(500);
}

const appPort = getFreePort();
const debugPort = getFreePort();
const profileDir = resolve(`.cache/qa-cdp-profile-${debugPort}`);
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });

const buildFingerprint = qaBuildFingerprint(ROOT);
const reuseBuild =
  process.argv.includes("--reuse-build") && qaBuildMatches(QA_BUILD_DIR, buildFingerprint);
const build = reuseBuild
  ? { status: 0 }
  : spawnSync(
      process.execPath,
      [resolve("node_modules/vite/bin/vite.js"), "build", "--outDir", QA_BUILD_DIR],
      {
        cwd: ROOT,
        env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
        stdio: "inherit",
        windowsHide: true,
      },
    );
if (build.status !== 0) fail(`Vite QA build failed with exit code ${build.status ?? 1}.`);
if (!reuseBuild) recordQaBuild(QA_BUILD_DIR, buildFingerprint);
console.log(
  JSON.stringify({ event: "qa_build", reused: reuseBuild, fingerprint: buildFingerprint }),
);

const journeyArgumentIndex = process.argv.indexOf("--journey");
const needsDocxCorpus =
  journeyArgumentIndex < 0 ||
  process.argv[journeyArgumentIndex + 1]?.split(",").includes("docx-corpus-consolidation");
const docxCorpus = needsDocxCorpus
  ? await materializeDocxCorpus(join(QA_BUILD_DIR, "qa-docx-corpus"))
  : null;

const vite = spawn(
  process.execPath,
  [
    resolve("node_modules/vite/bin/vite.js"),
    "preview",
    "--outDir",
    QA_BUILD_DIR,
    "--host",
    "127.0.0.1",
    "--port",
    String(appPort),
    "--strictPort",
  ],
  {
    cwd: ROOT,
    env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  },
);
const viteOut = [];
const viteErr = [];
vite.stdout.on("data", (chunk) => viteOut.push(chunk));
vite.stderr.on("data", (chunk) => viteErr.push(chunk));

async function runBrowserQa() {
  let browser = null;
  const stop = (signal) => {
    if (browser && !browser.killed) browser.kill("SIGKILL");
    if (!vite.killed) vite.kill("SIGKILL");
    stopProcessTreeByProfile(profileDir);
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  const onInterrupt = () => stop("SIGINT");
  const onTerminate = () => stop("SIGTERM");
  process.once("SIGINT", onInterrupt);
  process.once("SIGTERM", onTerminate);
  try {
    const appUrl = `http://127.0.0.1:${appPort}/?qa=1&doc=md`;
    await waitForHttp(appUrl);

    browser = spawn(
      findBrowser(),
      [
        "--headless=new",
        "--no-startup-window",
        "--enable-automation",
        "--disable-gpu",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-extensions",
        "--disable-sync",
        "--no-default-browser-check",
        "--no-first-run",
        "--force-device-scale-factor=1",
        "--remote-allow-origins=*",
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${profileDir}`,
        `--window-size=${WIDTH},${HEIGHT}`,
        "about:blank",
      ],
      { stdio: "ignore", windowsHide: true },
    );
    browser.unref?.();

    let browserEndpoint;
    const endpointDeadline = Date.now() + 30_000;
    while (!browserEndpoint && Date.now() < endpointDeadline) {
      try {
        browserEndpoint = await fetch(`http://127.0.0.1:${debugPort}/json/version`, {
          signal: AbortSignal.timeout(1_000),
        }).then((response) => response.json());
      } catch {
        await sleep(100);
      }
    }
    if (!browserEndpoint?.webSocketDebuggerUrl)
      throw new Error("Headless QA browser endpoint unavailable.");
    const browserControl = await connect(browserEndpoint.webSocketDebuggerUrl);
    const { arguments: browserArguments } = await browserControl.send(
      "Browser.getBrowserCommandLine",
    );
    if (
      !browserArguments.includes("--headless=new") ||
      !browserArguments.includes(`--user-data-dir=${profileDir}`)
    ) {
      browserControl.close();
      throw new Error("QA input requires headless browser with this run's isolated profile.");
    }
    console.log(
      JSON.stringify({
        event: "qa_input_scope",
        headless: true,
        isolatedProfile: true,
        transport: "cdp",
      }),
    );
    await browserControl.send("Target.createTarget", { url: "about:blank", background: true });
    browserControl.close();
    const page = await waitForPage(debugPort);
    const cdp = await connect(page.webSocketDebuggerUrl);
    const runtimeIssues = [];
    try {
      cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
        runtimeIssues.push({
          kind: "exception",
          message: exceptionDetails?.exception?.description ?? exceptionDetails?.text ?? "Unknown",
        });
      });
      cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
        if (type !== "error" && type !== "assert") return;
        runtimeIssues.push({
          kind: `console.${type}`,
          message: (args ?? []).map((arg) => arg.value ?? arg.description ?? "").join(" "),
        });
      });
      const requestUrls = new Map();
      cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
        requestUrls.set(requestId, request.url);
      });
      cdp.on("Network.loadingFailed", ({ requestId, canceled, errorText, type }) => {
        if (canceled || errorText === "net::ERR_ABORTED") return;
        runtimeIssues.push({
          kind: "network.failed",
          message: `${type ?? "resource"}: ${errorText}`,
          url: requestUrls.get(requestId),
        });
      });
      cdp.on("Network.responseReceived", ({ response, type }) => {
        if ((response?.status ?? 0) < 400) return;
        runtimeIssues.push({
          kind: "network.http",
          message: `${type ?? "resource"}: ${response.status} ${response.url}`,
        });
      });
      await cdp.send("Page.enable");
      await cdp.send("Target.setDiscoverTargets", { discover: true });
      await cdp.send("Runtime.enable");
      await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await cdp.send("Network.enable");

      await navigateQa(cdp, appUrl);
      await waitFor(
        cdp,
        "app or first-run license mounted",
        `document.querySelector('[data-vr-content-plane]') || document.body?.innerText.includes('Agree & continue')`,
      );
      const licenseVisible = await evaluateJson(
        cdp,
        "first-run license state",
        `document.body?.innerText.includes('Agree & continue') ?? false`,
      );
      if (licenseVisible) {
        await evaluate(
          cdp,
          "accept first-run license inputs",
          `(() => {
          document.querySelector('input[value="individual"]')?.click();
          document.querySelector('input[type="checkbox"]')?.click();
        })()`,
        );
        await sleep(150);
        await evaluate(
          cdp,
          "continue from first-run license",
          `([...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Agree & continue')))?.click()`,
        );
        await waitFor(
          cdp,
          "app mounted after license",
          "!!document.querySelector('[data-vr-content-plane]')",
        );
      }

      const journeyRunners = {
        lifecycle: runAppLifecycle,
        "lifecycle-md": (cdp, navigate) =>
          runAppLifecycle(cdp, navigate, { restoreMarkdown: true }),
        pdf: runPdfAuthoring,
        image: runImageViewer,
        quality: runQualityJourneys,
        "tab-reorder": async (cdp, navigate) => {
          await navigate("txt");
          await waitFor(
            cdp,
            "text pane ready for native reorder",
            `!!document.querySelector('[data-vr-pane-state="active"] .cm-editor')`,
          );
          return checkTabReorder(cdp);
        },
        find: (cdp, navigate) => runQualityJourneys(cdp, navigate, { onlyHtmlFind: true }),
        html: runHtmlAuthoring,
        corpus: runDocumentCorpus,
        commands: runMarkdownCommands,
        structural: runMarkdownStructural,
        docx: runDocxAuthoring,
        insertion: runMarkdownInsertion,
        interactive: runHtmlInteractive,
        large: runMarkdownLarge,
        tables: runMarkdownTables,
        sourceMap: runSourceMap,
        protected: runProtectedAuthoring,
        "markdown-consolidation": runMarkdownConsolidation,
        "html-consolidation": runHtmlConsolidation,
        "shell-consolidation": runShellConsolidation,
        "markdown-extensions": runMarkdownOutcomeExtensions,
        "shell-extensions": runShellExtensions,
        "block-draft-lifecycle": runNativeBlockDraftLifecycle,
        "mdx-consolidation": runMdxConsolidation,
        "formats-consolidation": runFormatsConsolidation,
        "search-consolidation": runSearchConsolidation,
        "preferences-consolidation": runPreferencesConsolidation,
        "state-consolidation": runStateConsolidation,
        "web-consolidation": runWebConsolidation,
        "platform-consolidation": runPlatformConsolidation,
        "docx-corpus-consolidation": (cdp, navigate) =>
          runDocxCorpusConsolidation(
            cdp,
            (doc, fileName) => navigate(`${doc}&file=${encodeURIComponent(fileName)}`),
            { fixtures: docxCorpus.files },
          ),
      };
      if (process.argv.includes("--journey")) {
        const selections = process.argv[process.argv.indexOf("--journey") + 1].split(",");
        const failures = [];
        for (const selected of selections) {
          // `scripts/qa-x.mjs#runX` runs an exported journey that is not yet registered here.
          const [modulePath, exportName] = selected.split("#");
          const runner = exportName
            ? (await import(pathToFileURL(resolve(modulePath)).href))[exportName]
            : journeyRunners[selected];
          if (!runner) throw new Error(`Unknown focused journey: ${selected}`);
          const issueStart = runtimeIssues.length;
          try {
            const receipt = await runner(cdp, (doc) =>
              navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
            );
            const issues = runtimeIssues.slice(issueStart);
            if (issues.length)
              throw new Error(`Focused ${selected} runtime errors: ${JSON.stringify(issues)}`);
            writeFileSync(
              join(LOG_DIR, `${selected.replace(/[^\w.-]+/g, "_")}-focused.json`),
              `${JSON.stringify({ scope: selected, status: "pass", ...receipt }, null, 2)}\n`,
            );
            console.log(JSON.stringify({ status: "pass", scope: selected, receipt }));
          } catch (error) {
            const diagnostic = await evaluateJson(
              cdp,
              "focused failure diagnostic",
              `({url:location.href,body:document.body.innerText.slice(-10000),focus:document.activeElement?.outerHTML?.slice(0,1000),tabs:[...document.querySelectorAll('[data-vr-tab-path]')].map(el=>({path:el.dataset.vrTabPath,selected:el.getAttribute('aria-selected'),dirty:el.classList.contains('vr-tab-dirty')}))})`,
            ).catch(() => null);
            writeFileSync(
              join(LOG_DIR, `${selected.replace(/[^\w.-]+/g, "_")}-focused.json`),
              `${JSON.stringify({ scope: selected, status: "fail", message: String(error), diagnostic, runtimeIssues: runtimeIssues.slice(issueStart) }, null, 2)}\n`,
            );
            console.log(
              JSON.stringify({ status: "fail", scope: selected, message: String(error) }),
            );
            if (!process.argv.includes("--keep-going")) throw error;
            failures.push(error);
          }
        }
        if (failures.length)
          throw new AggregateError(failures, `${failures.length} focused workflows failed`);
        return;
      }
      const protectedAuthoring = await runProtectedAuthoring(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "protected-authoring.json"),
        `${JSON.stringify(protectedAuthoring, null, 2)}\n`,
      );

      const htmlAuthoring = await runHtmlAuthoring(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "html-authoring.json"),
        `${JSON.stringify(htmlAuthoring, null, 2)}\n`,
      );

      const qualityJourneys = await runQualityJourneys(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "quality-journeys.json"),
        `${JSON.stringify(qualityJourneys, null, 2)}\n`,
      );

      const imageViewer = await runImageViewer(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "image-viewer.json"),
        `${JSON.stringify(imageViewer, null, 2)}\n`,
      );

      const pdfAuthoring = await runPdfAuthoring(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "pdf-authoring.json"),
        `${JSON.stringify(pdfAuthoring, null, 2)}\n`,
      );

      const appLifecycle = await runAppLifecycle(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "app-lifecycle.json"),
        `${JSON.stringify(appLifecycle, null, 2)}\n`,
      );
      const docxAuthoring = await runDocxAuthoring(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "docx-authoring.json"),
        `${JSON.stringify(docxAuthoring, null, 2)}\n`,
      );

      const documentCorpus = await runDocumentCorpus(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "document-corpus.json"),
        `${JSON.stringify(documentCorpus, null, 2)}\n`,
      );

      const markdownInsertion = await runMarkdownInsertion(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "markdown-insertion.json"),
        `${JSON.stringify(markdownInsertion, null, 2)}\n`,
      );
      const htmlInteractive = await runHtmlInteractive(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "html-interactive.json"),
        `${JSON.stringify(htmlInteractive, null, 2)}\n`,
      );

      const markdownCommands = await runMarkdownCommands(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "markdown-commands.json"),
        `${JSON.stringify(markdownCommands, null, 2)}\n`,
      );

      const markdownStructural = await runMarkdownStructural(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "markdown-structural.json"),
        `${JSON.stringify(markdownStructural, null, 2)}\n`,
      );

      const markdownTables = await runMarkdownTables(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(
        join(LOG_DIR, "markdown-tables.json"),
        `${JSON.stringify(markdownTables, null, 2)}\n`,
      );

      const sourceMap = await runSourceMap(cdp, (doc) =>
        navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
      );
      writeFileSync(join(LOG_DIR, "source-map.json"), `${JSON.stringify(sourceMap, null, 2)}\n`);

      const consolidation = {};
      for (const selected of [
        "markdown-extensions",
        "html-consolidation",
        "shell-extensions",
        "mdx-consolidation",
        "formats-consolidation",
        "docx-corpus-consolidation",
        "search-consolidation",
        "preferences-consolidation",
        "state-consolidation",
        "web-consolidation",
        "platform-consolidation",
      ]) {
        const receipt = await journeyRunners[selected](cdp, (doc) =>
          navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
        );
        consolidation[selected] = receipt;
        writeFileSync(
          join(LOG_DIR, `${selected}.json`),
          `${JSON.stringify({ scope: selected, ...receipt }, null, 2)}\n`,
        );
      }

      const moduleJourneys = JSON.parse(
        readFileSync(resolve("scripts/qa-e2e-journeys.json"), "utf8"),
      ).journeys;
      for (const spec of moduleJourneys) {
        const [modulePath, exportName] = spec.split("#");
        const run = (await import(pathToFileURL(resolve(modulePath)).href))[exportName];
        if (!run) throw new Error(`Missing E2E journey export: ${spec}`);
        const issueStart = runtimeIssues.length;
        const receipt = await run(cdp, (doc) =>
          navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaQuality=1&doc=${doc}`),
        );
        const issues = runtimeIssues.slice(issueStart);
        if (issues.length) throw new Error(`${spec} runtime errors: ${JSON.stringify(issues)}`);
        consolidation[spec] = receipt;
      }

      const routeChecks = [
        ["md", "source-notes", "viewright-functional-md.png"],
        ["txt", "scratch", "viewright-functional-txt.png"],
        ["html", "local-preview", "viewright-functional-html.png"],
        ["htmlSource", "vite-source-shell", "viewright-functional-html-source-shell.png"],
        ["image", "sample", "viewright-functional-image.png"],
      ];
      const routeResults = [];
      for (const [doc, expectedTitle, shotName] of routeChecks) {
        await navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&doc=${doc}`);
        await waitFor(
          cdp,
          `${doc} app mounted`,
          "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5",
        );
        await waitFor(
          cdp,
          `${doc} tab opened`,
          `document.body.innerText.includes(${JSON.stringify(expectedTitle)})`,
        );
        if (doc === "html") {
          await waitForHtmlPreviewContent(cdp);
          await evaluate(
            cdp,
            "switch general HTML visual QA to Safe",
            `document.querySelector('button[role="switch"][aria-checked="true"]')?.click()`,
          );
          await waitForSafeHtmlPreviewContent(cdp);
        } else if (doc === "htmlSource") {
          await waitFor(
            cdp,
            "source-shell development-server notice",
            `(() => {
            const iframe = document.querySelector('iframe[title="Interactive HTML preview"]');
            const srcdoc = iframe?.getAttribute('srcdoc') ?? '';
            return srcdoc.includes('data-vr-preview-issue="development-server-required"')
              && srcdoc.includes('Development server required')
              && !srcdoc.includes('id="vr-boot"');
          })()`,
          );
          await waitForAnimationFrames(cdp, "source-shell notice paint", 6);
          await sleep(500);
        }
        const frame = await evaluateJson(
          cdp,
          `${doc} frame`,
          `(() => {
          const plane = document.querySelector('[data-vr-content-plane]');
          const corner = plane?.parentElement?.querySelector(':scope > svg[data-vr-content-corner]');
          const path = corner?.querySelector('path');
          return {
            planeClass: String(plane?.getAttribute('class') ?? ''),
            cornerPath: path?.getAttribute('d') ?? '',
            cornerFill: corner ? getComputedStyle(corner).fill : '',
            bootVisible: !!document.querySelector('#vr-boot'),
          };
        })()`,
        );
        // The curved corner is a painted SVG overlay (fill = chrome), not a border-radius clip.
        if (
          !frame.planeClass.includes("overflow-hidden") ||
          !frame.cornerPath ||
          !frame.cornerFill ||
          frame.cornerFill === "none"
        ) {
          throw new Error(
            `${doc} route lost the curved content frame: class=${frame.planeClass} corner=${frame.cornerPath || "missing"} fill=${frame.cornerFill}`,
          );
        }
        if (frame.bootVisible)
          throw new Error(`${doc} route still shows boot screen after app readiness.`);
        if (doc === "image") {
          const findTriggers = await evaluateJson(
            cdp,
            `${doc} find trigger count`,
            `document.querySelectorAll('button[aria-label="Find"], button[aria-label="Replace"]').length`,
          );
          if (findTriggers !== 0)
            throw new Error(`Image toolbar exposed unsupported Find: ${findTriggers} triggers.`);
        } else {
          const closedTriggerCount = await evaluateJson(
            cdp,
            `${doc} closed search trigger count`,
            `document.querySelectorAll('button[aria-label="Find"], button[aria-label="Replace"]').length`,
          );
          if (closedTriggerCount !== 0) {
            throw new Error(
              `${doc} exposed persistent search chrome: ${closedTriggerCount} triggers.`,
            );
          }
          const findSelector =
            doc === "txt"
              ? '[data-vr-find-placement="floating"] input[aria-label="Find text"]'
              : '[data-vr-toolbar-find] [data-vr-find-placement="toolbar"] input[aria-label="Find text"]';
          await openAppFind(cdp, findSelector);
          const findLayout = await evaluateJson(
            cdp,
            `${doc} toolbar find layout`,
            `(() => {
            const row = document.querySelector('[data-vr-toolbar-find]');
            const owner = document.querySelector('[data-vr-doc-bar]');
            const plane = document.querySelector('[data-vr-content-plane]');
            const rowRect = row?.getBoundingClientRect();
            const ownerRect = owner?.getBoundingClientRect();
            const planeRect = plane?.getBoundingClientRect();
            return {
              owner: row?.parentElement === plane ? 'document-plane' : 'missing',
              placement: row?.querySelector('[data-vr-find-placement]')?.getAttribute('data-vr-find-placement'),
              insidePlane: !!rowRect && !!planeRect && rowRect.left >= planeRect.left && rowRect.right <= planeRect.right && rowRect.top >= planeRect.top,
              correctlyAnchored: !!rowRect && !!ownerRect &&
                rowRect.top >= ownerRect.bottom - 1,
              width: rowRect?.width ?? 0,
              height: rowRect?.height ?? 0,
            };
          })()`,
          );
          if (
            findLayout.owner !== "document-plane" ||
            findLayout.placement !== (doc === "txt" ? "floating" : "toolbar") ||
            !findLayout.insidePlane ||
            !findLayout.correctlyAnchored ||
            findLayout.width < 200 ||
            findLayout.width > 600 ||
            findLayout.height < 20
          ) {
            throw new Error(`${doc} toolbar Find layout invalid: ${JSON.stringify(findLayout)}`);
          }
          if (doc === "html") await waitForSafeHtmlPreviewContent(cdp);
          await screenshot(cdp, OUT_DIR, `viewright-functional-${doc}-find.png`);
          if (doc === "md") {
            await cdp.send("Emulation.setDeviceMetricsOverride", {
              width: 1500,
              height: HEIGHT,
              deviceScaleFactor: 1,
              mobile: false,
            });
            await waitForAnimationFrames(cdp, 2);
            const wideFindLayout = await evaluateJson(
              cdp,
              "Markdown wide anchored Find layout",
              `(() => {
              const row = document.querySelector('[data-vr-toolbar-find]');
              const owner = document.querySelector('[data-vr-doc-bar]');
              const plane = document.querySelector('[data-vr-content-plane]');
              const rowRect = row?.getBoundingClientRect();
              const ownerRect = owner?.getBoundingClientRect();
              const planeRect = plane?.getBoundingClientRect();
              const rowCenter = rowRect ? (rowRect.left + rowRect.right) / 2 : 0;
              const planeCenter = planeRect ? (planeRect.left + planeRect.right) / 2 : 0;
              return {
                anchoredUnderBar: !!rowRect && !!ownerRect && rowRect.top >= ownerRect.bottom - 1,
                insidePlane: !!rowRect && !!planeRect && rowRect.left >= planeRect.left - 1 && rowRect.right <= planeRect.right + 1,
                centered: Math.abs(rowCenter - planeCenter) <= 24,
              };
            })()`,
            );
            if (
              !wideFindLayout.anchoredUnderBar ||
              !wideFindLayout.insidePlane ||
              !wideFindLayout.centered
            ) {
              throw new Error(
                `Markdown wide Find lost anchored layout: ${JSON.stringify(wideFindLayout)}`,
              );
            }
            await screenshot(cdp, OUT_DIR, "viewright-functional-md-find-wide.png");
            await cdp.send("Emulation.setDeviceMetricsOverride", {
              width: WIDTH,
              height: HEIGHT,
              deviceScaleFactor: 1,
              mobile: false,
            });
            await waitForAnimationFrames(cdp, 2);
          }
          await evaluate(
            cdp,
            `${doc} close find`,
            `document.querySelector('button[title="Close find"]')?.click()`,
          );
          await waitFor(
            cdp,
            `${doc} find closed`,
            `!document.querySelector('[data-vr-find-placement]')`,
          );
          if (doc === "html") await waitForSafeHtmlPreviewContent(cdp);
        }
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
          if (
            mdVisual.text !== "Source editor QA" ||
            mdVisual.color === "rgba(0, 0, 0, 0)" ||
            mdVisual.display === "none"
          ) {
            throw new Error(
              `Markdown Hybrid prose is not visibly styled: ${JSON.stringify(mdVisual)}`,
            );
          }
          const headingTarget = await evaluateJson(
            cdp,
            "md heading transform target",
            `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const paragraph = [...(editor?.querySelectorAll('p') ?? [])].find((node) => node.textContent?.includes('This markdown file exists only in browser QA mode.'));
            const rect = paragraph?.getBoundingClientRect();
            const toolbar = document.querySelector('[role="toolbar"][aria-label="Markdown tools"]');
            const capsule = toolbar?.closest('.vr-capsule');
            const column = toolbar?.closest('[data-vr-floating-bar]');
            const owner = document.querySelector('#vr-main-content [data-document-scroll]');
            const capsuleRect = capsule?.getBoundingClientRect();
            const columnRect = column?.getBoundingClientRect();
            const firstBlockRect = editor?.firstElementChild?.getBoundingClientRect();
            const capsuleCenter = capsuleRect ? (capsuleRect.left + capsuleRect.right) / 2 : null;
            const columnCenter = columnRect ? (columnRect.left + columnRect.right) / 2 : null;
            return {
              x: rect ? rect.left + Math.min(40, rect.width / 2) : 0,
              y: rect ? rect.top + Math.max(1, rect.height / 2) : 0,
              toolbarCentered: capsuleCenter !== null && columnCenter !== null && Math.abs(capsuleCenter - columnCenter) <= 2,
              toolbarFitsColumn: !!columnRect && !!capsuleRect && capsuleRect.width <= columnRect.width + 1,
              toolbarGap: capsuleRect && firstBlockRect ? firstBlockRect.top - capsuleRect.bottom : null,
              columnPinsCapsule: !!capsuleRect && !!columnRect && columnRect.top <= capsuleRect.top + 1 && columnRect.bottom >= capsuleRect.bottom - 1,
              capsuleBackground: capsule ? getComputedStyle(capsule).backgroundColor : '',
              // Docked bar: the scroll box starts at or below the bar row's bottom hairline.
              barClearsScroll: !!columnRect && !!owner && columnRect.bottom <= owner.getBoundingClientRect().top + 0.5,
            };
          })()`,
          );
          if (
            !headingTarget.x ||
            !headingTarget.y ||
            !headingTarget.toolbarCentered ||
            !headingTarget.toolbarFitsColumn ||
            // First block sits below the docked capsule (gap >= -1). Its top includes the row's
            // padding/hairline plus the doc's own leading padding, so allow a generous upper bound;
            // the binding clearance is barClearsScroll (scroll box starts below the bar row).
            headingTarget.toolbarGap === null ||
            headingTarget.toolbarGap < -1 ||
            headingTarget.toolbarGap > 64 ||
            !headingTarget.columnPinsCapsule ||
            !headingTarget.capsuleBackground ||
            headingTarget.capsuleBackground === "rgba(0, 0, 0, 0)" ||
            !headingTarget.barClearsScroll
          ) {
            throw new Error(
              `Markdown toolbar/heading target invalid: ${JSON.stringify(headingTarget)}`,
            );
          }
          const toolbarScrollGuard = await evaluateJson(
            cdp,
            "md toolbar scroll guard",
            `(() => {
            const pane = document.querySelector('#vr-main-content');
            const toolbar = document.querySelector('[role="toolbar"][aria-label="Markdown tools"]');
            const capsule = toolbar?.closest('.vr-capsule');
            const owner = pane?.querySelector('[data-document-scroll]');
            if (!(pane instanceof HTMLElement) || !(capsule instanceof HTMLElement) || !(owner instanceof HTMLElement)) return { ok: false };
            owner.scrollTop = 120;
            owner.dispatchEvent(new Event('scroll'));
            const paneRect = document.querySelector('[data-vr-doc-bar]').getBoundingClientRect();
            const capsuleRect = capsule.getBoundingClientRect();
            const midY = capsuleRect.top + capsuleRect.height / 2;
            const hits = [
              capsuleRect.left + 3,
              capsuleRect.left + capsuleRect.width / 2,
              capsuleRect.right - 3,
            ].map((x) => document.elementFromPoint(x, midY));
            const result = {
              ok: true,
              scrollApplied: owner.scrollTop,
              anchorTopDelta: Math.abs(capsuleRect.top - paneRect.top),
              capsuleOwnsScrolledPixels: hits.every((hit) => !!hit && (hit === capsule || capsule.contains(hit))),
            };
            owner.scrollTop = 0;
            return result;
          })()`,
          );
          if (
            !toolbarScrollGuard.ok ||
            toolbarScrollGuard.scrollApplied <= 0 ||
            toolbarScrollGuard.anchorTopDelta > 16 ||
            !toolbarScrollGuard.capsuleOwnsScrolledPixels
          ) {
            throw new Error(
              `Markdown toolbar scroll guard failed: ${JSON.stringify(toolbarScrollGuard)}`,
            );
          }
          await mouseClick(cdp, headingTarget.x, headingTarget.y);
          await waitFor(
            cdp,
            "md paragraph selection",
            `(() => {
            const paragraph = [...document.querySelectorAll('[aria-label="Markdown Hybrid editor"] p')].find((node) => node.textContent?.includes('This markdown file exists only in browser QA mode.'));
            return !!paragraph && !!getSelection()?.anchorNode && paragraph.contains(getSelection().anchorNode);
          })()`,
          );
          await waitForAnimationFrames(cdp, "md selection scroll settled", 3);
          // The Markdown toolbar collapsed per-level heading buttons into one "Paragraph style"
          // dropdown; its "Title" item applies the H1 structural transaction the old button drove.
          await evaluate(
            cdp,
            "open md paragraph style menu",
            `document.querySelector('[data-vr-doc-bar] button[aria-label="Paragraph style"]')?.click()`,
          );
          await waitFor(
            cdp,
            "md Title style menu item",
            `[...document.querySelectorAll('[role="menuitem"]')].some((entry) => (entry.textContent ?? '').replace(/✓/g, '').trim() === 'Title')`,
          );
          await evaluate(
            cdp,
            "apply md Title (H1) style",
            `([...document.querySelectorAll('[role="menuitem"]')].find((entry) => (entry.textContent ?? '').replace(/✓/g, '').trim() === 'Title'))?.click()`,
          );
          await waitFor(
            cdp,
            "md H1 structural transaction",
            `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const heading = [...(editor?.querySelectorAll('h1') ?? [])].find((node) => node.textContent?.includes('This markdown file exists only in browser QA mode.'));
            return !!heading && !editor?.textContent.includes('# This markdown file exists only in browser QA mode.');
          })()`,
          );
          await waitForAnimationFrames(cdp, "md editor painted before selection");
          const backspaceBefore = await evaluateJson(
            cdp,
            "md backspace setup",
            `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const target = editor?.querySelector('li:last-of-type');
            const walker = target ? document.createTreeWalker(target, NodeFilter.SHOW_TEXT) : null;
            let text = walker?.nextNode() ?? null;
            for (let next = walker?.nextNode(); next; next = walker?.nextNode()) text = next;
            if (!(editor instanceof HTMLElement) || !(target instanceof HTMLElement) || !(text instanceof Text)) return { ok: false };
            target.scrollIntoView({ block: 'center' });
            const range = document.createRange();
            range.setStart(text, text.data.length);
            range.collapse(true);
            const rect = range.getBoundingClientRect();
            const targetRect = target.getBoundingClientRect();
            return {
              ok: true,
              text: target.textContent,
              x: Math.max(targetRect.left + 2, Math.min(window.innerWidth - 2, rect.right || rect.left)),
              y: Math.max(targetRect.top + 2, Math.min(window.innerHeight - 2, rect.top + Math.max(1, rect.height / 2))),
            };
          })()`,
          );
          if (!backspaceBefore.ok)
            throw new Error(`Markdown Backspace setup failed: ${JSON.stringify(backspaceBefore)}`);
          await mouseClick(cdp, backspaceBefore.x, backspaceBefore.y);
          await waitForAnimationFrames(cdp, "md ProseMirror selection synchronized");
          for (let count = 0; count < 8; count += 1) {
            // The virtual key code is 8 (Backspace); the loop sends eight explicit key pairs.
            await key(cdp, "Backspace", "Backspace", 8);
          }
          await waitFor(
            cdp,
            "md backspace applied",
            `document.querySelector('[aria-label="Markdown Hybrid editor"] li:last-of-type')?.textContent !== ${JSON.stringify(backspaceBefore.text)}`,
          );
          const backspaceAfter = await evaluateJson(
            cdp,
            "md backspace result",
            `(() => {
            const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]');
            const target = editor?.querySelector('li:last-of-type');
            const selection = getSelection();
            return {
              focused: document.activeElement === editor,
              sameBlock: !!target && !!selection?.anchorNode && target.contains(selection.anchorNode),
              text: target?.textContent,
              offset: selection?.anchorOffset ?? -1,
              mutated: target?.textContent !== ${JSON.stringify(backspaceBefore.text)},
            };
          })()`,
          );
          if (!backspaceAfter.focused || !backspaceAfter.sameBlock || !backspaceAfter.mutated) {
            throw new Error(
              `Markdown Backspace lost caret: ${JSON.stringify({ backspaceBefore, backspaceAfter })}`,
            );
          }
          const backspaceSourceNeedle = backspaceBefore.text;
          await waitFor(
            cdp,
            "md toolbar visible",
            `!!document.querySelector('[role="toolbar"][aria-label="Markdown tools"]')`,
          );
          const initialWorkspace = await evaluateJson(
            cdp,
            "md workspace initial state",
            `({ toolbar: !!document.querySelector('[role="toolbar"][aria-label="Markdown tools"]'), inspector: !!document.querySelector('[aria-label="Markdown inspector"]') })`,
          );
          if (!initialWorkspace.toolbar || initialWorkspace.inspector) {
            throw new Error(
              `Markdown workspace did not start docked and closed: ${JSON.stringify(initialWorkspace)}`,
            );
          }
          const planeWidthBefore = await evaluateJson(
            cdp,
            "md content plane width before floating panel",
            `(() => {
            const plane = document.querySelector('[data-vr-content-plane]');
            return {
              width: plane?.getBoundingClientRect().width ?? null,
              scrollX,
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth,
            };
          })()`,
          );
          await evaluate(
            cdp,
            "open markdown outline",
            `document.querySelector('button[aria-label="Outline"]')?.click()`,
          );
          await waitFor(
            cdp,
            "md outline inspector visible",
            `!!document.querySelector('[aria-label="Markdown inspector"] [aria-label="Document outline"]')`,
          );
          const inspectorLayout = await evaluateJson(
            cdp,
            "md inspector layout",
            `(() => {
            const plane = document.querySelector('[data-vr-content-plane]');
            const rail = document.querySelector('[role="toolbar"][aria-label="Markdown tools"]');
            const inspector = document.querySelector('[aria-label="Markdown inspector"]');
            return {
              innerWidth,
              scrollX,
              scrollWidth: document.documentElement.scrollWidth,
              planeWidth: plane?.getBoundingClientRect().width ?? null,
              rail: rail?.getBoundingClientRect().toJSON(),
              inspector: inspector?.getBoundingClientRect().toJSON(),
            };
          })()`,
          );
          console.log(
            JSON.stringify({
              markdownInspectorLayout: { before: planeWidthBefore, after: inspectorLayout },
            }),
          );
          if (
            inspectorLayout.scrollX !== 0 ||
            inspectorLayout.scrollWidth > inspectorLayout.innerWidth ||
            inspectorLayout.rail?.width <= inspectorLayout.rail?.height ||
            inspectorLayout.inspector?.height < 100 ||
            inspectorLayout.inspector?.top < inspectorLayout.rail?.bottom ||
            inspectorLayout.planeWidth !== planeWidthBefore.width
          ) {
            throw new Error(
              `Markdown floating inspector reflowed or scrolled the content plane: ${JSON.stringify({ before: planeWidthBefore, after: inspectorLayout })}`,
            );
          }
          await screenshot(cdp, OUT_DIR, "viewright-functional-md-outline.png");
          await evaluate(
            cdp,
            "close markdown inspector",
            `document.querySelector('button[aria-label="Close Markdown inspector"]')?.click()`,
          );
          await waitFor(
            cdp,
            "md inspector closed",
            `!document.querySelector('[aria-label="Markdown inspector"]')`,
          );
          // Markdown's floating format bar owns the raw-source toggle now (the title-bar ViewSwitch
          // hides for md preview). TBtn label "Source" / aria-label "Open raw Markdown source".
          await evaluate(
            cdp,
            "open markdown source",
            `document.querySelector('button[aria-label="Show raw Markdown source"]')?.click()`,
          );
          await waitFor(cdp, "md source editor visible", `!!document.querySelector('.cm-editor')`);
          const sourceLayout = await evaluateJson(
            cdp,
            "md source full-window layout",
            `(() => {
            const sourceEditor = document.querySelector('.cm-editor');
            const sourceSection = sourceEditor?.closest('section');
            const surface = sourceSection?.parentElement;
            const liveEditor = surface?.querySelector('[aria-label="Markdown Hybrid editor"]');
            const liveSection = liveEditor?.closest('section');
            const sourceRect = sourceSection?.getBoundingClientRect();
            const surfaceRect = surface?.getBoundingClientRect();
            return {
              sourceWidthDelta: sourceRect && surfaceRect ? Math.abs(sourceRect.width - surfaceRect.width) : null,
              sourceLeftDelta: sourceRect && surfaceRect ? Math.abs(sourceRect.left - surfaceRect.left) : null,
              liveHidden: !!liveSection?.classList.contains('hidden') && liveSection.getAttribute('aria-hidden') === 'true',
              hasResizeSeparator: !!surface?.querySelector('[role="separator"][aria-label="Resize markdown source drawer"]'),
              hasFullscreenToggle: !!surface?.querySelector('button[title="Expand markdown source"], button[title="Restore markdown split"]'),
            };
          })()`,
          );
          if (
            sourceLayout.sourceWidthDelta === null ||
            sourceLayout.sourceWidthDelta > 2 ||
            sourceLayout.sourceLeftDelta > 2 ||
            !sourceLayout.liveHidden ||
            sourceLayout.hasResizeSeparator ||
            sourceLayout.hasFullscreenToggle
          ) {
            throw new Error(
              `Markdown source did not replace full document surface: ${JSON.stringify(sourceLayout)}`,
            );
          }
          const sourceAfterBackspace = await evaluateJson(
            cdp,
            "md source after backspace",
            `document.querySelector('.cm-content')?.textContent ?? ''`,
          );
          if (sourceAfterBackspace.includes(backspaceSourceNeedle)) {
            throw new Error(
              `Markdown Backspace changed DOM but not source: ${JSON.stringify({ backspaceSourceNeedle, sourceAfterBackspace })}`,
            );
          }
          if (
            !sourceAfterBackspace.includes("# This markdown file exists only in browser QA mode.")
          ) {
            throw new Error(
              `Markdown H1 changed rendering but not source: ${sourceAfterBackspace}`,
            );
          }
          if (
            await evaluate(
              cdp,
              "md live toolbar hidden in source fallback",
              `!!document.querySelector('[role="toolbar"][aria-label="Markdown tools"]')`,
            )
          ) {
            throw new Error("Markdown live toolbar remained visible in raw Source fallback.");
          }
          await screenshot(cdp, OUT_DIR, "viewright-functional-md-source.png");
          await evaluate(
            cdp,
            "return to live markdown editor",
            `document.querySelector('button[aria-label="Show live editor"]')?.click()`,
          );
          await waitFor(
            cdp,
            "md toolbar restored",
            `!!document.querySelector('[role="toolbar"][aria-label="Markdown tools"]')`,
          );
        }
        routeResults.push({
          doc,
          expectedTitle,
          screenshot: await screenshot(cdp, OUT_DIR, shotName),
        });
      }

      // -----------------------------------------------------------------------------------------
      // PDF annotation editing + save (browserQaPdf.ts mocks prepare_pdf_save/commit_pdf_save/etc.
      // at the IPC boundary). Source-text editing is NOT exercised here — it stays native-only (no
      // Rust content-stream walker in browser QA). This section is the regression coverage for every
      // PDF save bug found by hand in the native app this week: annotations discarded on save
      // (Stamp/Ink invisible or missing after Save), the viewer crashing on save/tool-switch
      // (`slot.replaceChildren()` vs. React-owned children), and the second-save-after-reload
      // destroyed-worker bug. A renderer console error anywhere below (e.g. `pdf-editor:serialize`)
      // already fails the whole run via the generic `runtimeIssues` collection above — no separate
      // check needed here.
      // -----------------------------------------------------------------------------------------
      const pdfPath = "D:\\ViewRight QA\\linked.pdf";
      await navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&doc=pdf`);
      await waitFor(
        cdp,
        "PDF viewer canvas mounted before editing",
        `document.querySelectorAll('[data-page="1"] canvas').length >= 1`,
      );

      if (
        await evaluateJson(
          cdp,
          "no eager PDF editor layer",
          `!!document.querySelector('.annotationEditorLayer')`,
        )
      ) {
        throw new Error("PDF editor initialized before an explicit edit request.");
      }

      // --- Stamp: inject a PNG into the hidden file input (works headless; a real native file
      // dialog cannot be driven this way) ------------------------------------------------------
      await evaluate(
        cdp,
        "inject stamp PNG into hidden file input",
        `(async () => {
        const c=document.createElement('canvas');c.width=120;c.height=60;const g=c.getContext('2d');g.fillStyle='#c33';g.fillRect(0,0,120,60);
        const blob=await new Promise((r)=>c.toBlob(r,'image/png'));const file=new File([blob],'stamp.png',{type:'image/png'});
        const input=document.querySelector('input[type=file][accept^="image"]');const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
        return true;
      })()`,
      );
      await waitFor(
        cdp,
        "stamp editor placed and document dirtied",
        `document.querySelectorAll('.stampEditor').length === 1 && ${QA_ACTIVE_TAB_DIRTY}`,
      );

      await evaluate(
        cdp,
        "remember pre-save editor layer",
        `window.__qaPreSavePdfLayer = document.querySelector('[data-page="1"] .annotationEditorLayer'); true`,
      );

      // The old per-document footer save button is gone; Ctrl+S drives the same onSave →
      // pdfSaversRef path (the dirty PDF tab's File menu "Save" item is its other surface).
      await appShortcut(cdp, "s", "KeyS");
      // Requires the dirty-tab marker to actually clear, not just the toast text present — the
      // toast alone can spuriously match a still-fading toast from an earlier save (irrelevant
      // for this, the FIRST save, but kept consistent with the second save's wait below).
      await waitFor(
        cdp,
        "stamp save toast",
        `document.body.innerText.includes('Saved linked.pdf') && !(${QA_ACTIVE_TAB_DIRTY})`,
      );
      const stampCheck = await evaluate(
        cdp,
        "qa disk reflects an incremental stamp save",
        `(async () => {
        const original = (await window.__viewrightQa.originalPdfDiskLatin1(${JSON.stringify(pdfPath)})) ?? '';
        const current = window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '';
        return {
          hasStamp: current.includes('/Subtype /Stamp'),
          hasAnnots: current.includes('/Annots'),
          isIncrementalUpdate: current.length > original.length && current.startsWith(original),
          stillUnsaved: ${QA_ACTIVE_TAB_DIRTY},
          crashed: document.body.innerText.includes('viewer crashed'),
        };
      })()`,
      );
      if (!stampCheck.hasStamp || !stampCheck.hasAnnots || !stampCheck.isIncrementalUpdate) {
        throw new Error(
          `PDF stamp save did not produce a real incremental update with a Stamp annotation: ${JSON.stringify(stampCheck)}`,
        );
      }
      if (stampCheck.stillUnsaved)
        throw new Error("PDF still shows 'unsaved' after a successful stamp save.");
      if (stampCheck.crashed) throw new Error("PDF viewer crashed after the stamp save.");
      // The post-save reload (usePdfDocumentLoader.ts's `replaceDocument`) swaps in a fresh
      // pdf.js document; usePdfEditor.ts then tears down and rebuilds a NEW AnnotationEditorUIManager
      // for it (`ready` flips false → true) and PdfViewer.tsx re-renders the affected pages onto a
      // fresh `.annotationEditorLayer`. Waiting only for `.annotationEditorLayer` to exist is not
      // enough — a still-attached STALE layer from before the swap would also satisfy that count, so
      // wait for the editor toolbar to report ready (not `disabled`) before trusting the layer.
      await waitFor(
        cdp,
        "fresh editor layer ready after save without toggling a tool",
        `!!document.querySelector('[data-page="1"] .annotationEditorLayer') && document.querySelector('[data-page="1"] .annotationEditorLayer') !== window.__qaPreSavePdfLayer && !document.querySelector('[aria-label="Draw (ink)"]')?.disabled`,
      );
      await waitForAnimationFrames(cdp, "post-save reload paint settle", 4);
      await sleep(300);

      // --- Ink: drag across the page-1 editor layer with several intermediate mouse moves, then
      // exit the tool (same button, toggled off) so the stroke commits -------------------------
      await evaluate(
        cdp,
        "enter Draw (ink) mode",
        `document.querySelector('[aria-label="Draw (ink)"]')?.click()`,
      );
      await waitFor(
        cdp,
        "ink tool active",
        `document.querySelector('[aria-label="Draw (ink)"]')?.getAttribute('aria-pressed') === 'true'`,
      );
      // The layer's own rect can still be mid-layout right after the mode switch (or, on a
      // still-transitioning reload, briefly degenerate/zero-sized) — poll until it reports real size
      // rather than trusting the very first read.
      let inkLayerRect = null;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        inkLayerRect = await evaluateJson(
          cdp,
          "page 1 annotation editor layer rect",
          `(() => {
          const el = document.querySelector('[data-page="1"] .annotationEditorLayer');
          const r = el ? el.getBoundingClientRect() : null;
          return r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
        })()`,
        );
        if (inkLayerRect && inkLayerRect.width > 40 && inkLayerRect.height > 40) break;
        await sleep(150);
      }
      if (!inkLayerRect || inkLayerRect.width <= 40 || inkLayerRect.height <= 40) {
        await screenshot(cdp, OUT_DIR, "viewright-functional-pdf-ink-layer-not-ready.png");
        throw new Error(
          `page 1 annotation editor layer never reported a usable size: ${JSON.stringify(inkLayerRect)}`,
        );
      }
      const inkOrigin = { x: inkLayerRect.left + 30, y: inkLayerRect.top + 30 };
      await mouseDrag(cdp, [
        inkOrigin,
        { x: inkOrigin.x + 20, y: inkOrigin.y + 45 },
        { x: inkOrigin.x + 55, y: inkOrigin.y + 15 },
        { x: inkOrigin.x + 90, y: inkOrigin.y + 60 },
      ]);
      await sleep(150); // let the pointerup's editor-commit microtask/state update settle
      await evaluate(
        cdp,
        "exit Draw (ink) mode to commit the stroke",
        `document.querySelector('[aria-label="Draw (ink)"]')?.click()`,
      );
      try {
        await waitFor(
          cdp,
          "ink editor committed and document dirtied",
          `document.querySelectorAll('.inkEditor').length === 1 && ${QA_ACTIVE_TAB_DIRTY}`,
        );
      } catch (e) {
        await screenshot(cdp, OUT_DIR, "viewright-functional-pdf-ink-not-committed.png");
        throw e;
      }

      // --- Second save (the destroyed-worker/stale-pdf.js-document regression surface) --------
      await appShortcut(cdp, "s", "KeyS");
      // Requires the dirty-tab marker to actually clear (not just the toast text): the toast text
      // alone can spuriously match the FIRST save's toast still fading on screen, letting this check
      // run before the real second save has even started — which is exactly what happened
      // diagnosing this step.
      await waitFor(
        cdp,
        "second save toast",
        `document.body.innerText.includes('Saved linked.pdf') && !(${QA_ACTIVE_TAB_DIRTY})`,
      );
      const inkCheck = await evaluate(
        cdp,
        "qa disk reflects the second save (ink AND the earlier stamp both present)",
        `(async () => {
        const current = window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '';
        return {
          hasInk: current.includes('/Ink'),
          hasStamp: current.includes('/Subtype /Stamp'),
          stillUnsaved: ${QA_ACTIVE_TAB_DIRTY},
          crashed: document.body.innerText.includes('viewer crashed'),
        };
      })()`,
      );
      if (!inkCheck.hasInk) {
        throw new Error(
          `Second PDF save did not persist the Ink annotation: ${JSON.stringify(inkCheck)}`,
        );
      }
      if (!inkCheck.hasStamp) {
        throw new Error(
          `Second PDF save lost the earlier Stamp annotation (stale reload / destroyed-worker regression): ${JSON.stringify(inkCheck)}`,
        );
      }
      if (inkCheck.stillUnsaved)
        throw new Error("PDF still shows 'unsaved' after the second save.");
      if (inkCheck.crashed) throw new Error("PDF viewer crashed after the second save.");

      // FreeText placement must match the pointer at the current viewport scale.
      await evaluate(
        cdp,
        "activate Add text",
        `document.querySelector('[aria-label="Add text"]')?.click()`,
      );
      await waitFor(
        cdp,
        "FreeText layer ready",
        `document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width > 40`,
      );
      const textPoint = await evaluateJson(
        cdp,
        "choose FreeText position",
        `(() => {
      const r = document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect();
      return { x: r.left + 220, y: r.top + 320 };
    })()`,
      );
      await mouseClick(cdp, textPoint.x, textPoint.y);
      await waitFor(
        cdp,
        "FreeText editor created",
        `document.querySelector('.freeTextEditor [contenteditable="true"]') !== null`,
      );
      await cdp.send("Input.insertText", { text: "Placement regression" });
      const freeTextCheck = await evaluateJson(
        cdp,
        "FreeText matches pointer",
        `(() => {
      const r = document.querySelector('.freeTextEditor').getBoundingClientRect();
      return { left: r.left, top: r.top, expectedX: ${textPoint.x}, expectedY: ${textPoint.y} };
    })()`,
      );
      if (Math.abs(freeTextCheck.left - freeTextCheck.expectedX) > 12) {
        throw new Error(`FreeText misplaced at current zoom: ${JSON.stringify(freeTextCheck)}`);
      }
      const commitTextButton = await evaluateJson(
        cdp,
        "locate Add text commit button",
        `(() => {
      const button = document.querySelector('[aria-label="Add text"]');
      const rect = button?.getBoundingClientRect();
      const left = Math.max(0, rect?.left ?? 0);
      const right = Math.min(innerWidth, rect?.right ?? 0);
      return rect && rect.width > 0 && rect.height > 0 && right > left
        ? { x: left + (right - left) / 2, y: rect.top + rect.height / 2 }
        : null;
    })()`,
      );
      if (!commitTextButton) throw new Error("Add text commit button is not clickable.");
      // A DOM .click() skips the browser's pointer-down blur, leaving pdf.js FreeText in its
      // contenteditable phase while Save snapshots annotation state. Use the same CDP pointer path
      // as a user click so editor commit settles before the stale-plan guard is evaluated.
      await mouseClick(cdp, commitTextButton.x, commitTextButton.y);
      await waitFor(
        cdp,
        "FreeText editor commit settled",
        `document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed') === 'false' && document.querySelector('.freeTextEditor [contenteditable]')?.getAttribute('contenteditable') === 'false' && document.querySelector('[data-page="1"] .annotationEditorLayer')?.classList.contains('disabled')`,
      );
      await waitFor(cdp, "FreeText dirtied document", QA_ACTIVE_TAB_DIRTY);
      await appShortcut(cdp, "s", "KeyS");
      try {
        try {
          await waitFor(
            cdp,
            "FreeText saved",
            `!(${QA_ACTIVE_TAB_DIRTY}) && (window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '').includes('/FreeText')`,
            15_000,
          );
        } catch (error) {
          const stalePlan = await evaluateJson(
            cdp,
            "FreeText stale-plan guard",
            "document.body.innerText.includes('PDF edits changed while save was preparing; save again')",
          );
          if (!stalePlan) throw error;
          // A late pdf.js annotation-commit event can trip the stale-plan guard mid-save
          // ("edits changed while save was preparing; save again") — the app asks for one retry.
          // Dismiss observed error first: retry shortcuts can save behind its overlay,
          // leaving later pointer checks blocked even though disk bytes are correct.
          await key(cdp, "Escape", "Escape", 27);
          await waitFor(
            cdp,
            "stale-save error dismissed before retry",
            `!document.querySelector('button[aria-label="Close error"]')`,
          );
          await appShortcut(cdp, "s", "KeyS");
          await waitFor(
            cdp,
            "FreeText saved after retry",
            `!(${QA_ACTIVE_TAB_DIRTY}) && (window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '').includes('/FreeText')`,
          );
        }
      } catch (error) {
        const diagnostic = await evaluateJson(
          cdp,
          "FreeText failure diagnostic",
          `(() => {
          const editor = document.querySelector('.freeTextEditor');
          const content = editor?.querySelector('[contenteditable]');
          const bytes = window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '';
          const text = document.body.innerText;
          return {
            unsaved: ${QA_ACTIVE_TAB_DIRTY},
            savedToast: text.includes('Saved linked.pdf'),
            crashed: text.includes('viewer crashed'),
            hasFreeText: bytes.includes('/FreeText'),
            hasInk: bytes.includes('/Ink'),
            hasStamp: bytes.includes('/Subtype /Stamp'),
            diskLength: bytes.length,
            editorClass: editor?.className ?? null,
            editorContentEditable: content?.getAttribute('contenteditable') ?? null,
            editorText: content?.textContent ?? null,
            activeElement: document.activeElement?.outerHTML?.slice(0, 500) ?? null,
            addTextPressed: document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed'),
            annotationLayerChildren: [...document.querySelectorAll('[data-page="1"] .annotationEditorLayer > *')].map((node) => ({className: node.className, hidden: node.hidden})),
            diagnostics: window.vrDiagnostics?.() ?? [],
            bodyTail: text.slice(-1000),
          };
        })()`,
        );
        writeFileSync(
          join(LOG_DIR, "freetext-failure.json"),
          `${JSON.stringify({ diagnostic, runtimeIssues }, null, 2)}\n`,
        );
        await screenshot(cdp, OUT_DIR, "viewright-functional-pdf-freetext-failure.png");
        throw error;
      }

      const retainedAnnotations = await evaluateJson(
        cdp,
        "prior annotations survive FreeText save",
        `(() => {
      const bytes = window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(pdfPath)}) ?? '';
      return bytes.includes('/Ink') && bytes.includes('/Subtype /Stamp');
    })()`,
      );
      if (!retainedAnnotations) throw new Error("FreeText save lost an earlier annotation.");

      // --- Tool switch (the slot.replaceChildren() crash regression surface) -----------------
      await evaluate(
        cdp,
        "switch to Highlight tool",
        `document.querySelector('[aria-label="Highlight"]')?.click()`,
      );
      await waitFor(
        cdp,
        "highlight tool active",
        `document.querySelector('[aria-label="Highlight"]')?.getAttribute('aria-pressed') === 'true'`,
      );
      await sleep(300); // let any editor-layer catch-up re-render (the regression surface) settle
      if (
        await evaluateJson(
          cdp,
          "no crash after switching to Highlight",
          `document.body.innerText.includes('viewer crashed')`,
        )
      ) {
        throw new Error("PDF viewer crashed after switching to the Highlight tool.");
      }
      await evaluate(
        cdp,
        "switch back off Highlight tool",
        `document.querySelector('[aria-label="Highlight"]')?.click()`,
      );
      await waitFor(
        cdp,
        "highlight tool inactive",
        `document.querySelector('[aria-label="Highlight"]')?.getAttribute('aria-pressed') === 'false'`,
      );
      await sleep(300);
      if (
        await evaluateJson(
          cdp,
          "no crash after switching off Highlight",
          `document.body.innerText.includes('viewer crashed')`,
        )
      ) {
        throw new Error("PDF viewer crashed after switching off the Highlight tool.");
      }

      // --- Click-to-edit existing text (inline editor UX) ----------------------------------------
      // The QA inspect mock reports one editable island on page 1 (the title "Page 1: external link
      // below", Helvetica 24pt at PDF (72, 700) — the title, not the linked runs below it, so no
      // Link annotation intercepts the click); clicking inside it must open the inline editor
      // rendered at the page's zoom, in a matching face, over a background mask, with no false
      // overflow warning.
      await evaluate(
        cdp,
        "enter Edit PDF text mode",
        `document.querySelector('[aria-label="Edit PDF text"]')?.click()`,
      );
      await waitFor(
        cdp,
        "edit text mode active",
        `document.querySelector('[aria-label="Edit PDF text"]')?.getAttribute('aria-pressed') === 'true'`,
      );
      // The page slot briefly exists at a fallback size with no canvas (before the base page size
      // arrives, and again right after a post-save reload re-renders it); island coordinates derived
      // from that transient box miss the glyphs entirely.
      await waitFor(
        cdp,
        "page 1 slot laid out at full size with its canvas",
        `(() => {
        const slot = document.querySelector('[data-page="1"]');
        return !!slot && !!slot.querySelector('canvas') && slot.clientWidth > 400;
      })()`,
      );
      await evaluate(
        cdp,
        "reveal page 1 title for single-click edit",
        "document.querySelector('[data-page=\"1\"]').scrollIntoView({block:'start'})",
      );
      await waitForAnimationFrames(cdp, "page 1 title scroll settled", 6);
      const islandPoint = await evaluateJson(
        cdp,
        "locate the fixture island on screen",
        `(() => {
        const slot = document.querySelector('[data-page="1"]');
        const r = slot.getBoundingClientRect();
        const s = slot.clientWidth / 612;
        // Title baseline y=700 in PDF space (origin bottom-left) → (792 - 700) from the top, nudged
        // up ~8pt into the glyph body; x nudged 40pt in from the run's left edge at x=72.
        return { x: r.x + (72 + 40) * s, y: r.y + (792 - 700 - 8) * s, scale: s };
      })()`,
      );
      // A single click must open the editor: startSourceEditDraft reads the selection selectIsland
      // just set in the same synchronous handler, so a first click can no longer no-op.
      await evaluate(
        cdp,
        "observe source-edit click target",
        "window._pdfQaClick = null; window.addEventListener('click', e => {window._pdfQaClick = {target:e.target.outerHTML.slice(0,700),page:e.target.closest('[data-page]')?.dataset.page}}, {capture:true,once:true})",
      );
      await mouseClick(cdp, islandPoint.x, islandPoint.y);
      try {
        await waitFor(
          cdp,
          "inline source-text editor opened on the island in one click",
          `document.querySelector('[data-pdf-inline-text-editor][data-draft-kind="sourceEdit"]') !== null`,
        );
      } catch (error) {
        console.log(
          JSON.stringify({
            islandPoint,
            diagnostic: await evaluateJson(
              cdp,
              "PDF click diagnostic",
              `(() => {const slot=document.querySelector('[data-page="1"]');return {click:window._pdfQaClick,slot:slot?.getBoundingClientRect().toJSON(),canvas:slot?.querySelector('canvas')?.getBoundingClientRect().toJSON(),inline:document.querySelector('[data-pdf-inline-text-editor]')?.outerHTML,text:document.body.innerText.slice(-2500)}})()`,
            ),
          }),
        );
        await screenshot(cdp, OUT_DIR, "viewright-functional-pdf-edit-click-failure.png");
        throw error;
      }
      await sleep(200);
      const editCheck = await evaluateJson(
        cdp,
        "inline editor rendering",
        `(() => {
        const e = document.querySelector('[data-pdf-inline-text-editor]');
        const cs = getComputedStyle(e);
        const slot = document.querySelector('[data-page="1"]');
        return {
          text: e.textContent,
          fontSizePx: parseFloat(cs.fontSize),
          expectedFontSizePx: 24 * (slot.clientWidth / 612),
          fontFamily: cs.fontFamily,
          masked: cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent',
          overflowWarning: document.body.innerText.includes('Text exceeds available space'),
        };
      })()`,
      );
      if (editCheck.text !== "Page 1: external link below") {
        throw new Error(
          `Inline editor did not open on the clicked run: ${JSON.stringify(editCheck)}`,
        );
      }
      if (Math.abs(editCheck.fontSizePx - editCheck.expectedFontSizePx) > 0.5) {
        throw new Error(
          `Inline editor font size ignores the page zoom: ${JSON.stringify(editCheck)}`,
        );
      }
      if (!/Helvetica/.test(editCheck.fontFamily) || !/sans-serif/.test(editCheck.fontFamily)) {
        throw new Error(
          `Inline editor font face does not follow the PDF font: ${JSON.stringify(editCheck)}`,
        );
      }
      if (!editCheck.masked) {
        throw new Error(
          `Inline editor leaves the original glyphs visible underneath: ${JSON.stringify(editCheck)}`,
        );
      }
      if (editCheck.overflowWarning) {
        throw new Error(
          `Inline editor shows a false overflow warning on unchanged text: ${JSON.stringify(editCheck)}`,
        );
      }
      const editScreenshot = await screenshot(
        cdp,
        OUT_DIR,
        "viewright-functional-pdf-edit-text.png",
      );
      await evaluate(
        cdp,
        "cancel the inline edit with Escape",
        `document.querySelector('[data-pdf-inline-text-editor]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
      );
      await waitFor(
        cdp,
        "inline editor closed after Escape",
        `document.querySelector('[data-pdf-inline-text-editor]') === null`,
      );
      await evaluate(
        cdp,
        "leave Edit PDF text mode",
        `document.querySelector('[aria-label="Edit PDF text"]')?.click()`,
      );
      await waitFor(
        cdp,
        "edit text mode inactive",
        `document.querySelector('[aria-label="Edit PDF text"]')?.getAttribute('aria-pressed') === 'false'`,
      );

      const pdfScreenshot = await screenshot(
        cdp,
        OUT_DIR,
        "viewright-functional-pdf-annotations.png",
      );
      const pdfAnnotations = {
        stampCheck,
        inkCheck,
        freeTextCheck,
        editCheck,
        editScreenshot,
        screenshot: pdfScreenshot,
      };
      routeResults.push({ doc: "pdf", expectedTitle: "linked", screenshot: pdfScreenshot });

      await navigateQa(cdp, appUrl);
      await waitFor(
        cdp,
        "md app mounted for close-X",
        "document.querySelector('[data-vr-content-plane]') && document.querySelectorAll('button').length > 5",
      );
      const sourcePath = "D:\\ViewRight QA\\source-notes.md";
      const mermaidPath = "D:\\ViewRight QA\\wide-mermaid.md";
      await waitFor(
        cdp,
        "source fixture active",
        `document.querySelector('#vr-main-content')?.dataset.vrDocumentPath === ${JSON.stringify(sourcePath)}`,
      );
      await waitFor(
        cdp,
        "oversized markdown fixture rendered",
        `(() => {
        const editor = document.querySelector('#vr-main-content [aria-label="Markdown Hybrid editor"]');
        return !!editor?.querySelector('[data-vr-markdown-table="true"]') && editor.textContent.includes('oversizedCodeFixture');
      })()`,
      );
      await key(cdp, "o", "KeyO", 79, 2);
      await waitFor(
        cdp,
        "mermaid file-backed tab opened",
        `document.querySelectorAll('[data-vr-tab-path]').length >= 2 && document.body.innerText.includes('Media Console Mermaid QA')`,
      );
      await evaluate(
        cdp,
        "warm mermaid pane",
        "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
      );
      await sleep(500);
      await evaluate(
        cdp,
        "warm source tab",
        `([...document.querySelectorAll('[data-vr-tab-path]')].find((tab) => tab.dataset.vrTabPath === ${JSON.stringify(sourcePath)}))?.click()`,
      );
      await waitFor(
        cdp,
        "source tab active",
        `document.querySelector('#vr-main-content')?.dataset.vrDocumentPath === ${JSON.stringify(sourcePath)} && document.body.innerText.includes('Outer scroll fixture 72')`,
      );
      await waitFor(
        cdp,
        "structural markdown table rendered",
        `!!document.querySelector('#vr-main-content [data-vr-markdown-table="true"] table')`,
      );
      const tableGeometry = await evaluateJson(
        cdp,
        "structural markdown table geometry",
        `(() => {
        const editor = document.querySelector('#vr-main-content [aria-label="Markdown Hybrid editor"]');
        const frame = editor?.querySelector('[data-vr-markdown-table="true"]');
        const table = frame?.querySelector('table');
        const header = table?.querySelector('th');
        const cell = table?.querySelector('td');
        const editorRect = editor?.getBoundingClientRect();
        const frameRect = frame?.getBoundingClientRect();
        const headerStyle = header ? getComputedStyle(header) : null;
        const cellStyle = cell ? getComputedStyle(cell) : null;
        return {
          frameClientWidth: frame?.clientWidth ?? 0,
          frameScrollWidth: frame?.scrollWidth ?? 0,
          contained: !!editorRect && !!frameRect && frameRect.left >= editorRect.left - 1 && frameRect.right <= editorRect.right + 1,
          headerBackground: headerStyle?.backgroundColor ?? '',
          cellPaddingLeft: Number.parseFloat(cellStyle?.paddingLeft ?? '0'),
          cellBorderRight: cellStyle?.borderRightStyle ?? 'none',
          alignment: header?.getAttribute('data-vr-table-align') ?? '',
        };
      })()`,
      );
      if (
        !tableGeometry.contained ||
        tableGeometry.frameScrollWidth <= tableGeometry.frameClientWidth ||
        tableGeometry.headerBackground === "rgba(0, 0, 0, 0)" ||
        tableGeometry.cellPaddingLeft <= 0 ||
        tableGeometry.cellBorderRight === "none" ||
        tableGeometry.alignment !== "left"
      ) {
        throw new Error(
          `Markdown structural table styling failed: ${JSON.stringify(tableGeometry)}`,
        );
      }
      const tableFramePoint = await evaluateJson(
        cdp,
        "native table cell target",
        `(() => {
        const frame = document.querySelector('#vr-main-content [data-vr-markdown-table="true"]');
        const owner = frame?.closest('[data-document-scroll]');
        // The floating format bar overlays the scrollport top now, so a start-aligned frame leaves
        // its first-row cell under the capsule — center the frame in the scrollport instead.
        frame?.scrollIntoView({ block: 'center' });
        if (owner) owner.dispatchEvent(new Event('scroll'));
        const cell = frame?.querySelector('tbody td, thead th');
        const rect = cell?.getBoundingClientRect();
        return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
      })()`,
      );
      if (!tableFramePoint) throw new Error("Markdown native table cell target missing");
      await mouseClick(cdp, tableFramePoint.x, tableFramePoint.y);
      await waitFor(
        cdp,
        "native table context toolbar",
        `!!document.querySelector('[data-vr-doc-bar] button[aria-label="Row"], [data-vr-doc-bar] button[title="Row"], #vr-main-content button[aria-label="Row"], #vr-main-content button[title="Row"]') ||
       [...document.querySelectorAll('[data-vr-doc-bar] button, #vr-main-content button')].some((b) => /^Table \\d+×\\d+$/.test(b.textContent?.trim() ?? ''))`,
      );
      const tableCellPoint = await evaluateJson(
        cdp,
        "native table cell double-click target",
        `(() => {
        const cell = document.querySelector('#vr-main-content [data-vr-markdown-table="true"] tbody tr:last-child td:first-child');
        const rect = cell?.getBoundingClientRect();
        return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
      })()`,
      );
      if (!tableCellPoint) throw new Error("Markdown table cell double-click target missing");
      await mouseDoubleClick(cdp, tableCellPoint.x, tableCellPoint.y);
      // Contract 14 continuity: double-click must NOT open a duplicate grid editor.
      // The rendered table stays visible, un-occluded, and remains the only surface.
      const continuity = await evaluateJson(
        cdp,
        "native-only table continuity",
        `(() => {
        const overlay = document.querySelector('[data-testid="markdown-table-block-editor"]');
        const frame = document.querySelector('#vr-main-content [data-vr-markdown-table="true"]');
        const pmRoot = document.querySelector('#vr-main-content .ProseMirror');
        return {
          noDuplicateEditor: !overlay,
          tableVisible: !!frame && frame.getAttribute('aria-hidden') !== 'true' && !frame.className.includes('vr-markdown-table-occluded'),
          pmRootClean: !!pmRoot && !pmRoot.className.includes('vr-markdown-table-edit-open'),
          frameRect: frame ? { width: frame.getBoundingClientRect().width, height: frame.getBoundingClientRect().height } : null,
        };
      })()`,
      );
      if (
        !continuity.noDuplicateEditor ||
        !continuity.tableVisible ||
        !continuity.pmRootClean ||
        !(continuity.frameRect?.width > 0)
      ) {
        throw new Error(`Markdown native table continuity failed: ${JSON.stringify(continuity)}`);
      }
      await screenshot(cdp, OUT_DIR, "viewright-functional-md-table-native.png");
      const runTableMenuAction = async (trigger, item, expectedLabel) => {
        await evaluate(
          cdp,
          `open Markdown ${trigger} menu`,
          `document.querySelector('[data-vr-doc-bar] button[aria-label=${JSON.stringify(trigger)}], #vr-main-content button[aria-label=${JSON.stringify(trigger)}]')?.click()`,
        );
        await waitFor(
          cdp,
          `Markdown ${item} action`,
          `[...document.querySelectorAll('[role="menuitem"]')].some((entry) => entry.textContent?.trim() === ${JSON.stringify(item)})`,
        );
        await evaluate(
          cdp,
          `run Markdown ${item}`,
          `([...document.querySelectorAll('[role="menuitem"]')].find((entry) => entry.textContent?.trim() === ${JSON.stringify(item)}))?.click()`,
        );
        if (expectedLabel) {
          const expectedShape = expectedLabel.match(/^Table (\d+)×(\d+)$/);
          await waitFor(
            cdp,
            `Markdown table reaches ${expectedLabel}`,
            expectedShape
              ? `(() => {
                const table = document.querySelector('#vr-main-content [data-vr-markdown-table="true"] table');
                const rows = [...(table?.querySelectorAll('tr') ?? [])];
                return rows.length === ${Number(expectedShape[1])} && rows.every((row) => row.querySelectorAll('th, td').length === ${Number(expectedShape[2])});
              })()`
              : `[...document.querySelectorAll('[data-vr-doc-bar] button, #vr-main-content button')].some((button) => button.textContent?.trim() === ${JSON.stringify(expectedLabel)})`,
          );
        }
      };
      await runTableMenuAction("Row", "Insert below", "Table 3×8");
      for (let columns = 9; columns <= 14; columns += 1) {
        await runTableMenuAction("Column", "Insert after", `Table 3×${columns}`);
      }
      await runTableMenuAction("Align", "Right");
      await waitFor(
        cdp,
        "Markdown table right alignment",
        `(() => {
        const table = document.querySelector('#vr-main-content [data-vr-markdown-table="true"] table');
        const cells = [...(table?.querySelectorAll('th, td') ?? [])];
        return cells.length === 42 && cells.some((cell) => cell.getAttribute('data-vr-table-align') === 'right');
      })()`,
      );
      await runTableMenuAction("Table", "Open exact table source");
      await waitFor(cdp, "Markdown exact table source", `!!document.querySelector('.cm-editor')`);
      const tableSourceRoundTrip = await evaluateJson(
        cdp,
        "Markdown exact table source shape",
        `(() => {
        const source = [...document.querySelectorAll('.cm-content .cm-line')]
          .map((line) => line.textContent ?? '')
          .join('\\n');
        const tableLines = source.split('\\n').filter((line) => line.startsWith('|'));
        const widths = tableLines.map((line) => line.split('|').length - 2);
        return {
          tableLines: tableLines.length,
          widths,
          rightDelimiterCells: tableLines[1]?.split('|').filter((cell) => /---:\\s*$/.test(cell)).length ?? 0,
          afterPreserved: source.includes('const oversizedCodeFixture'),
        };
      })()`,
      );
      if (
        tableSourceRoundTrip.tableLines !== 4 ||
        tableSourceRoundTrip.widths.some((width) => width !== 14) ||
        tableSourceRoundTrip.rightDelimiterCells !== 1 ||
        !tableSourceRoundTrip.afterPreserved
      ) {
        throw new Error(
          `Markdown repeated table edits corrupted exact source: ${JSON.stringify(tableSourceRoundTrip)}`,
        );
      }
      await evaluate(
        cdp,
        "return from exact Markdown table source",
        `document.querySelector('button[aria-label="Show live editor"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Markdown 3x14 table survives source return",
        `(() => {
        const tables = document.querySelectorAll('#vr-main-content [data-vr-markdown-table="true"] table');
        const rows = [...(tables[0]?.querySelectorAll('tr') ?? [])];
        return tables.length === 1 && rows.length === 3 && rows.every((row) => row.querySelectorAll('th, td').length === 14);
      })()`,
      );
      await evaluate(
        cdp,
        "undo Markdown table alignment after source return",
        `window.dispatchEvent(new Event('viewright:undo'))`,
      );
      await waitFor(
        cdp,
        "Markdown table remains valid after undo",
        `(() => {
        const tables = document.querySelectorAll('#vr-main-content [data-vr-markdown-table="true"] table');
        const rows = [...(tables[0]?.querySelectorAll('tr') ?? [])];
        const cells = [...(tables[0]?.querySelectorAll('th, td') ?? [])];
        return tables.length === 1 && rows.length === 3 && rows.every((row) => row.querySelectorAll('th, td').length === 14) && cells.every((cell) => cell.getAttribute('data-vr-table-align') === 'left');
      })()`,
      );
      await screenshot(cdp, OUT_DIR, "viewright-functional-md-table-roundtrip.png");
      const overflowOwner = await evaluateJson(
        cdp,
        "real markdown workspace overflow",
        `(() => {
      const owner = document.querySelector('[data-document-scroll]');
      const rail = document.querySelector('[role="toolbar"][aria-label="Markdown tools"]');
      owner.scrollTop = Math.min(500, owner.scrollHeight - owner.clientHeight);
      owner.dispatchEvent(new Event('scroll'));
      return { scrollTop: owner.scrollTop, scrollHeight: owner.scrollHeight, clientHeight: owner.clientHeight, railVisible: !!rail && getComputedStyle(rail).visibility === 'visible' };
    })()`,
      );
      if (
        overflowOwner.scrollHeight <= overflowOwner.clientHeight ||
        overflowOwner.scrollTop <= 0 ||
        !overflowOwner.railVisible
      )
        throw new Error(
          `Real Markdown outer-scroll proof failed: ${JSON.stringify(overflowOwner)}`,
        );
      await evaluate(
        cdp,
        "restore outer scroll position",
        "document.querySelector('[data-document-scroll]').scrollTop = 500",
      );
      await evaluate(
        cdp,
        "complete mermaid warm-up",
        `([...document.querySelectorAll('[data-vr-tab-path]')].find((tab) => tab.dataset.vrTabPath === ${JSON.stringify(mermaidPath)}))?.click()`,
      );
      await waitFor(
        cdp,
        "mermaid warm-up active",
        `document.querySelector('#vr-main-content')?.dataset.vrDocumentPath === ${JSON.stringify(mermaidPath)}`,
      );
      await waitFor(
        cdp,
        "mermaid protected preview rendered",
        `!!document.querySelector('#vr-main-content [data-vr-protected-preview="mermaid"] svg')`,
      );
      const mermaidGeometry = await evaluateJson(
        cdp,
        "mermaid protected preview geometry",
        `(() => {
        const editor = document.querySelector('#vr-main-content [aria-label="Markdown Hybrid editor"]');
        const frame = editor?.querySelector('[data-vr-protected-preview="mermaid"]');
        const actions = frame?.querySelector('[role="toolbar"][aria-label="mermaid block actions"]');
        const buttons = [...(actions?.querySelectorAll('button') ?? [])].map((button) => button.textContent?.trim());
        const editorRect = editor?.getBoundingClientRect();
        const frameRect = frame?.getBoundingClientRect();
        return {
          contained: !!editorRect && !!frameRect && frameRect.left >= editorRect.left - 1 && frameRect.right <= editorRect.right + 1,
          hasSvg: !!frame?.querySelector('svg'),
          buttons,
        };
      })()`,
      );
      if (
        !mermaidGeometry.contained ||
        !mermaidGeometry.hasSvg ||
        !mermaidGeometry.buttons.includes("Edit") ||
        !mermaidGeometry.buttons.includes("Source")
      ) {
        throw new Error(`Mermaid protected preview failed: ${JSON.stringify(mermaidGeometry)}`);
      }
      await evaluate(
        cdp,
        "open Mermaid protected editor",
        `document.querySelector('[data-vr-protected-preview="mermaid"] button[title^="Edit"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid protected editor visible",
        `!!document.querySelector('[data-testid="md-mermaid-content"]')`,
      );
      await evaluate(
        cdp,
        "change Mermaid protected draft",
        `(() => {
        const field = document.querySelector('[data-testid="md-mermaid-content"]');
        if (!(field instanceof HTMLTextAreaElement)) return false;
        const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        setValue?.call(field, field.value + '\\n  qaBrowserEdit["QA browser edit"]');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
      );
      await evaluate(
        cdp,
        "commit Mermaid protected draft",
        `document.querySelector('[data-testid="md-mermaid-done"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid protected preview restored after Done",
        `!document.querySelector('[data-testid="md-mermaid-content"]') && !!document.querySelector('[data-vr-protected-preview="mermaid"] svg')`,
      );
      await evaluate(
        cdp,
        "reopen Mermaid protected editor for Cancel",
        `document.querySelector('[data-vr-protected-preview="mermaid"] button[title^="Edit"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid editor reopened",
        `!!document.querySelector('[data-testid="md-mermaid-content"]')`,
      );
      const preservedMermaidDraft = await evaluateJson(
        cdp,
        "Mermaid Done draft persisted locally",
        `document.querySelector('[data-testid="md-mermaid-content"]')?.value ?? ''`,
      );
      if (!preservedMermaidDraft.includes("qaBrowserEdit")) {
        throw new Error("Mermaid Done did not preserve its edited draft.");
      }
      await evaluate(
        cdp,
        "change Mermaid draft before Cancel",
        `(() => {
        const field = document.querySelector('[data-testid="md-mermaid-content"]');
        if (!(field instanceof HTMLTextAreaElement)) return false;
        const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        setValue?.call(field, field.value + '\\n  qaBrowserCancel["discard me"]');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
      );
      await evaluate(
        cdp,
        "cancel Mermaid protected draft",
        `document.querySelector('[data-testid="md-mermaid-cancel"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid protected preview restored after Cancel",
        `!document.querySelector('[data-testid="md-mermaid-content"]') && !!document.querySelector('[data-vr-protected-preview="mermaid"] svg')`,
      );
      await evaluate(
        cdp,
        "open Mermaid exact Source fallback",
        `document.querySelector('[data-vr-protected-preview="mermaid"] button[title="Open exact block range in source"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid exact Source fallback",
        `(() => {
        const source = document.querySelector('.cm-content')?.textContent ?? '';
        return document.querySelector('button[aria-label="Show live editor"]')
          && source.includes('qaBrowserEdit');
      })()`,
      );
      await evaluate(
        cdp,
        "return from Mermaid Source fallback",
        `document.querySelector('button[aria-label="Show live editor"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid live editor restored",
        `!!document.querySelector('[data-vr-protected-preview="mermaid"] svg')`,
      );
      await screenshot(cdp, OUT_DIR, "viewright-functional-md-mermaid.png");
      await evaluate(
        cdp,
        "undo Mermaid protected edit through shared history",
        `window.dispatchEvent(new Event('viewright:undo'))`,
      );
      await waitFor(
        cdp,
        "Mermaid protected edit undone",
        `(() => {
        document.querySelector('[data-vr-protected-preview="mermaid"] button[title^="Edit"]')?.click();
        const field = document.querySelector('[data-testid="md-mermaid-content"]');
        return field instanceof HTMLTextAreaElement && !field.value.includes('qaBrowserEdit');
      })()`,
      );
      await evaluate(
        cdp,
        "close Mermaid editor after undo proof",
        `document.querySelector('[data-testid="md-mermaid-cancel"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Mermaid preview restored after undo proof",
        `!document.querySelector('[data-testid="md-mermaid-content"]') && !!document.querySelector('[data-vr-protected-preview="mermaid"] svg')`,
      );
      await sleep(500);
      await evaluate(
        cdp,
        "complete source warm-up",
        `([...document.querySelectorAll('[data-vr-tab-path]')].find((tab) => tab.dataset.vrTabPath === ${JSON.stringify(sourcePath)}))?.click()`,
      );
      await waitFor(
        cdp,
        "source warm-up active",
        `document.querySelector('#vr-main-content')?.dataset.vrDocumentPath === ${JSON.stringify(sourcePath)}`,
      );
      await sleep(500);
      const overflowGeometry = await evaluateJson(
        cdp,
        "markdown overflow rail geometry",
        `(() => {
      const workspace = document.querySelector('[data-vr-content-plane]');
      const owner = document.querySelector('[data-document-scroll]');
      const rail = document.querySelector('[role="toolbar"][aria-label="Markdown tools"]');
      const workspaceRect = workspace?.getBoundingClientRect();
      const ownerRect = owner?.getBoundingClientRect();
      const railRect = rail?.getBoundingClientRect();
      return { workspaceRight: workspaceRect?.right, ownerRight: ownerRect?.right, scrollbarLeft: owner && ownerRect ? ownerRect.left + owner.clientWidth : undefined, railRight: railRect?.right, scrollHeight: owner?.scrollHeight, clientHeight: owner?.clientHeight };
    })()`,
      );
      if (
        !overflowGeometry.workspaceRight ||
        !overflowGeometry.ownerRight ||
        !overflowGeometry.scrollbarLeft ||
        !overflowGeometry.railRight ||
        overflowGeometry.scrollHeight <= overflowGeometry.clientHeight ||
        Math.abs(overflowGeometry.ownerRight - overflowGeometry.workspaceRight) > 1 ||
        overflowGeometry.railRight >= overflowGeometry.scrollbarLeft
      ) {
        throw new Error(
          `Markdown overflow rail geometry failed: ${JSON.stringify(overflowGeometry)}`,
        );
      }
      const overflowScreenshot = await screenshot(
        cdp,
        OUT_DIR,
        "viewright-functional-md-overflow-rail.png",
      );
      const tabPerf = [];
      for (let i = 0; i < 5; i++) {
        const target = i % 2 === 0 ? mermaidPath : sourcePath;
        const text = i % 2 === 0 ? "Media Console Mermaid QA" : "Outer scroll fixture 72";
        const warm = await evaluate(
          cdp,
          `warm target ${i + 1}`,
          `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve([...document.querySelectorAll('[data-vr-document-path]')].some((pane) => pane.dataset.vrDocumentPath === ${JSON.stringify(target)} && pane.dataset.vrPaneState === 'warm')))))`,
        );
        if (!warm) throw new Error(`Warm target ${i + 1} was not prelayout-ready.`);
        const result = await evaluate(
          cdp,
          `warm tab switch ${i + 1}`,
          `new Promise((resolve, reject) => {
        const start = performance.now(); const tab = [...document.querySelectorAll('[data-vr-tab-path]')].find((node) => node.dataset.vrTabPath === ${JSON.stringify(target)});
        if (!(tab instanceof HTMLElement)) return reject(new Error('missing target tab'));
        tab.click();
        const ready = () => {
          const pane = document.querySelector('#vr-main-content');
          if (pane?.dataset.vrDocumentPath !== ${JSON.stringify(target)} || !document.body.innerText.includes(${JSON.stringify(text)})) return requestAnimationFrame(ready);
          const editor = document.querySelector('[aria-label="Markdown Hybrid editor"]'); const scrollOwner = pane.querySelector('[data-document-scroll]'); void pane.getBoundingClientRect(); void editor?.getBoundingClientRect();
          requestAnimationFrame(() => requestAnimationFrame(() => resolve({ elapsed: performance.now() - start, geometry: { path: pane.dataset.vrDocumentPath, pane: pane.getBoundingClientRect().toJSON(), editor: editor?.getBoundingClientRect().toJSON(), scrollTop: scrollOwner?.scrollTop } })));
        }; requestAnimationFrame(ready);
      })`,
        );
        const { elapsed, geometry } = result;
        if (elapsed > 250)
          throw new Error(`Warm tab switch ${i + 1} exceeded 250ms: ${elapsed.toFixed(1)}ms.`);
        if (!geometry.pane || geometry.path !== target)
          throw new Error(`Warm tab switch ${i + 1} geometry missing: ${JSON.stringify(geometry)}`);
        tabPerf.push({ target, elapsed, geometry });
      }
      const sourceSamples = tabPerf.filter((sample) => sample.target === sourcePath);
      const mermaidSamples = tabPerf.filter((sample) => sample.target === mermaidPath);
      if (sourceSamples.some((sample) => sample.geometry.scrollTop !== 500)) {
        throw new Error(
          `Warm source tab lost editor scroll position: ${JSON.stringify(sourceSamples)}`,
        );
      }
      if (mermaidSamples.some((sample) => sample.geometry.scrollTop !== 0)) {
        throw new Error(
          `Warm mermaid tab changed its independent scroll position: ${JSON.stringify(mermaidSamples)}`,
        );
      }
      const resizePerf = [];
      for (const width of [700, 1600, 700]) {
        await evaluate(
          cdp,
          `resize ${width} promise`,
          `(() => { window.__vrQaResize = new Promise((resolve) => {
        const start = performance.now(); const ready = () => { if (innerWidth !== ${width}) return; removeEventListener('resize', ready); visualViewport?.removeEventListener('resize', ready); const pane = document.querySelector('#vr-main-content'); const editor = pane?.querySelector('[aria-label="Markdown Hybrid editor"]'); void pane?.getBoundingClientRect(); void editor?.getBoundingClientRect(); requestAnimationFrame(() => requestAnimationFrame(() => resolve({ elapsed: performance.now() - start, pane: pane?.getBoundingClientRect().toJSON(), editor: editor?.getBoundingClientRect().toJSON() }))); }; addEventListener('resize', ready); visualViewport?.addEventListener('resize', ready);
      }); return true; })()`,
        );
        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width,
          height: HEIGHT,
          deviceScaleFactor: 1,
          mobile: false,
        });
        const resize = await evaluate(cdp, `resize ${width}`, "window.__vrQaResize");
        const { elapsed } = resize;
        const layout = await evaluateJson(
          cdp,
          `resize ${width} protected layout`,
          `(() => {
        const pane = document.querySelector('#vr-main-content');
        const editor = pane?.querySelector('[aria-label="Markdown Hybrid editor"]');
        const blocks = [...(pane?.querySelectorAll('.vr-pm-protected-block') ?? [])];
        const editorRect = editor?.getBoundingClientRect();
        return { editor: editorRect?.toJSON(), blocks: blocks.map((block) => ({ rect: block.getBoundingClientRect().toJSON(), overflowX: getComputedStyle(block).overflowX, scrollWidth: block.scrollWidth, clientWidth: block.clientWidth })) };
      })()`,
        );
        if (elapsed > 250)
          throw new Error(`Resize ${width} exceeded 250ms: ${elapsed.toFixed(1)}ms.`);
        if (
          !layout.editor ||
          layout.editor.width > 1536 ||
          layout.blocks.some(
            (block) =>
              block.rect.left < layout.editor.left ||
              block.rect.right > layout.editor.right ||
              block.overflowX !== "auto",
          )
        ) {
          throw new Error(
            `Resize ${width} lost protected-block rail bounds or local overflow: ${JSON.stringify(layout)}`,
          );
        }
        if (resizePerf.length && resizePerf.at(-1).layout.editor.width === layout.editor.width)
          throw new Error(`Resize ${width} did not change editor geometry.`);
        resizePerf.push({ width, elapsed, layout });
      }
      await appShortcut(cdp, "f", "KeyF");
      await waitFor(
        cdp,
        "Markdown Find focused",
        `document.activeElement?.getAttribute('aria-label') === 'Find text'`,
      );
      await evaluate(
        cdp,
        "enter Markdown Find query",
        `(() => { const input = document.querySelector('input[aria-label="Find text"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set; setter?.call(input, 'Media'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
      );
      await waitFor(
        cdp,
        "Markdown Find matched rendered text",
        `!document.querySelector('button[aria-label="Next match"]')?.disabled`,
      );
      await evaluate(
        cdp,
        "close Markdown Find",
        `document.querySelector('button[title="Close find"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Markdown Find closed",
        `!document.querySelector('input[aria-label="Find text"]')`,
      );
      await appShortcut(cdp, "h", "KeyH");
      await waitFor(
        cdp,
        "Markdown Replace focused",
        `document.activeElement?.getAttribute('aria-label') === 'Find text' && !!document.querySelector('input[aria-label="Replace with"]')`,
      );
      await evaluate(
        cdp,
        "enter Markdown Replace values",
        `(() => {
        const set = (label, value) => { const input = document.querySelector('input[aria-label="' + label + '"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set; setter?.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
        set('Find text', 'Media'); set('Replace with', 'Studio'); return true;
      })()`,
      );
      await waitFor(
        cdp,
        "Markdown Replace matched rendered text",
        `!document.querySelector('button[title="Replace current match"]')?.disabled`,
      );
      await evaluate(
        cdp,
        "replace rendered Markdown match",
        `document.querySelector('button[title="Replace current match"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Markdown rendered replacement applied",
        `document.querySelector('[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]')?.textContent?.includes('Studio Console Mermaid QA')`,
      );
      await evaluate(
        cdp,
        "close Markdown Replace",
        `document.querySelector('button[title="Close find"]')?.click()`,
      );
      await evaluate(
        cdp,
        "focus Markdown editor after Replace",
        `document.querySelector('[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]')?.focus()`,
      );
      await key(cdp, "z", "KeyZ", 90, 4);
      await waitFor(
        cdp,
        "Markdown replacement undo restored source",
        `document.querySelector('[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]')?.textContent?.includes('Media Console Mermaid QA')`,
      );
      for (let i = 0; i < 4; i++) {
        await key(cdp, "n", "KeyN", 78, 2);
        await sleep(350);
      }
      await waitFor(
        cdp,
        "five tabs created",
        "document.querySelectorAll('[data-vr-tab-path]').length >= 5",
      );
      const tabOverview = await checkTabOverview(cdp);
      await key(cdp, "e", "KeyE", 69, 2);
      await waitFor(
        cdp,
        "sidebar collapsed",
        "!!document.querySelector('button[aria-label^=\"Show sidebar\"]')",
      );
      await sleep(500);

      const beforeClose = await evaluateJson(
        cdp,
        "close-X before",
        `(() => ({ count: document.querySelectorAll('[data-vr-tab-path]').length, activePath: document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath || null }))()`,
      );
      const focusRoute = await evaluateJson(
        cdp,
        "close-X focus target",
        `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        if (!(el instanceof HTMLElement)) return { ok: false, reason: "missing tab" };
        el.focus();
        return { ok: true, label: el.getAttribute("aria-label") || el.getAttribute("title") || null };
      })()`,
      );
      if (!focusRoute.ok)
        throw new Error(`Strip close-X focus setup failed: ${JSON.stringify(focusRoute)}`);
      // In the strip the × is a normal button INSIDE the tab div — Tab moves from the focused
      // tab into its close control (which also reveals on :focus-within).
      await key(cdp, "Tab", "Tab", 9);
      const focusCloseState = await evaluateJson(
        cdp,
        "close-X focus state",
        `(() => {
        const tab = [...document.querySelectorAll('[data-vr-tab-path]')][1];
        const close = tab?.querySelector('.vr-tab-x');
        const active = document.activeElement;
        return {
          closeFocused: !!close && active === close,
          activeLabel: active?.getAttribute?.("aria-label") || active?.getAttribute?.("title") || active?.textContent || null,
          closeLabel: close?.getAttribute("aria-label") || null
        };
      })()`,
      );
      if (!focusCloseState.closeFocused) {
        throw new Error(
          `Strip close-X did not receive keyboard focus: ${JSON.stringify(focusCloseState)}`,
        );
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
        throw new Error(
          `Strip close-X Shift+Tab did not return focus to the tab: ${JSON.stringify(focusReturnState)}`,
        );
      }

      // Inactive close: hover reveals the tab's own × (display:none until :hover/:focus-within).
      const target = await evaluateJson(
        cdp,
        "close-X target",
        `(() => { const tabs = [...document.querySelectorAll('[data-vr-tab-path]')]; const el = tabs[1]; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
      );
      await mouseMove(cdp, target.x, target.y);
      await sleep(300);
      await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-before.png");
      const close1 = await tabCloseRect(cdp, "close-X first rect", 1);
      if (!close1.w) throw new Error("Strip close-X never revealed on hover");
      await mouseClick(cdp, close1.x, close1.y);
      await sleep(800);
      const afterFirst = await tabStripState(cdp, "close-X after first");
      if (
        afterFirst.count !== beforeClose.count - 1 ||
        afterFirst.activePath !== beforeClose.activePath
      ) {
        throw new Error(
          `Strip inactive close did not leave the active document alone: ${JSON.stringify({ beforeClose, afterFirst })}`,
        );
      }
      await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-after-first.png");
      const target2 = await evaluateJson(
        cdp,
        "close-X second target",
        `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const el = tabs[1];
        if (!(el instanceof HTMLElement)) return { ok: false, reason: "missing tab" };
        // The strip scrolls horizontally — after a removal the scrollport re-anchors to the
        // active tab, leaving a DOM-indexed sibling clipped out of view. Bring the target tab
        // into the scrollport before hovering or the × stays display:none.
        el.scrollIntoView({ block: 'nearest', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { ok: true, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`,
      );
      if (!target2.ok) throw new Error("Strip close-X second target missing");
      await mouseMove(cdp, target2.x, target2.y);
      await sleep(300);
      const close2 = await tabCloseRect(cdp, "close-X second rect", 1);
      if (!close2.w) throw new Error("Strip second close-X never revealed on hover");
      await mouseClick(cdp, close2.x, close2.y);
      await sleep(800);
      const afterSecond = await tabStripState(cdp, "close-X after second");
      if (afterSecond.count !== beforeClose.count - 2) {
        throw new Error(
          `Strip second fresh hover did not close the next inactive tab cleanly: ${JSON.stringify({ beforeClose, afterFirst, afterSecond })}`,
        );
      }
      await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-after-second.png");

      // Active tab close: the × is always visible on the selected tab; closing it activates the next.
      const activeTarget = await evaluateJson(
        cdp,
        "active close-X target",
        `(() => {
        const tabs = [...document.querySelectorAll('[data-vr-tab-path]')];
        const index = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
        const el = tabs[index] ?? tabs.at(-1);
        el?.scrollIntoView({ block: 'nearest', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, index };
      })()`,
      );
      await mouseMove(cdp, activeTarget.x, activeTarget.y);
      await sleep(300);
      await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-active-before.png");
      const activeClose = await tabCloseRect(cdp, "active close-X rect", activeTarget.index);
      if (!activeClose.w) throw new Error("Strip active close-X missing");
      await mouseClick(cdp, activeClose.x, activeClose.y);
      await sleep(800);
      const afterActive = await tabStripState(cdp, "close-X after active tab");
      if (
        afterActive.count !== afterSecond.count - 1 ||
        afterActive.activePath === afterSecond.activePath
      ) {
        throw new Error(
          `Strip close-X did not close the active tab: ${JSON.stringify({ afterSecond, activeTarget, afterActive })}`,
        );
      }
      await screenshot(cdp, OUT_DIR, "viewright-functional-close-x-active-after.png");

      // Cross-platform Settings QA: exercise both native branches in this hidden browser through
      // the production-disabled platform override.
      await navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaPlatform=mac&doc=txt`);
      await waitFor(
        cdp,
        "macOS association QA app mounted",
        "!!document.querySelector('[data-vr-content-plane]')",
      );
      // The collapsed-sidebar state persists across navigations (vr.sidebar.pinned): expand the
      // explorer again so the footer Settings control exists before clicking it.
      await evaluate(
        cdp,
        "expand sidebar for macOS association QA",
        `document.querySelector('button[aria-label^="Show sidebar"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Settings reachable for macOS association QA",
        `!!document.querySelector('button[aria-label="Settings"]')`,
      );
      await evaluate(
        cdp,
        "open Settings for macOS association QA",
        `document.querySelector('button[aria-label="Settings"]')?.click()`,
      );
      await waitFor(
        cdp,
        "File associations nav visible on macOS",
        `[...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'File associations')`,
      );
      await evaluate(
        cdp,
        "open macOS file associations section",
        `[...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'File associations')?.click()`,
      );
      const macAssociations = await evaluateJson(
        cdp,
        "macOS file association layout",
        `(() => ({
        groups: document.querySelector('[data-testid="file-association-formats"]')?.children.length ?? 0,
        hasMacCopy: document.body.innerText.includes('macOS may ask once'),
        hasApplyButton: !!document.querySelector('[data-testid="file-association-apply"]'),
        hasSelectAll: !!document.querySelector('[data-testid="file-association-select-all"]'),
        hasWindowsButton: !!document.querySelector('[data-testid="file-association-open-windows"]'),
        hasCount: document.body.innerText.includes('86 file types'),
        technicalDetailsOpen: document.querySelector('details')?.open ?? false,
      }))()`,
      );
      if (
        macAssociations.groups !== 7 ||
        !macAssociations.hasMacCopy ||
        !macAssociations.hasApplyButton ||
        !macAssociations.hasSelectAll ||
        macAssociations.hasWindowsButton ||
        !macAssociations.hasCount ||
        macAssociations.technicalDetailsOpen
      ) {
        throw new Error(
          `macOS file association layout invalid: ${JSON.stringify(macAssociations)}`,
        );
      }
      await evaluate(
        cdp,
        "apply macOS association selection",
        `document.querySelector('[data-testid="file-association-apply"]')?.click()`,
      );
      await waitFor(
        cdp,
        "macOS association verification",
        `document.body.innerText.includes('Selected formats verified')`,
      );
      await screenshot(cdp, OUT_DIR, "viewright-functional-settings-file-associations-mac.png");

      await navigateQa(cdp, `http://127.0.0.1:${appPort}/?qa=1&qaPlatform=windows&doc=txt`);
      await waitFor(
        cdp,
        "Windows association QA app mounted",
        "!!document.querySelector('[data-vr-content-plane]')",
      );
      await evaluate(
        cdp,
        "expand sidebar for Windows association QA",
        `document.querySelector('button[aria-label^="Show sidebar"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Settings reachable for Windows association QA",
        `!!document.querySelector('button[aria-label="Settings"]')`,
      );
      await evaluate(
        cdp,
        "open Settings for Windows association QA",
        `document.querySelector('button[aria-label="Settings"]')?.click()`,
      );
      await waitFor(
        cdp,
        "File associations nav visible on Windows",
        `[...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'File associations')`,
      );
      await evaluate(
        cdp,
        "open Windows file associations section",
        `[...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'File associations')?.click()`,
      );
      const windowsAssociations = await evaluateJson(
        cdp,
        "Windows file association layout",
        `(() => ({
        groups: document.querySelector('[data-testid="file-association-formats"]')?.children.length ?? 0,
        hasWindowsCopy: document.body.innerText.includes('Windows protects default-app choices'),
        hasOpenButton: !!document.querySelector('[data-testid="file-association-open-windows"]'),
        hasMacSelectAll: !!document.querySelector('[data-testid="file-association-select-all"]'),
        hasCount: document.body.innerText.includes('86 file types'),
        technicalDetailsOpen: document.querySelector('details')?.open ?? false,
      }))()`,
      );
      if (
        windowsAssociations.groups !== 7 ||
        !windowsAssociations.hasWindowsCopy ||
        !windowsAssociations.hasOpenButton ||
        windowsAssociations.hasMacSelectAll ||
        !windowsAssociations.hasCount ||
        windowsAssociations.technicalDetailsOpen
      ) {
        throw new Error(
          `Windows file association layout invalid: ${JSON.stringify(windowsAssociations)}`,
        );
      }
      await evaluate(
        cdp,
        "expand Windows association technical details",
        `document.querySelector('details > summary')?.click()`,
      );
      await waitFor(
        cdp,
        "Windows association extensions visible",
        `document.body.innerText.includes('.md, .markdown')`,
      );
      await evaluate(
        cdp,
        "activate Windows Default Apps handoff",
        `document.querySelector('[data-testid="file-association-open-windows"]')?.click()`,
      );
      await waitFor(
        cdp,
        "Windows handoff explanation",
        `document.body.innerText.includes('Windows Settings opened')`,
      );
      await screenshot(cdp, OUT_DIR, "viewright-functional-settings-file-associations-windows.png");

      writeFileSync(
        join(LOG_DIR, "runtime-issues.json"),
        `${JSON.stringify(runtimeIssues, null, 2)}\n`,
      );
      if (runtimeIssues.length > 0) {
        throw new Error(`Browser QA found runtime issues: ${JSON.stringify(runtimeIssues)}`);
      }
      console.log(
        JSON.stringify(
          {
            status: "ok",
            consolidation,
            routes: routeResults,
            pdfAnnotations,
            panePerformance: { tabPerf, resizePerf, overflowGeometry, overflowScreenshot },
            tabOverview,
            stripClose: {
              beforeClose,
              focusRoute,
              focusCloseState,
              focusReturnState,
              afterFirst,
              afterSecond,
              afterActive,
              firstLabel: close1.label,
              secondLabel: close2.label,
              activeLabel: activeClose.label,
            },
          },
          null,
          2,
        ),
      );
    } catch (error) {
      const diagnostic = await evaluateJson(
        cdp,
        "failed workflow state",
        `({ url: location.href, focus: document.activeElement?.outerHTML?.slice(0, 600), search: document.querySelector('[aria-label="Search open tabs"]')?.value, tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(el => ({ path: el.dataset.vrTabPath, label: el.getAttribute("aria-label"), selected: el.getAttribute("aria-selected") })), overview: document.querySelector('.vr-ov-pop')?.innerText })`,
      ).catch(() => null);
      writeFileSync(
        join(LOG_DIR, "failure.json"),
        JSON.stringify({ message: String(error), diagnostic, runtimeIssues }, null, 2),
      );
      await screenshot(cdp, OUT_DIR, "viewright-functional-failure.png").catch(() => {});
      throw error;
    } finally {
      cdp.close();
    }
  } finally {
    writeFileSync(join(LOG_DIR, `vite-${appPort}.out.log`), Buffer.concat(viteOut));
    writeFileSync(join(LOG_DIR, `vite-${appPort}.err.log`), Buffer.concat(viteErr));
    if (browser && !browser.killed) browser.kill("SIGKILL");
    if (!vite.killed) vite.kill("SIGKILL");
    stopProcessTreeByProfile(profileDir);
    process.removeListener("SIGINT", onInterrupt);
    process.removeListener("SIGTERM", onTerminate);
  }
}
await runBrowserQa();
