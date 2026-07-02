import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { SettingsProvider } from "./settings/settings";
import { installDiagnostics } from "./state/diagnostics";
import { installExternalLinkGuard } from "./state/tauriBridge";
import { installNativeContextMenuBlocker } from "./state/contextMenu";
import "./styles/index.css";

installDiagnostics();
installExternalLinkGuard();
installNativeContextMenuBlocker();

// The window is shown after first paint by useReadyShow() inside App — not on a fixed timer here.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <SettingsProvider>
      <ErrorBoundary label="ViewRight">
        <App />
      </ErrorBoundary>
    </SettingsProvider>
  </React.StrictMode>,
);

