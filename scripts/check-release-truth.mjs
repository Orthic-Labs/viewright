// ViewRight product identity only. Gate & RightKit own the release operations.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import config from "../right-release.config.mjs";

const text = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const pkg = JSON.parse(text("package.json"));
const tauri = JSON.parse(text("src-tauri/tauri.conf.json"));
const failures = [];
function requireProduct(condition, message) {
  if (!condition) failures.push(message);
}

const version = pkg.version;
requireProduct(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version), "Invalid ViewRight version");
requireProduct(config.app === "viewright" && config.version === version, "Release identity disagrees with package.json");
requireProduct(tauri.productName === "ViewRight" && tauri.identifier === "app.viewright", "ViewRight bundle identity changed");
requireProduct(tauri.version === "../package.json" || tauri.version === version, "Tauri must use the package version");
for (const manifest of ["src-tauri/Cargo.toml", "src-tauri/cli/Cargo.toml"]) {
  const [, crateVersion] = text(manifest).match(/^\[package\][^[]*?^version = "([^"]+)"/m) ?? [];
  requireProduct(crateVersion === version, `${manifest} must use the package version ${version}, not ${crateVersion}`);
}
requireProduct(config.distribution?.provider === "r2-rightapps", "ViewRight needs its private update provider");
requireProduct(config.buildInputs?.include?.includes("scripts/check-release-truth.mjs"), "The product check is missing from build inputs");

const installer = { mac: `ViewRight_${version}_aarch64.dmg`, win: `ViewRight_${version}_x64-setup.exe` };
for (const [platform, channel] of [["mac", "mac"], ["win", "windows"]]) {
  const target = config.targets[platform];
  const downloads = target.installer?.artifacts ?? [];
  const updates = target.updater?.artifacts ?? [];
  requireProduct(downloads.length === 1 && basename(downloads[0].file) === installer[platform],
    `Expected the ${platform} installer ${installer[platform]}`);
  requireProduct(downloads.every((a) => a.key?.startsWith(`viewright/installers/${channel}/current/`)),
    `Unexpected ViewRight ${platform} installer channel`);
  requireProduct(updates.length > 0 && updates.every((a) => a.key?.startsWith(`viewright/updates/${channel}/current/`) && a.signature === a.file + ".sig"),
    `Invalid ViewRight ${platform} update channel or signature`);
}
const { mac, win } = config.targets;
requireProduct(mac.artifacts?.includes(installer.mac), "The Mac DMG must be a release artifact");
requireProduct(win.sign?.files?.some((file) => basename(file) === installer.win), "Windows signing must include the ViewRight installer");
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
