import JSZip from "jszip";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  evaluate,
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";
import { DOCX_CORPUS_MANIFEST, docxCorpusFileName } from "./lib/docx-corpus-qa-fixtures.mjs";

const CORPUS_KEY = "docx-corpus";
const ACTIVE_TAB = '[data-vr-tab-path][aria-selected="true"]';
const PAGES = '[data-vr-pane-state="active"] .paged-editor__pages';
const EDITABLE_PARAGRAPH = `${PAGES} .layout-paragraph`;

function fixtureSelection() {
  const flag = process.argv.indexOf("--case");
  if (flag < 0) return null;
  const value = process.argv[flag + 1];
  if (!value) throw new Error("--case requires a DOCX corpus fixture name");
  return value;
}

function assertIncludes(actual, expected, label) {
  const missing = expected.filter((text) => !actual.includes(text));
  if (missing.length) throw new Error(`${label} missing visible text: ${JSON.stringify(missing)}`);
}

function visibleTextSurvival(truth, candidate) {
  const expected = [...truth].filter((char) => !/\s/u.test(char));
  const actual = [...candidate].filter((char) => !/\s/u.test(char));
  let actualIndex = 0;
  let survived = 0;
  for (const expectedChar of expected) {
    while (actualIndex < actual.length && actual[actualIndex] !== expectedChar) actualIndex += 1;
    if (actualIndex >= actual.length) break;
    survived += 1;
    actualIndex += 1;
  }
  return expected.length === 0 ? 1 : survived / expected.length;
}

async function renderedSnapshot(cdp, structureSelectors) {
  const serialized = await evaluate(
    cdp,
    "DOCX rendered corpus snapshot",
    `(async () => JSON.stringify(await (async () => {
      const root = document.querySelector(${JSON.stringify(PAGES)});
      if (!root) return { ready: false, text: "", counts: {}, rect: null };
      const selectors = ${JSON.stringify(structureSelectors)};
      const counts = Object.fromEntries(selectors.map((selector) => [selector, 0]));
      const pages = [...root.querySelectorAll('.layout-page')];
      const waitForPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      let text = "";
      let paintedRect = null;
      let inkNodes = 0;
      const inkless = (v) => { const c = v.replace(/[^0-9.,]/g, "").split(",").map(Number); return c.length < 3 || c[3] === 0 || (c[0] >= 245 && c[1] >= 245 && c[2] >= 245); };
      for (const page of pages) {
        page.scrollIntoView({ block: 'center', behavior: 'instant' });
        await waitForPaint();
        text += "\\n" + (page.textContent || "");
        // Pixel evidence (#265): a text node only counts when it has a box and ink that is neither
        // transparent nor page white; textContent alone passes text that paints nothing.
        const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!(n.textContent || "").trim() || !n.parentElement) continue;
          const r = n.parentElement.getBoundingClientRect();
          const st = getComputedStyle(n.parentElement);
          if (r.width > 0 && r.height > 0 && st.visibility !== "hidden" && Number(st.opacity) > 0 && !inkless(st.color)) inkNodes += 1;
        }
        const pageRect = page.getBoundingClientRect();
        if (!paintedRect && pageRect.width > 0 && pageRect.height > 0)
          paintedRect = { width: pageRect.width, height: pageRect.height };
        for (const selector of selectors) {
          counts[selector] += selector === '.layout-page' ? 1 : page.querySelectorAll(selector).length;
        }
      }
      pages[0]?.scrollIntoView({ block: 'start', behavior: 'instant' });
      const rect = paintedRect ?? { width: 0, height: 0 };
      return { ready: true, text, inkNodes, counts, rect: { width: rect.width, height: rect.height }, pageCount: pages.length };
    })()))()`,
  );
  return JSON.parse(serialized);
}

