import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const rustLicense = await readFile(
  new URL("../src-tauri/src/commands/license.rs", import.meta.url),
  "utf8",
);
const rustLib = await readFile(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");
const bridge = await readFile(new URL("../src/state/tauriBridge.ts", import.meta.url), "utf8");
const updateLicense = await readFile(
  new URL("../src/state/updateLicense.ts", import.meta.url),
  "utf8",
);

test("paid update authorization follows the signed native lifecycle", () => {
  assert.match(rustLicense, /license_lifecycle_snapshot/);
  assert.match(rustLicense, /rightkit_license::verify_token/);
  assert.match(rustLicense, /reconcile_license_clock/);
  assert.match(rustLicense, /license_clock_initialized/);
  assert.match(rustLicense, /https:\/\/viewright\.cc\/v1\/licenses\/refresh/);
  assert.match(rustLicense, /license_refresh_and_reanchor/);
  assert.match(rustLib, /mod license_clock/);
  assert.match(rustLib, /commands::license_lifecycle_snapshot/);
  assert.match(rustLib, /commands::license_refresh_and_reanchor/);
  assert.match(bridge, /getLicenseLifecycleSnapshot/);
  assert.match(bridge, /refreshAndReanchorLicense/);
  assert.match(updateLicense, /getLicenseLifecycleSnapshot/);
  assert.match(updateLicense, /refreshAndReanchorLicense/);
  assert.doesNotMatch(updateLicense, /hasProUpdateEntitlement\(license/);
});

test("desktop keyring failures cannot spill license material into localStorage", () => {
  assert.match(updateLicense, /if \(!inTauri\(\)\)/);
  assert.doesNotMatch(updateLicense, /if \(saved\)[\s\S]{0,300}localStorage\.setItem/);
  assert.doesNotMatch(bridge, /getSecureUpdateLicense[\s\S]{0,220}catch \{[\s\S]{0,80}return null/);
  assert.doesNotMatch(
    bridge,
    /setSecureUpdateLicense[\s\S]{0,220}catch \{[\s\S]{0,80}return false/,
  );
});
