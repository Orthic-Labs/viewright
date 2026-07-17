import React from "react";
import ReactDOM from "react-dom/client";
import { AppRoot } from "./app/AppRoot";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { SettingsProvider } from "./settings/settings";
import { installDiagnostics } from "./state/diagnostics";
import { installExternalLinkGuard } from "./state/tauriBridge";
import { installNativeContextMenuBlocker } from "./state/contextMenu";
import "./styles/index.css";

installDiagnostics();
installExternalLinkGuard();
installNativeContextMenuBlocker();

// The window is shown after first paint by useReadyShow() inside AppRoot — not on a fixed timer
// here. AppRoot renders the legal-acceptance gate in place of the document workspace until settings
// carry a current acceptance receipt (src/state/legal.ts), then swaps to the workspace itself.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <SettingsProvider>
      <ErrorBoundary label="ViewRight">
        <AppRoot />
      </ErrorBoundary>
    </SettingsProvider>
  </React.StrictMode>,
);
