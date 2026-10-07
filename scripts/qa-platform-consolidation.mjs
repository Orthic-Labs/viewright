import { evaluate, evaluateJson, key, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SETTINGS = '[role="dialog"]';
const HELP = '[role="dialog"][aria-label="Keyboard shortcuts"]';

// Exercise platform-dependent shell surfaces through the QA URL override. The route renders real
// Settings and ShortcutHelp output, so this validates user-visible branches instead of importing
// isMac/isWindows/formatShortcut helpers into a test wrapper.
export async function runPlatformConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);

  async function route(platform) {
    await navigate(`txt&qaPlatform=${platform}`);
    await waitFor(
      cdp,
      `${platform} text editor`,
      `!!document.querySelector('${ACTIVE} .cm-editor')`,
    );
  }

  async function openHelp() {
    await evaluate(cdp, "blur editor before shortcut help", "document.activeElement?.blur(); true");
    await key(cdp, "?", "Slash", 191, 8);
    await waitFor(cdp, "keyboard shortcut help", `!!document.querySelector('${HELP}')`);
  }

  async function helpLabels(platform) {
    const result = await evaluateJson(
      cdp,
      `${platform} shortcut labels`,
      `(() => ({
        labels: [...document.querySelectorAll('${HELP} kbd')].map((node) => node.textContent?.trim() ?? ''),
        hasMacSymbols: document.querySelector('${HELP}')?.textContent?.includes('⌘') ?? false,
        hasWindowsNames: document.querySelector('${HELP}')?.textContent?.includes('Ctrl') ?? false,
      }))()`,
    );
    const labels = result.labels.join(" ");
    if (platform === "windows") {
      if (!result.hasWindowsNames || result.hasMacSymbols || !labels.includes("Shift")) {
        throw new Error(`Windows shortcut vocabulary drifted: ${JSON.stringify(result)}`);
      }
    } else if (!result.hasMacSymbols || result.hasWindowsNames || !labels.includes("⌥")) {
      throw new Error(`Mac shortcut vocabulary drifted: ${JSON.stringify(result)}`);
    }
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, `${platform} shortcut help closed`, `!document.querySelector('${HELP}')`);
    return result;
  }

  async function associationBranch(platform) {
    await route(platform);
    if (
      await evaluateJson(
        cdp,
        "sidebar collapsed for platform branch",
        "!!document.querySelector('button[aria-label^=\"Show sidebar\"]')",
      )
    ) {
      await ui.click('button[aria-label^="Show sidebar"]');
    }
    await ui.click('button[aria-label="Settings"]');
    await waitFor(cdp, `${platform} settings`, `!!document.querySelector('${SETTINGS}')`);
    await ui.button("File associations", SETTINGS);
    const outcome = await evaluateJson(
      cdp,
      `${platform} association branch`,
      `(() => ({
        macCopy: document.body.innerText.includes('macOS may ask once'),
        windowsCopy: document.body.innerText.includes('Windows protects default-app choices'),
        selectAll: !!document.querySelector('[data-testid="file-association-select-all"]'),
        windowsButton: !!document.querySelector('[data-testid="file-association-open-windows"]'),
      }))()`,
    );
    if (
      platform === "mac" &&
      (!outcome.macCopy || !outcome.selectAll || outcome.windowsButton || outcome.windowsCopy)
    ) {
      throw new Error(`Mac platform branch drifted: ${JSON.stringify(outcome)}`);
    }
    if (
      platform === "windows" &&
      (!outcome.windowsCopy || !outcome.windowsButton || outcome.selectAll || outcome.macCopy)
    ) {
      throw new Error(`Windows platform branch drifted: ${JSON.stringify(outcome)}`);
    }
    await ui.click('button[aria-label="Close settings"]');
    await waitFor(cdp, `${platform} settings closed`, `!document.querySelector('${SETTINGS}')`);
    return outcome;
  }

  await route("windows");
  await openHelp();
  const windowsShortcuts = await helpLabels("windows");
  const windowsAssociations = await associationBranch("windows");

  await route("mac");
  await openHelp();
  const macShortcuts = await helpLabels("mac");
  const macAssociations = await associationBranch("mac");

  return {
    journey: "platform-consolidation",
    windows: { shortcuts: windowsShortcuts, associations: windowsAssociations },
    mac: { shortcuts: macShortcuts, associations: macAssociations },
  };
}
