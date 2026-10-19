import { mkdirSync, writeFileSync } from "node:fs";
import { launchChromeForTesting } from "@rightkit/qa-chrome";
import { startDevServer } from "@rightkit/qa";
import { resolve } from "node:path";
import {
  connect,
  evaluate,
  evaluateJson,
  key,
  screenshot,
  waitFor,
  waitForAnimationFrames,
  waitForPage,
  qaArtifactDir,
} from "./qa-browser-functional-helpers.mjs";

// Use project's QA runtime & shared browser helpers; only disposable buffers are used.
let appPort;
const out = process.env.RIGHTKIT_RUN_ROOT
  ? qaArtifactDir("toolbars")
  : resolve(".gstack/qa-reports/toolbars");
mkdirSync(out, { recursive: true });
mkdirSync(".qa-corpus", { recursive: true });
writeFileSync(".qa-corpus/toolbar-check.mdx", "# Toolbar check\n\nFind this sentence.\n");
// Chrome for Testing with a harness-owned temp profile; closed gracefully in `finally`.
const browser = await launchChromeForTesting({
  args: [
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-extensions",
    "--disable-sync",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
  ],
  profilePrefix: "viewright-toolbar-",
});
const port = browser.port;
console.log(JSON.stringify({ event: "toolbar-qa-start", appPort, browserPort: port }));
const results = [];
const runtimeErrors = [];
const server = await startDevServer({
  command: "pnpm",
  args: ["exec", "vite", "--host", "127.0.0.1", "--port", "{port}", "--strictPort"],
  shell: process.platform === "win32",
  env: { VITE_VIEWRIGHT_BROWSER_QA: "1" },
  portFloor: 1422,
  readiness: {
    urls: (p) => [`http://127.0.0.1:${p}/?qa=1`],
    attemptTimeoutMs: 15_000,
    totalTimeoutMs: 120_000,
    intervalMs: 250,
  },
}).catch(async (error) => {
  await browser.close();
  throw error;
});
appPort = server.port;
const url = `${server.url}/?qa=1`;
let cdp;
try {
  const page = await waitForPage(port);
  cdp = await connect(page.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error")
      runtimeErrors.push(p.args.map((a) => a.description ?? a.value).join(" "));
  });
  await cdp.send("Runtime.enable");
  // Compact-shell guard: the empty state (start page, no document) at a 390px phone width must not
  // scroll horizontally, and every visible shell button must expose an accessible name.
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send("Page.navigate", { url });
  await waitFor(
    cdp,
    "compact empty state or QA first run",
    "document.body?.innerText.includes('Agree & continue') || document.body?.innerText.includes('New document')",
  );
  if (await evaluateJson(cdp, "compact QA first run", "document.body?.innerText.includes('Agree & continue')")) {
    await evaluate(
      cdp,
      "compact QA acceptance fixture",
      `(() => {
        document.querySelector('input[value="individual"]')?.click();
        document.querySelector('input[type="checkbox"]')?.click();
      })()`,
    );
    await waitFor(
      cdp,
      "compact QA acceptance enabled",
      "[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Agree & continue')&&!b.disabled)",
    );
    await evaluate(
      cdp,
      "compact QA accept",
      "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Agree & continue')&&!b.disabled).click()",
    );
    await waitFor(cdp, "compact empty state", "document.body?.innerText.includes('New document')");
  }
  await waitForAnimationFrames(cdp, "compact empty state paint", 6);
  const compactShell = await evaluateJson(
    cdp,
    "compact shell geometry and accessible names",
    `(() => {
      const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
      const nameOf = (b) => (b.getAttribute("aria-label") || "").trim()
        || (b.getAttribute("aria-labelledby") || "").split(/\\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ").trim()
        || (b.textContent || "").trim()
        || (b.getAttribute("title") || "").trim()
        || [...b.querySelectorAll("img[alt]")].map((i) => i.alt).join(" ").trim();
      const unnamed = [...document.querySelectorAll("button")]
        .filter((b) => visible(b) && !nameOf(b))
        .map((b) => b.outerHTML.slice(0, 160));
      return {
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        unnamed,
        buttons: [...document.querySelectorAll("button")].filter(visible).length,
      };
    })()`,
  );
  if (compactShell.scrollWidth > 390)
    throw new Error(`390px empty state scrolls horizontally: ${JSON.stringify(compactShell)}`);
  if (compactShell.unnamed.length)
    throw new Error(`Shell buttons without accessible names: ${JSON.stringify(compactShell.unnamed)}`);
  console.log(JSON.stringify({ event: "compact_shell_checked", ...compactShell }));
  for (const format of process.env.VR_QA_FORMATS?.split(",") ?? [
    "md",
    "txt",
    "html",
    "htmlSource",
    "htmlDrawer",
    "mdSource",
    "mdxSource",
    "mdx",
    "pdf",
    "image",
    "docx",
  ]) {
    const route = new URL(url);
    route.searchParams.set(
      "doc",
      format.startsWith("mdx")
        ? "corpus"
        : format === "docx"
          ? "txt"
          : format === "htmlDrawer"
            ? "html"
            : format === "mdSource"
              ? "md"
              : format,
    );
    if (format.startsWith("mdx")) route.searchParams.set("file", "toolbar-check.mdx");
    await cdp.send("Page.navigate", { url: route.href });
    await waitFor(
      cdp,
      `${format} shell or QA first run`,
      "!!document.querySelector('[data-vr-content-plane]') || document.body?.innerText.includes('Agree & continue')",
    );
    if (
      await evaluateJson(
        cdp,
        "QA first run",
        "document.body?.innerText.includes('Agree & continue')",
      )
    ) {
      await evaluate(
        cdp,
        "QA acceptance fixture",
        `(() => {
        document.querySelector('input[value="individual"]')?.click();
        document.querySelector('input[type="checkbox"]')?.click();
      })()`,
      );
      await waitFor(
        cdp,
        "QA acceptance enabled",
        "[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Agree & continue')&&!b.disabled)",
      );
      await evaluate(
        cdp,
        "QA acceptance fixture ready",
        "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Agree & continue')).click()",
      );
    }
    await waitFor(cdp, `${format} shell`, "!!document.querySelector('[data-vr-content-plane]')");
    const stem = {
      md: "source-notes",
      txt: "scratch",
      html: "local-preview",
      htmlSource: "vite-source-shell",
      htmlDrawer: "local-preview",
      mdSource: "source-notes",
      mdxSource: "toolbar-check",
      mdx: "toolbar-check",
      pdf: "linked",
      image: "sample",
      docx: "scratch",
    }[format];
    await waitFor(
      cdp,
      `${format} active tab`,
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.getAttribute('data-vr-tab-path')?.includes(${JSON.stringify(stem)})`,
    );
    await waitForAnimationFrames(cdp, "active pane settled", 6);
    if (format === "docx") {
      await evaluate(
        cdp,
        "new menu",
        'document.querySelector(\'button[aria-label="New document"],button[title="New document"]\')?.click()',
      );
      await waitFor(
        cdp,
        "new docx entry",
        "[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='New DOCX')",
      );
      await evaluate(
        cdp,
        "new DOCX",
        "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='New DOCX').click()",
      );
      await waitFor(
        cdp,
        "DOCX toolbar",
        "!!document.querySelector('[data-vr-doc-bar] button[aria-label=\"Font family\"]:not(:disabled)')",
      );
    }
    if (["mdSource", "mdxSource", "htmlDrawer"].includes(format)) {
      const label =
        format === "mdSource"
          ? "Show raw Markdown source"
          : format === "mdxSource"
            ? "Show MDX source"
            : "Toggle source";
      await waitFor(
        cdp,
        "source toggle ready",
        `!!document.querySelector('button[aria-label="${label}"]')`,
      );
      await evaluate(
        cdp,
        "open source",
        `document.querySelector('button[aria-label="${label}"]').click()`,
      );
      await waitFor(
        cdp,
        "source tools",
        "!!document.querySelector('button[aria-label=\"Go to line\"]')",
      );
    }
    for (const width of process.env.VR_QA_WIDTHS?.split(",").map(Number) ?? [640, 900, 1500]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: Number(process.env.VR_QA_HEIGHT ?? 750),
        deviceScaleFactor: 1,
        mobile: false,
      });
      await waitForAnimationFrames(cdp, `${format} resize`, 6);
      if (format === "md")
        await waitFor(
          cdp,
          "live Markdown editor ready",
          "!!document.querySelector('.vr-pm-markdown-doc[contenteditable]')",
        );
      const layout = await evaluateJson(
        cdp,
        "toolbar & status visibility",
        `(() => {
        const bar = document.querySelector('[data-vr-doc-bar]');
        const bounds = bar.getBoundingClientRect();
        const clipped = [...bar.querySelectorAll('button')].filter(e => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.left < bounds.left - 1 || r.right > bounds.right + 1 || r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1);
        }).map(e => e.getAttribute('aria-label') || e.title || e.textContent);
        const status = document.querySelector('[data-vr-doc-status]');
        const saved = [...status.querySelectorAll('span')].find(e => e.textContent.trim() === 'Saved');
        const savedVisible = !saved || saved.getBoundingClientRect().width > 0;
        const prose = document.querySelector('.vr-markdown-document-geometry');
        const geometry = prose ? {width: prose.clientWidth, padding: getComputedStyle(prose).paddingLeft, breakout: getComputedStyle(prose).getPropertyValue('--vr-breakout')} : null;
        return {clipped, savedVisible, geometry};
      })()`,
      );
      if (layout.clipped.length || !layout.savedVisible)
        throw new Error(`${format}/${width} toolbar/status clipped: ${JSON.stringify(layout)}`);
      if (format === "md" && layout.geometry) {
        // Mirrors index.css: full width by default, gutter clamp(24px, 4.8cqi, 64px); with no
        // reading column the document pad equals the edge pad, so tables get no breakout.
        const padding = Number.parseFloat(layout.geometry.padding);
        const expected = Math.min(64, Math.max(24, layout.geometry.width * 0.048));
        const breakout = 0;
        if (
          Math.abs(padding - expected) > 1 ||
          Math.abs(Number.parseFloat(layout.geometry.breakout) - breakout) > 1
        )
          throw new Error(`Markdown measure/breakout mismatch: ${JSON.stringify(layout.geometry)}`);
      }
      await screenshot(cdp, out, `${format}-${width}-layout.png`);
      console.log(JSON.stringify({ event: "layout", format, width, ...layout }));
      if (format !== "image" && format !== "htmlSource") {
        // Ctrl+F opens Find only once the document has registered its search provider, and a PDF
        // registers late under load. Press again until the bar is there, as a user would.
        await waitFor(
          cdp,
          "Find",
          `(() => {
            if (document.querySelector('input[aria-label="Find text"]')) return true;
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'f',code:'KeyF',ctrlKey:true,bubbles:true,cancelable:true}));
            return false;
          })()`,
        );
        const search = await evaluateJson(
          cdp,
          "Find bounds",
          `(() => {
          const plane=document.querySelector('[data-vr-content-plane]').getBoundingClientRect();
          const host=document.querySelector('[data-vr-toolbar-find]');
          const r=host.getBoundingClientRect();
          const controls=[...host.querySelectorAll('button,input')];
          return { plane:{left:plane.left,right:plane.right,top:plane.top}, host:{left:r.left,right:r.right,top:r.top}, inside:r.left>=plane.left-1 && r.right<=plane.right+1 && r.top>=plane.top-1,
            visible:controls.every(e=>{const b=e.getBoundingClientRect();return b.width>0 && b.left>=r.left-1 && b.right<=r.right+1 && b.top>=r.top-1 && b.bottom<=r.bottom+1;}) };
        })()`,
        );
        await screenshot(cdp, out, `${format}-${width}-find.png`);
        if (!search.inside || !search.visible)
          throw new Error(`${format}/${width} Find clipped: ${JSON.stringify(search)}`);
        const replace = await evaluateJson(
          cdp,
          "Replace offered",
          "[...document.querySelectorAll('[role=search] button')].some(b=>b.textContent.trim()==='Replace')",
        );
        if (replace) {
          await evaluate(
            cdp,
            "show Replace",
            "[...document.querySelectorAll('[role=search] button')].find(b=>b.textContent.trim()==='Replace').click()",
          );
          await waitFor(
            cdp,
            "Replace",
            "!!document.querySelector('input[aria-label=\"Replace with\"]')",
          );
          await screenshot(cdp, out, `${format}-${width}-replace.png`);
        }
        await key(cdp, "Escape");
        await waitFor(cdp, "Find dismissed", "!document.querySelector('[role=search]')");
      }
      const names = await evaluateJson(
        cdp,
        "toolbar popovers",
        "[...document.querySelectorAll('[data-vr-doc-bar] button[aria-haspopup]:not(:disabled)')].map(b=>b.getAttribute('aria-label'))",
      );
      const checked = [];
      for (const name of names) {
        await evaluate(
          cdp,
          `open ${name}`,
          `(() => { const b=[...document.querySelectorAll('[data-vr-doc-bar] button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(name)}); b.scrollIntoView({block:'nearest',inline:'nearest'}); })()`,
        );
        await waitForAnimationFrames(cdp, "trigger scroll settled", 3);
        await evaluate(
          cdp,
          `click ${name}`,
          `[...document.querySelectorAll('[data-vr-doc-bar] button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(name)}).click()`,
        );
        console.log(`check ${format}/${width}/${name}`);
        await waitFor(cdp, name, "!!document.querySelector('[role=menu],#vr-aa-popover')");
        await waitForAnimationFrames(cdp, "popover paint", 3);
        const bounds = await evaluateJson(
          cdp,
          "popover bounds",
          `(() => {
          const panel=document.querySelector('[role=menu],#vr-aa-popover');const r=panel.getBoundingClientRect();
          return { left:r.left,top:r.top,right:r.right,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1 };
        })()`,
        );
        if (!bounds.visible)
          throw new Error(`${format}/${width}/${name} offscreen: ${JSON.stringify(bounds)}`);
        await screenshot(cdp, out, `${format}-${width}-${name.replace(/[^a-z0-9]/gi, "-")}.png`);
        await key(cdp, "Escape");
        await waitFor(
          cdp,
          "popover dismissed",
          "!document.querySelector('[role=menu],#vr-aa-popover')",
        );
        checked.push(name);
      }
      const panels =
        format === "md"
          ? [
              ["Issues", '[aria-label="Markdown inspector"]', "Close Markdown inspector"],
              ["Outline", '[aria-label="Markdown inspector"]', "Close Markdown inspector"],
              ["Properties", '[aria-label="Markdown inspector"]', "Close Markdown inspector"],
              ["Links", '[aria-label="Markdown inspector"]', "Close Markdown inspector"],
            ]
          : format === "image"
            ? [
                ["Crop", 'button[title="Apply crop"]', "Crop"],
                ["Adjust", 'input[type="range"]', "Adjust"],
                ["Add text", 'input[placeholder="select text"]', "Add text"],
                ["Export size", 'select:has(option[value="original"])', "Export size"],
              ]
            : [];
      if (["mdSource", "mdxSource", "htmlDrawer"].includes(format))
        panels.push(["Go to line", "#vr-source-go-line", "close"]);
      if (format === "pdf")
        panels.push(["Page thumbnails", '[aria-label="PDF pages"]', "Page thumbnails"]);
      panels.push(["Show document info", "#vr-info-inspector", "Close document info"]);
      for (const [name, selector, close] of panels) {
        const present = await evaluateJson(
          cdp,
          "panel trigger",
          `[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')===${JSON.stringify(name)}||b.title===${JSON.stringify(name)})&&!b.disabled)`,
        );
        if (!present) continue;
        await evaluate(
          cdp,
          `reveal ${name}`,
          `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(name)}||b.title===${JSON.stringify(name)}).scrollIntoView({block:'nearest',inline:'nearest'})`,
        );
        await waitForAnimationFrames(cdp, "panel trigger settled", 3);
        await evaluate(
          cdp,
          `open ${name}`,
          `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(name)}||b.title===${JSON.stringify(name)}).click()`,
        );
        await waitFor(cdp, name, `!!document.querySelector(${JSON.stringify(selector)})`);
        await waitForAnimationFrames(cdp, "panel paint", 3);
        const panelBounds = await evaluateJson(
          cdp,
          "panel visible",
          `(() => {let el=document.querySelector(${JSON.stringify(selector)});if(${JSON.stringify(name)}==='Page thumbnails')el=el.parentElement.querySelector('aside');else if(!el.matches('aside'))el=el.parentElement;const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};})()`,
        );
        if (!panelBounds.visible)
          throw new Error(`${format}/${width}/${name} clipped: ${JSON.stringify(panelBounds)}`);
        await screenshot(cdp, out, `${format}-${width}-${name.replace(/[^a-z0-9]/gi, "-")}.png`);
        await evaluate(
          cdp,
          `close ${name}`,
          `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(close)}||b.title===${JSON.stringify(close)}||b.textContent.trim()===${JSON.stringify(close)}).click()`,
        );
        checked.push(name);
      }
      results.push({ format, width, popovers: checked });
      console.log(JSON.stringify(results.at(-1)));
    }
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 900,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitForAnimationFrames(cdp, "Settings launcher visible", 6);
  await evaluate(
    cdp,
    "open Settings",
    "document.querySelector('button[aria-label=\"Settings\"]').click()",
  );
  await waitFor(cdp, "Settings dialog", "!!document.querySelector('[data-settings-shell]')");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 640,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  for (const section of [
    "About",
    "Theme",
    "Typography",
    "Editor",
    "Privacy",
    "Diagnostics",
    "File associations",
  ]) {
    await evaluate(
      cdp,
      `Settings ${section}`,
      `[...document.querySelectorAll('[data-settings-shell] .rk-settings__nav button')].find(b=>b.textContent.trim()===${JSON.stringify(section)})?.click()`,
    );
    await waitFor(
      cdp,
      `${section} selected`,
      `[...document.querySelectorAll('[data-settings-shell] button[data-section-id][aria-current="page"]')].some(b=>b.textContent.trim()===${JSON.stringify(section)})`,
    );
    await waitForAnimationFrames(cdp, "Settings section paint", 3);
    await screenshot(cdp, out, `settings-${section.replaceAll(" ", "-")}.png`);
  }
  await evaluate(
    cdp,
    "theme section",
    "document.querySelector('[data-section-id=\"theme\"]')?.click()",
  );
  for (const theme of ["Paper", "Black & Grey"]) {
    await evaluate(
      cdp,
      `select ${theme}`,
      `document.querySelector('button[aria-label=${JSON.stringify(`Theme: ${theme}`)}]').click()`,
    );
    await waitFor(
      cdp,
      `${theme} selected`,
      `document.querySelector('button[aria-label=${JSON.stringify(`Theme: ${theme}`)}]').getAttribute('aria-pressed') === 'true'`,
    );
    const namesVisible = await evaluateJson(
      cdp,
      "full theme names visible",
      "[...document.querySelectorAll('button[aria-label^=\"Theme: \"]')].every(b=>[...b.querySelectorAll('span')].filter(s=>s.textContent.trim()).every(s=>s.scrollWidth<=s.clientWidth+1))",
    );
    if (!namesVisible) throw new Error("Theme names truncated");
    await screenshot(cdp, out, `settings-${theme.replaceAll(" ", "-")}.png`);
  }
  await evaluate(
    cdp,
    "close Settings",
    "document.querySelector('button[aria-label=\"Close settings\"]').click()",
  );
  if (runtimeErrors.length) throw new Error(`Runtime errors: ${runtimeErrors.join("; ")}`);
  writeFileSync(resolve(out, "results.json"), JSON.stringify(results, null, 2));
} finally {
  console.log(
    JSON.stringify({
      event: "toolbar-qa-stop",
      checks: results.length,
      runtimeErrors: runtimeErrors.length,
    }),
  );
  cdp?.close();
  await browser.close();
  const serverOutput = server.output();
  await server.stop();
  writeFileSync(resolve(out, "server.log"), serverOutput);
  writeFileSync(resolve(out, "runtime-errors.json"), JSON.stringify(runtimeErrors, null, 2));
}
