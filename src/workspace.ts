import { createElement } from "react";
import { configureDocumentAppearance } from "@rightkit/document-core/settings/appearance";
import { configureDocumentWorkspace, configureLegal } from "@rightkit/document-workspace";
import appIcon from "../src-tauri/icons/128x128.png";
import legalManifest from "../legal/legal-manifest.json";
import legalContract from "./generated/legal-contract.json";
import { AboutSection } from "./settings/sections/AboutSection";
import { APP_VERSION, checkForBackgroundUpdate } from "./state/updateLicense";
import { viewrightAppearance } from "./theme/appearance";
import { workspaceNotices } from "./copy/notices";

/** Everything the shared document workspace needs to know about ViewRight. Runs before the first render. */
export function configureViewRight(): void {
  configureDocumentAppearance(viewrightAppearance);
  configureLegal({ manifest: legalManifest, contract: legalContract });
  configureDocumentWorkspace({
    appName: "ViewRight",
    notices: workspaceNotices,
    id: "viewright",
    appVersion: APP_VERSION,
    appIconUrl: appIcon,
    supportEmail: "hello@viewright.cc",
    firstRun: {
      // The gate is its own fixed window, whatever size the workspace was last left at.
      gateWindow: { width: 960, height: 560 },
      legal: {
        // The gate stays in light mode whatever theme the workspace uses.
        theme: {
          bg: "#F2F1ED",
          surface: "#FFFEFA",
          border: "#CFCEC8",
          text: "#242421",
          muted: "#5B5D58",
          accent: "#246F60",
          accentContrast: "#FFFFFF",
          fontDisplay: "Tanker, 'Arial Narrow', sans-serif",
          fontBody: "Geist, 'Hanken Grotesk', sans-serif",
        },
        trustLine:
          "ViewRight works on the documents already on your disk. Nothing is uploaded to open or edit them.",
        agreementStatement:
          "I have read and agree to the ViewRight License, End User License Agreement, Acceptable Use Policy, and Product Schedule.",
        wordmarkFontUrl: "/fonts/Tanker-400.woff2",
      },
    },
    settings: { about: () => createElement(AboutSection) },
    backgroundUpdateCheck: checkForBackgroundUpdate,
  });
}