async function assertRenderedFixture(cdp, fixture) {
  await waitFor(
    cdp,
    `${fixture.name} rendered pages`,
    `document.querySelector(${JSON.stringify(PAGES)})?.querySelector('.layout-page')`,
  );
  await waitForAnimationFrames(cdp, `${fixture.name} page paint settles`, 3);
  if (fixture.loadedImages) {
    const { selector, min } = fixture.loadedImages;
    await waitFor(
      cdp,
      `${fixture.name} decoded image paint`,
      `(() => {
        const root = document.querySelector(${JSON.stringify(PAGES)});
        return !!root && [...root.querySelectorAll(${JSON.stringify(selector)})]
          .filter((image) => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0).length >= ${Number(min)};
      })()`,
    );
  }
  const structureSelectors = (fixture.structures ?? []).map((structure) => structure.selector);
  // The page element can exist a frame or two before layout paints it; poll for painted bounds.
  let snapshot = await renderedSnapshot(cdp, structureSelectors);
  for (
    let attempt = 0;
    attempt < 40 && (!snapshot.ready || snapshot.rect.width <= 0 || snapshot.rect.height <= 0);
    attempt += 1
  ) {
    await sleep(250);
    snapshot = await renderedSnapshot(cdp, structureSelectors);
  }
  if (!snapshot.ready || snapshot.rect.width <= 0 || snapshot.rect.height <= 0)
    throw new Error(`${fixture.name} rendered page has no visible bounds`);
  if (snapshot.text.trim() && !snapshot.inkNodes)
    throw new Error(`${fixture.name} has rendered text but no visible ink in the painted pages`);
  if (fixture.minimumTextLength && snapshot.text.trim().length < fixture.minimumTextLength)
    throw new Error(`${fixture.name} rendered text is blank`);
  const sourceScore = fixture.sourceText
    ? visibleTextSurvival(fixture.sourceText, snapshot.text)
    : 1;
  if (sourceScore < 1)
    throw new Error(
      `${fixture.name} rendered text lost source characters (score ${sourceScore.toFixed(3)})`,
    );
  assertIncludes(snapshot.text, fixture.expectedText, fixture.name);
  const absent = (fixture.absentText ?? []).filter((text) => snapshot.text.includes(text));
  if (absent.length)
    throw new Error(
      `${fixture.name} rendered text contains hidden content: ${JSON.stringify(absent)}`,
    );

  for (const structure of fixture.globalStructures ?? []) {
    const observed = await evaluateJson(
      cdp,
      `${fixture.name} global rendered structure ${structure.selector}`,
      `(() => {
        const nodes = [...document.querySelectorAll(${JSON.stringify(structure.selector)})];
        return { count: nodes.length, text: nodes.map((node) => node.textContent ?? '').join('\\n') };
      })()`,
    );
    if (
      observed.count >= structure.min &&
      (!structure.expectedText || observed.text.includes(structure.expectedText))
    )
      continue;
    throw new Error(
      `${fixture.name} global structure ${structure.selector}: expected >=${structure.min}` +
        `${structure.expectedText ? ` containing ${JSON.stringify(structure.expectedText)}` : ""},` +
        ` got ${observed.count}`,
    );
  }

  for (const structure of fixture.structures ?? []) {
    const count = snapshot.counts[structure.selector] ?? 0;
    if (count >= structure.min) continue;
    const outcome = fixture.featureExpectation
      ? ` Expected visible outcome: ${fixture.featureExpectation.expectedVisibleOutcome}.`
      : "";
    console.log(
      JSON.stringify({
        event: "docx_corpus_feature_gap",
        fixture: fixture.name,
        feature: fixture.featureExpectation?.feature ?? "rendered-structure",
        expectedVisibleOutcome:
          fixture.featureExpectation?.expectedVisibleOutcome ??
          `selector ${structure.selector} count >= ${structure.min}`,
        observedCount: count,
      }),
    );
    throw new Error(
      `${fixture.name} rendered structure ${structure.selector}: expected >=${structure.min}, got ${count}.${outcome}`,
    );
  }
  return { snapshot, sourceScore };
}

