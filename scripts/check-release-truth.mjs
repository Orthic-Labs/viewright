// ViewRight product identity only. Gate & RightKit own the release operations.
import { readFileSync } from "node:fs";
import { releaseChannelProblems, releaseIdentityProblems, releaseVersionProblems } from "@rightkit/release/release-truth.mjs";
import config from "../right-release.config.mjs";

const text = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const pkg = JSON.parse(text("package.json"));
const tauri = JSON.parse(text("src-tauri/tauri.conf.json"));
const failures = [];
const version = pkg.version;
failures.push(...releaseVersionProblems({
  product: "ViewRight",
  app: "viewright",
  version,
  releaseConfig: config,
  tauriVersion: tauri.version,
  cargoManifests: Object.fromEntries(["src-tauri/Cargo.toml", "src-tauri/cli/Cargo.toml"].map((file) => [file, text(file)])),
}));
const channel = (installer, name) => ({
  installer,
  installerPrefix: `viewright/installers/${name}/current/`,
  updatePrefix: `viewright/updates/${name}/current/`,
});
failures.push(...releaseChannelProblems({
  product: "ViewRight",
  targets: config.targets,
  channels: { mac: channel(`ViewRight_${version}_aarch64.dmg`, "mac"), win: channel(`ViewRight_${version}_x64-setup.exe`, "windows") },
}));
// Written out here, so that a name dropped from the config fails this check.
const FORBIDDEN = [
  "RIGHTKIT-TEST-MODE-COMPILED", "RIGHTKIT-QA-CONTROL-SERVER-PRESENT", "RIGHTKIT_CONTROL_SERVICE",
  "RIGHTKIT QA CONTROL SERVER ACTIVE", "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR", "RIGHTKIT_VIEWRIGHT_QA_HOME",
  "RIGHTKIT_VIEWRIGHT_QA_OPEN", "RIGHTKIT_QA_NATIVE", "RIGHTKIT_QA_HIDDEN", "viewright.traffic_lights",
  "viewright.stage_board", "viewright.paste_from_board", "viewright.window_buttons", "viewright.window_commands",
  "viewright.drafts", "viewright.forget_settings", "browserQa", "__viewrightQaPerf", "__viewrightQaMarkdown",
  "__viewrightResourceCensus", "__viewrightResourceMatrixStatus",
];
failures.push(...releaseIdentityProblems({
  product: "ViewRight",
  tauriConfig: tauri,
  releaseConfig: config,
  productName: "ViewRight",
  identifier: "app.viewright",
  provider: "r2-rightapps",
  checkScript: "scripts/check-release-truth.mjs",
  forbidden: FORBIDDEN,
}));
if (failures.length) throw new Error(failures.join("\n"));
console.log(`Verified ViewRight ${version} product identity & update channels`);
