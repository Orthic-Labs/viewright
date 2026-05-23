import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { SettingsProvider } from "./settings/settings";
import { installTelemetry } from "./state/telemetry";
import { installExternalLinkGuard } from "./state/bridge";
import "./styles/index.css";

installTelemetry();
installExternalLinkGuard();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </React.StrictMode>,
);
