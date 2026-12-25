import { createElement } from "react";
import { configureDocumentAppearance } from "@rightkit/document-core/settings/appearance";
import { configureDocumentWorkspace, configureLegal } from "@rightkit/document-workspace";
import appIcon from "../src-tauri/icons/128x128.png";
import legalManifest from "../legal/legal-manifest.json";
import legalContract from "./generated/legal-contract.json";
import { AboutSection } from "./settings/sections/AboutSection";
import { Wordmark } from "./brand/Wordmark";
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
          fontDisplay: "Inter, system-ui, sans-serif",
          fontBody: "Geist, 'Hanken Grotesk', sans-serif",
        },
        trustLine:
          "ViewRight works on the documents already on your disk. Nothing is uploaded to open or edit them.",
        agreementStatement:
          "I have read the ViewRight Privacy Notice.",
        agreeLabel: "Continue",
        // The gate is light whatever the workspace theme is, so "Right" takes the gate's own accent.
        heading: createElement(Wordmark, { accent: "#246F60" }),
        // The shared gate's own wording speaks of licensed seats; ViewRight's source is Apache-2.0.
        eligibilityLabels: {
          legend: "Who is using ViewRight",
          enterprise: { description: "Use on behalf of a business or other organization." },
        },
      },
    },
    settings: { about: () => createElement(AboutSection) },
    backgroundUpdateCheck: checkForBackgroundUpdate,
  });
}
