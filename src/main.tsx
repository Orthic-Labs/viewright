import React from "react";
import { createRoot } from "react-dom/client";
import { blockNativeContextMenu } from "@rightkit/platform-ui/headless";
import { AppRoot } from "./app/AppRoot";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { isPrintPreviewWindow, mountPrintPreviewWindow } from "./app/PrintPreviewWindow";
import { SettingsProvider } from "./settings/settings";
import { installDiagnostics } from "./state/diagnostics";
import { installExternalLinkGuard } from "./state/tauriBridge";
import "./styles/index.css";

installDiagnostics();
installExternalLinkGuard();
// The "Skip to content" link is for keyboard users: macOS focuses it when the window activates, so
// it only becomes visible once Tab has actually been pressed.
window.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Tab") document.documentElement.dataset.vrKeyboard = "1";
  },
  { capture: true },
);
// Cancel the webview's native context menu on ViewRight's own document (app chrome, Markdown, DOCX,
// PDF, images); HTML preview iframes are separate documents and keep their native inspect menu.
blockNativeContextMenu();
// Dev / browser-QA builds only. The import is dynamic inside a build-time guard, so a production
// bundle contains neither the call nor the module.
if (import.meta.env.DEV || import.meta.env.VITE_VIEWRIGHT_BROWSER_QA === "1") {
  void import("./app/resourceCensusDev").then(({ installResourceCensusDevHook }) =>
    installResourceCensusDevHook(),
  );
}

// The window is shown after first paint by useReadyShow() inside AppRoot — not on a fixed timer
// here. AppRoot renders the legal-acceptance gate in place of the document workspace until settings
// carry a current acceptance receipt (src/state/legal.ts), then swaps to the workspace itself.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

if (isPrintPreviewWindow()) {
  mountPrintPreviewWindow(root);
} else {
  createRoot(root).render(
    <React.StrictMode>
      <SettingsProvider>
        <ErrorBoundary label="ViewRight">
          <AppRoot />
        </ErrorBoundary>
      </SettingsProvider>
    </React.StrictMode>,
  );
}