async function saveReadback(cdp, path, fixture, editToken) {
  await waitFor(
    cdp,
    `${fixture.name} saved DOCX clean`,
    `!!window.__viewrightQaDocx?.read(${JSON.stringify(path)}) && !document.querySelector(${JSON.stringify(`${ACTIVE_TAB} [data-vr-tab-dirty-indicator]`)})`,
  );
  const saved = await evaluateJson(
    cdp,
    `${fixture.name} saved DOCX bytes`,
    `window.__viewrightQaDocx.read(${JSON.stringify(path)})`,
  );
  if (!saved || !/^[0-9a-f]{64}$/.test(saved.sourceSha256) || saved.byteLength <= 0)
    throw new Error(`${fixture.name} save did not expose valid source SHA/byte length`);
  const bytes = Buffer.from(saved.contentBase64, "base64");
  if (
    saved.sourceSha256 !== createHash("sha256").update(bytes).digest("hex") ||
    saved.byteLength !== bytes.byteLength
  )
    throw new Error(`${fixture.name} save receipt differs from saved ZIP bytes`);
  const zip = await JSZip.loadAsync(bytes);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml || !zip.file("[Content_Types].xml") || !zip.file("_rels/.rels"))
    throw new Error(`${fixture.name} save is missing required DOCX ZIP parts`);
  // OOXML validity: the three required parts must be well-formed XML (parsed by the page's DOMParser).
  const wellFormed = await evaluateJson(
    cdp,
    `${fixture.name} saved package XML well-formed`,
    `(${JSON.stringify([
      await zip.file("[Content_Types].xml").async("string"),
      await zip.file("_rels/.rels").async("string"),
      documentXml,
    ])}).every((x) => !new DOMParser().parseFromString(x, "application/xml").querySelector("parsererror"))`,
  );
  if (wellFormed !== true)
    throw new Error(`${fixture.name} saved package has a part that is not well-formed XML`);
  if (fixture.saveDiagnostics?.commentIds?.length) {
    const commentsXml = (await zip.file("word/comments.xml")?.async("string")) ?? "";
    const tagCount = (xml, tag, id) =>
      [...xml.matchAll(new RegExp(`<w:${tag}\\b[^>]*w:id=["']${id}["'][^>]*\\/?>(?:[^<]*)?`, "g"))]
        .length;
    const commentBodies = (id) =>
      [
        ...commentsXml.matchAll(
          new RegExp(`<w:comment\\b[^>]*w:id=["']${id}["'][^>]*>([\\s\\S]*?)</w:comment>`, "g"),
        ),
      ].map((match) =>
        match[1]
          .replace(/<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 240),
      );
    const commentIds = fixture.saveDiagnostics.commentIds;
    const ids = Object.fromEntries(
      commentIds.map((id) => {
        const rangeStart = tagCount(documentXml, "commentRangeStart", id);
        const rangeEnd = tagCount(documentXml, "commentRangeEnd", id);
        const reference = tagCount(documentXml, "commentReference", id);
        const commentBody = commentBodies(id);
        if (rangeStart !== 1 || rangeEnd !== 1 || reference !== 1)
          throw new Error(
            `${fixture.name} comment ${id} saved range mismatch: start=${rangeStart} end=${rangeEnd} reference=${reference}`,
          );
        if (
          fixture.saveDiagnostics.expectedBody &&
          !commentBody.includes(fixture.saveDiagnostics.expectedBody)
        )
          throw new Error(`${fixture.name} comment ${id} saved body mismatch`);
        return [id, { rangeStart, rangeEnd, reference, commentBody }];
      }),
    );
    console.log(
      JSON.stringify({ event: "docx_corpus_saved_comment_receipt", fixture: fixture.name, ids }),
    );
  }
  if (editToken && !documentXml.includes(editToken))
    throw new Error(`${fixture.name} saved ZIP omitted authored edit token ${editToken}`);
  return { saved, documentXml };
}

function readinessFailureKind(message) {
  return (
    message.match(
      /Timed out waiting for .+ (rendered pages|active DOCX tab|DOCX path|saved DOCX clean|DOCX closed|DOCX reopened|fresh reopen paints|fresh reopen keeps edit)$/,
    )?.[1] ?? null
  );
}

