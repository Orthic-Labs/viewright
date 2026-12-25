import { nativeIpc, openExternal } from "@rightkit/document-core/state/tauriBridge";
import { createUpdateFlow } from "@rightkit/app-update/native";
import { isMac } from "@rightkit/document-core/platform";
import { logError } from "@rightkit/document-core/state/diagnostics";

/** Where the manual download finds the installers: the keys right-release.config.mjs publishes them under. */
export const INSTALLER_PATHS = {
  macos: "mac/current/ViewRight_universal.dmg",
  windows: "windows/current/ViewRight_x64-setup.exe",
};

// The update flow (check, last-known-good cache, manual-download fallback, install, relaunch) lives in
// @rightkit/app-update. This file supplies ViewRight's configuration only. A blank build version throws here.
const updateFlow = createUpdateFlow({
  transport: nativeIpc,
  appVersion: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
  appKey: "viewright",
  installerPaths: INSTALLER_PATHS,
  isMacOS: isMac,
  openExternal,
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
