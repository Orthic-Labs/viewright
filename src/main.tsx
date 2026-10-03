import React from "react";
import { createRoot } from "react-dom/client";
import { AppRoot } from "./app/AppRoot";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { isPrintPreviewWindow, mountPrintPreviewWindow } from "./app/PrintPreviewWindow";
import { SettingsProvider } from "./settings/settings";
import { installDiagnostics } from "./state/diagnostics";
import { installExternalLinkGuard, inTauri } from "./state/tauriBridge";
import { installNativeContextMenuBlocker } from "./state/contextMenu";
import { installResourceCensusDevHook } from "./app/resourceCensusDev";
import { isMac, isWindows, VR_WINDOWS_MATERIAL } from "./platform";
import "./styles/index.css";

installDiagnostics();
installExternalLinkGuard();
installNativeContextMenuBlocker();
installResourceCensusDevHook();

// Native window material flag: macOS Tauri builds get the vibrancy-backed see-through chrome;
// Windows joins only when VR_WINDOWS_MATERIAL flips with its Mica support. `?qaMaterial=mac|win`
// previews the treatment in browser QA (dev/QA builds only — same gate as qaPlatform in
// platform.ts), and outside Tauri it also marks data-vr-qa-desktop so index.css paints a sample
// desktop behind the transparent chrome for screenshots.
function installWindowMaterialFlag() {
  const qaBuild = import.meta.env.DEV || import.meta.env.VITE_VIEWRIGHT_BROWSER_QA === "1";
  const override = qaBuild ? new URLSearchParams(window.location.search).get("qaMaterial") : null;
  if (override === "mac" || override === "win") {
    document.documentElement.dataset.vrMaterial = override;
    if (!inTauri()) document.documentElement.dataset.vrQaDesktop = "1";
    return;
  }
  if (!inTauri()) return;
  if (isMac()) {
    document.documentElement.dataset.vrMaterial = "mac";
  } else if (isWindows() && VR_WINDOWS_MATERIAL) {
    document.documentElement.dataset.vrMaterial = "win";
  }
}
installWindowMaterialFlag();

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
