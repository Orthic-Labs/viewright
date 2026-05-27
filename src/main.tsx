import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { SettingsProvider } from "./settings/settings";
import { installTelemetry, logPerf } from "./state/telemetry";
import { installExternalLinkGuard } from "./state/bridge";
import "./styles/index.css";

installTelemetry();
installExternalLinkGuard();

const bootStartedAt = performance.now();

window.setTimeout(() => {
  import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => getCurrentWindow().show())
    .then(() => logPerf("app:shown", bootStartedAt))
    .catch(() => {});
}, 2000);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </React.StrictMode>,
);