async function fixtureFailureDiagnostic(cdp) {
  return evaluateJson(
    cdp,
    "DOCX fixture failure diagnostic",
    `(() => {
      const root = document.querySelector(${JSON.stringify(PAGES)});
      const pages = [...(root?.querySelectorAll('.layout-page') ?? [])];
      return {
        activePath: document.querySelector(${JSON.stringify(ACTIVE_TAB)})?.dataset.vrTabPath ?? null,
        pageCount: pages.length,
        pageRects: pages.slice(0, 3).map((page) => {
          const rect = page.getBoundingClientRect();
          return { width: rect.width, height: rect.height, top: rect.top, left: rect.left };
        }),
        pageText: pages.slice(0, 3).map((page) => (page.textContent ?? '').trim().slice(0, 500)),
        pageCommentMarkers: pages.reduce(
          (count, page) => count + page.querySelectorAll("[data-comment-id]").length,
          0,
        ),
        sidebarCommentCards: document.querySelectorAll(".docx-comment-card[data-comment-id]").length,
        bodyText: (document.body?.innerText ?? '').slice(-2_000),
      };
    })()`,
  ).catch((diagnosticError) => ({ diagnosticError: String(diagnosticError) }));
}

async function editFixture(cdp, ui, fixture) {
  if (!fixture.edit) return null;
  const editToken = ` QA-edit-${fixture.name} `;
  await ui.click(EDITABLE_PARAGRAPH);
  await key(cdp, "End", "End", 35);
  await cdp.send("Input.insertText", { text: editToken });
  await waitFor(
    cdp,
    `${fixture.name} visible edit`,
    `document.querySelector(${JSON.stringify(PAGES)})?.textContent.includes(${JSON.stringify(editToken)})`,
  );
  if (fixture.saveDiagnostics?.commentIds?.length) {
    const pageMarkerCount = await evaluateJson(
      cdp,
      `${fixture.name} post-edit comment anchor`,
      `(() => {
        const pages = document.querySelector(${JSON.stringify(PAGES)});
        return pages?.querySelectorAll("[data-comment-id]").length ?? 0;
      })()`,
    );
    if (pageMarkerCount < 1)
      throw new Error(`${fixture.name} post-edit comment anchor missing before save`);
    console.log(
      JSON.stringify({
        event: "docx_corpus_post_edit_comment_receipt",
        fixture: fixture.name,
        pageCommentMarkers: pageMarkerCount,
      }),
    );
  }
  return editToken;
}

/**
 * Rendered-app DOCX corpus journey. Caller materializes files with
 * materializeDocxCorpus() and extends navigate(key, fileName) to the docx-corpus URL protocol.
 */
