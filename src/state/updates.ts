import { nativeIpc, openExternal } from "@rightkit/document-core/state/tauriBridge";
import { createUpdateFlow } from "@rightkit/app-update/native";
import { isMac } from "@rightkit/document-core/platform";
import { logError } from "@rightkit/document-core/state/diagnostics";

/** Where a person downloads ViewRight by hand: its newest GitHub release, which holds every installer. */
export const DOWNLOAD_PAGE = "https://github.com/Orthic-Labs/viewright/releases/latest";

// The update flow (check, last-known-good cache, manual-download fallback, install, relaunch) lives in
// @rightkit/app-update. This file supplies ViewRight's configuration only. A blank build version throws here.
const updateFlow = createUpdateFlow({
  transport: nativeIpc,
  appVersion: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
  appKey: "viewright",
  // Required by the flow, which only makes its own link from them; ViewRight opens DOWNLOAD_PAGE instead.
  installerPaths: { macos: "mac", windows: "windows" },
  isMacOS: isMac,
  openExternal: () => openExternal(DOWNLOAD_PAGE),
  checkCacheKey: "vr.updateCheck.v3",
  checkCacheTtlMs: 30_000,
  // Webview records of earlier builds: a licence token and a device id. Removed once.
  legacyStorageKeys: ["vr.updateLicense.v1", "vr.deviceId.v1"],
  logEvent: logError,
  // ViewRight sells nothing: every release is for everyone.
  everyReleaseIsFree: true,
});

export const APP_VERSION = updateFlow.appVersion;
export const createViewRightUpdatesAdapter = updateFlow.createUpdatesAdapter;
export const openPendingExternalUpdate = updateFlow.openPendingExternalUpdate;
export const hasPendingExternalUpdate = updateFlow.hasPendingExternalUpdate;
export const checkForBackgroundUpdate = updateFlow.checkForBackgroundUpdate;
