// ViewRight product identity only. Gate & RightKit own the release operations.
import { readFileSync } from "node:fs";
import { releaseChannelProblems, releaseVersionProblems } from "@rightkit/release/release-truth.mjs";
import config from "../right-release.config.mjs";

const text = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const pkg = JSON.parse(text("package.json"));
const tauri = JSON.parse(text("src-tauri/tauri.conf.json"));
const failures = [];
function requireProduct(condition, message) {
  if (!condition) failures.push(message);
}

const version = pkg.version;
failures.push(...releaseVersionProblems({
  product: "ViewRight",
  app: "viewright",
  version,
  releaseConfig: config,
  tauriVersion: tauri.version,
  cargoManifests: Object.fromEntries(["src-tauri/Cargo.toml", "src-tauri/cli/Cargo.toml"].map((file) => [file, text(file)])),
}));
requireProduct(tauri.productName === "ViewRight" && tauri.identifier === "app.viewright", "ViewRight bundle identity changed");
requireProduct(config.distribution?.provider === "r2-rightapps", "ViewRight needs its private update provider");
requireProduct(config.buildInputs?.include?.includes("scripts/check-release-truth.mjs"), "The product check is missing from build inputs");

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
const blocked = new Set(config.releaseSwitches?.forbid?.map((entry) => entry.name ?? entry));
// Written out here, so that a name dropped from the config fails this check.
const FORBIDDEN = [
  "RIGHTKIT-TEST-MODE-COMPILED", "RIGHTKIT-QA-CONTROL-SERVER-PRESENT", "RIGHTKIT_CONTROL_SERVICE",
  "RIGHTKIT QA CONTROL SERVER ACTIVE", "RIGHTKIT_VIEWRIGHT_QA_DATA_DIR", "RIGHTKIT_VIEWRIGHT_QA_HOME",
  "RIGHTKIT_VIEWRIGHT_QA_OPEN", "RIGHTKIT_QA_NATIVE", "RIGHTKIT_QA_HIDDEN", "viewright.traffic_lights",
  "viewright.stage_board", "viewright.paste_from_board", "viewright.window_buttons", "viewright.window_commands",
  "viewright.drafts", "viewright.forget_settings", "browserQa", "__viewrightQaPerf", "__viewrightQaMarkdown",
  "__viewrightResourceCensus", "__viewrightResourceMatrixStatus",
];
for (const marker of FORBIDDEN) {
  requireProduct(blocked.has(marker), `The ViewRight binary scan must forbid ${marker}`);
}
if (failures.length) throw new Error(failures.join("\n"));
console.log(`Verified ViewRight ${version} product identity & update channels`);