export async function runDocxCorpusConsolidation(cdp, navigate, options = {}) {
  const ui = workflowActions(cdp);
  const selected = fixtureSelection();
  const available = options.fixtures ?? DOCX_CORPUS_MANIFEST.filter((entry) => !entry.optional);
  const fixtures = available.filter((entry) => !selected || entry.name.includes(selected));
  if (!fixtures.length) throw new Error(`No DOCX corpus fixture matches ${selected ?? "all"}`);
  const keepGoing = options.keepGoing ?? process.argv.includes("--keep-going");
  const receipts = [];
  const failures = [];
  const sharedReadinessFailures = new Map();
  let stoppedEarly = null;

  console.log(
    JSON.stringify({
      event: "journey_started",
      journey: "docx-corpus-consolidation",
      fixtures: fixtures.length,
    }),
  );
  for (const fixture of fixtures) {
    try {
      const fileName = fixture.fileName ?? docxCorpusFileName(fixture.name);
      await navigate(CORPUS_KEY, fileName);
      await waitFor(
        cdp,
        `${fixture.name} active DOCX tab`,
        `document.querySelector(${JSON.stringify(ACTIVE_TAB)})?.dataset.vrTabPath?.endsWith(${JSON.stringify(fileName)})`,
      );
      const path = await evaluateJson(
        cdp,
        `${fixture.name} DOCX path`,
        `document.querySelector(${JSON.stringify(ACTIVE_TAB)}).dataset.vrTabPath`,
      );
      const { sourceScore } = await assertRenderedFixture(cdp, fixture);
      const editToken = await editFixture(cdp, ui, fixture);
      await ui.shortcut("s");
      const { saved } = await saveReadback(cdp, path, fixture, editToken);
      await ui.shortcut("w");
      await waitFor(
        cdp,
        `${fixture.name} DOCX closed`,
        `![...document.querySelectorAll('[data-vr-tab-path]')].some((tab) => tab.dataset.vrTabPath === ${JSON.stringify(path)})`,
      );
      await navigate(CORPUS_KEY, fileName);
      await waitFor(
        cdp,
        `${fixture.name} DOCX reopened`,
        `document.querySelector(${JSON.stringify(ACTIVE_TAB)})?.dataset.vrTabPath?.endsWith(${JSON.stringify(fileName)})`,
      );
      const reopenedRendered = await assertRenderedFixture(cdp, fixture);
      await waitFor(
        cdp,
        `${fixture.name} fresh reopen paints`,
        `document.querySelector(${JSON.stringify(PAGES)})?.querySelector('.layout-page')`,
      );
      if (editToken)
        await waitFor(
          cdp,
          `${fixture.name} fresh reopen keeps edit`,
          `document.querySelector(${JSON.stringify(PAGES)})?.textContent.includes(${JSON.stringify(editToken)})`,
        );
      const reopened = await evaluateJson(
        cdp,
        `${fixture.name} reopened SHA`,
        `window.__viewrightQaDocx.read(${JSON.stringify(path)})`,
      );
      if (!reopened || reopened.sourceSha256 !== saved.sourceSha256)
        throw new Error(`${fixture.name} reopen changed saved source SHA`);
      const receipt = {
        name: fixture.name,
        status: "pass",
        byteLength: saved.byteLength,
        sha256: saved.sourceSha256,
        inputSha256: fixture.inputSha256 ?? null,
        sourceFidelity: Math.min(sourceScore, reopenedRendered.sourceScore),
        edit: editToken ? "saved-and-reopened" : "not-supported-by-fixture",
        knownFeatureGaps: [],
        outcomes: [
          "rendered-visible-text",
          "rendered-structure",
          "save-zip",
          "source-sha",
          "close",
          "reopen",
        ],
      };
      receipts.push(receipt);
      console.log(JSON.stringify({ event: "docx_corpus_fixture_completed", ...receipt }));
    } catch (error) {
      if (!keepGoing) throw error;
      const message = error instanceof Error ? error.message : String(error);
      const diagnostic = await fixtureFailureDiagnostic(cdp);
      const failure = { name: fixture.name, status: "fail", message, diagnostic };
      failures.push(failure);
      receipts.push(failure);
      console.log(JSON.stringify({ event: "docx_corpus_fixture_failed", ...failure }));
      const kind = readinessFailureKind(message);
      if (kind) {
        const occurrences = (sharedReadinessFailures.get(kind) ?? 0) + 1;
        sharedReadinessFailures.set(kind, occurrences);
        if (occurrences >= 2) {
          stoppedEarly = `shared readiness failure repeated: ${kind}`;
          console.log(
            JSON.stringify({
              event: "docx_corpus_shared_readiness_stop",
              failure: kind,
              occurrences,
            }),
          );
          break;
        }
      }
    }
  }
  const result = {
    status: failures.length ? "fail" : "pass",
    journey: "docx-corpus-consolidation",
    fixtures: receipts,
    failures,
    stoppedEarly,
    knownFeatureGaps: [],
  };
  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: result.journey,
      fixtures: receipts.length,
      failures: failures.length,
      stoppedEarly,
      knownFeatureGaps: 0,
    }),
  );
  if (failures.length)
    throw new Error(
      `DOCX corpus consolidation failed for ${failures.length} fixture(s)${stoppedEarly ? `; ${stoppedEarly}` : ""}`,
    );
  return result;
}
