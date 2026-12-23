import React from "react";
import { createRoot } from "react-dom/client";
import { blockNativeContextMenu } from "@rightkit/platform-ui/headless";
import { SettingsProvider } from "@rightkit/document-core/settings/settings";
import { installDiagnostics } from "@rightkit/document-core/state/diagnostics";
import { installExternalLinkGuard } from "@rightkit/document-core/state/tauriBridge";
import { AppRoot, ErrorBoundary, isPrintPreviewWindow } from "@rightkit/document-workspace";
// Before styles/index.css, so the component styles they import keep loading ahead of it.
import { App } from "./app/App";
import { mountPrintPreviewWindow } from "./app/PrintPreviewWindow";
import "./documents/pdf/pdfWorker";
import "./styles/index.css";
import { configureViewRight } from "./workspace";

configureViewRight();

installDiagnostics();
installExternalLinkGuard();
// Cancel the webview's native context menu on ViewRight's own document (app chrome, Markdown, DOCX,
// PDF, images); HTML preview iframes are separate documents and keep their native inspect menu.
blockNativeContextMenu();
// The window is shown after first paint by useReadyShow() inside AppRoot — not on a fixed timer
// here. AppRoot renders the legal-acceptance gate in place of the document workspace until settings
// carry a current acceptance receipt, then swaps to the workspace itself.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

if (isPrintPreviewWindow()) {
  mountPrintPreviewWindow(root);
} else {
  createRoot(root).render(
    <React.StrictMode>
      <SettingsProvider>
        <ErrorBoundary label="ViewRight">
          <AppRoot>
            <App />
          </AppRoot>
        </ErrorBoundary>
      </SettingsProvider>
    </React.StrictMode>,
  );
}
