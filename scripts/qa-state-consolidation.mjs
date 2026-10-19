import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateJson,
  pageNavigate,
  pageReload,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SETTINGS = '[role="dialog"]';
const SETTINGS_KEY = "vr.settings.v1";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL_CONTRACT = JSON.parse(
  readFileSync(resolve(ROOT, "src/generated/legal-contract.json"), "utf8"),
);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Settings, diagnostic privacy, and legal acceptance are verified through running app surfaces.
// Normal browser QA bypasses gate; explicit qaLegal=1 runs shipped gate with seeded storage.
export async function runStateConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const original = await evaluateJson(
    cdp,
    "capture state settings",
    `localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`,
  );
  const receipts = {};
  async function openSettings(section) {
    if (
      !(await evaluateJson(cdp, "settings visibility", "!!document.querySelector('[role=dialog]')"))
    ) {
      if (
        await evaluateJson(
          cdp,
          "state sidebar visibility",
          "!!document.querySelector('button[aria-label^=\"Show sidebar\"]')",
        )
      )
        await ui.click('button[aria-label^="Show sidebar"]');
      await ui.click('button[aria-label="Settings"]');
      await waitFor(cdp, "state settings dialog", "!!document.querySelector('[role=dialog]')");
    }
    await ui.button(section, SETTINGS);
  }
  async function closeSettings() {
    await ui.click('button[aria-label="Close settings"]');
    await waitFor(cdp, "state settings closed", "!document.querySelector('[role=dialog]')");
  }

  try {
    await navigate("txt");
    await waitFor(cdp, "state active editor", `!!document.querySelector('${ACTIVE} .cm-editor')`);

    await openSettings("Privacy");
    const before = await evaluateJson(
      cdp,
      "diagnostic privacy before",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").diagnostics !== false`,
    );
    if (before) {
      await ui.click('button[title="Diagnostics off"]');
      await waitFor(
        cdp,
        "diagnostic privacy off persisted",
        `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").diagnostics === false`,
      );
    }
    await ui.button("Diagnostics", SETTINGS);
    await waitFor(
      cdp,
      "diagnostics disabled message",
      `document.body.innerText.includes("Diagnostics logging is currently off")`,
    );
    receipts.privacyOff = await evaluateJson(
      cdp,
      "diagnostics privacy off receipt",
      `({diagnostics:JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").diagnostics,message:document.querySelector(${JSON.stringify(SETTINGS)})?.innerText.includes("Diagnostics logging is currently off")})`,
    );
    assert(
      receipts.privacyOff.diagnostics === false && receipts.privacyOff.message,
      "diagnostic privacy off outcome",
    );

    await ui.button("Privacy", SETTINGS);
    await ui.click('button[title="Diagnostics on"]');
    await waitFor(
      cdp,
      "diagnostic privacy on persisted",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").diagnostics === true`,
    );
    await ui.button("Diagnostics", SETTINGS);
    await waitFor(
      cdp,
      "diagnostics enabled controls",
      `document.querySelector(${JSON.stringify(SETTINGS)})?.innerText.includes("Clear log")`,
    );
    await ui.button("Clear log", SETTINGS);
    await waitFor(
      cdp,
      "diagnostics clear receipt",
      `document.querySelector(${JSON.stringify(SETTINGS)})?.innerText.includes("No diagnostics recorded yet.")`,
    );
    receipts.privacyOnAndClear = { diagnostics: true, cleared: true };
    await closeSettings();

    await evaluateJson(
      cdp,
      "seed stale legal receipt",
      `(()=>{const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}");s.legalAcceptanceVersion=${JSON.stringify(`${LEGAL_CONTRACT.acceptanceVersion}-stale`)};s.legalAcceptedAt="2020-01-01";s.legalEligibilityBasis=null;s.legalMaterialSha256=${JSON.stringify("0".repeat(64))};localStorage.setItem(${JSON.stringify(SETTINGS_KEY)},JSON.stringify(s));return s;})()`,
    );
    const legalUrl = await evaluateJson(
      cdp,
      "legal QA URL",
      `(()=>{const u=new URL(location.href);u.searchParams.set("qa","1");u.searchParams.set("qaLegal","1");u.searchParams.set("doc","txt");return u.toString();})()`,
    );
    await pageNavigate(cdp, legalUrl);
    await waitFor(
      cdp,
      "stale legal receipt blocks workspace",
      `!!document.querySelector('.rk-legal-gate')`,
    );
    assert(
      !(await evaluateJson(
        cdp,
        "legal gate hides workspace",
        `!!document.querySelector('${ACTIVE} .cm-editor')`,
      )),
      "stale legal receipt mounted workspace",
    );
    await ui.click('.rk-legal-gate input[type="radio"][value="individual"]');
    await ui.click('.rk-legal-gate input[type="checkbox"]');
    await ui.button("Agree & continue", ".rk-legal-gate");
    await waitFor(
      cdp,
      "legal acceptance opens workspace",
      `!!document.querySelector('${ACTIVE} .cm-editor')`,
    );
    const legalReceipt = await evaluateJson(
      cdp,
      "legal receipt after acceptance",
      `(()=>{const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}));return {version:s.legalAcceptanceVersion,sha:s.legalMaterialSha256,acceptedAt:s.legalAcceptedAt,basis:s.legalEligibilityBasis};})()`,
    );
    assert(
      legalReceipt.version === LEGAL_CONTRACT.acceptanceVersion,
      "legal acceptance version persisted",
    );
    assert(
      legalReceipt.sha === LEGAL_CONTRACT.materialSha256,
      "baked legal material hash persisted",
    );
    assert(
      /T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(legalReceipt.acceptedAt),
      "legal acceptance timestamp canonical",
    );
    assert(legalReceipt.basis === "individual", "legal eligibility persisted");
    const validLegalUrl = await evaluateJson(
      cdp,
      "valid legal QA URL",
      `(()=>{const u=new URL(location.href);u.searchParams.delete("qaLegal");return u.toString();})()`,
    );
    await pageNavigate(cdp, validLegalUrl);
    await waitFor(
      cdp,
      "valid legal receipt reloads workspace",
      `!!document.querySelector('${ACTIVE} .cm-editor')`,
    );
    await openSettings("About");
    const legalLinks = await evaluateJson(
      cdp,
      "legal links after acceptance",
      // About renders @rightkit/settings-ui legalSection: one row per manifest document with a Read
      // button (URLs come from the legal manifest, checked by scripts/check-legal-contracts.mjs).
      `[...document.querySelectorAll('[data-settings-shell] button')].filter(b=>b.textContent.trim()==='Read').map(b=>b.closest('.rk-sr')?.querySelector('.rk-sr__text')?.textContent.trim())`,
    );
    assert(
      legalLinks.length === 6 && legalLinks.some((label) => /privacy/i.test(label ?? "")),
      "legal document links rendered",
    );
    legalReceipt.links = legalLinks;
    assert(
      legalReceipt.version === LEGAL_CONTRACT.acceptanceVersion &&
        legalReceipt.sha === LEGAL_CONTRACT.materialSha256,
      "valid receipt bypasses QA gate after reload",
    );
    receipts.legal = legalReceipt;
    await closeSettings();
    return {
      status: "pass",
      assertions: [
        "privacy-diagnostics-off-visible-outcome",
        "privacy-diagnostics-on-and-clear-visible-outcome",
        "baked-legal-receipt-version-and-material-sha",
        "legal-document-links-rendered-from-about-surface",
      ],
      receipts,
    };
  } finally {
    if (original === null)
      await evaluateJson(
        cdp,
        "restore state settings",
        `(()=>{localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)});return true;})()`,
      );
    else
      await evaluateJson(
        cdp,
        "restore state settings",
        `(()=>{localStorage.setItem(${JSON.stringify(SETTINGS_KEY)},${JSON.stringify(original)});return true;})()`,
      );
    await pageReload(cdp, { ignoreCache: true }).catch(() => {});
  }
}
