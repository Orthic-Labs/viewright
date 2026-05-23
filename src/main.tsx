import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { SettingsProvider } from "./settings/settings";
import { installTelemetry } from "./state/telemetry";
import "./styles/index.css";

installTelemetry();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </React.StrictMode>,
);
