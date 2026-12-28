import { expect, it } from "vitest";
import packageJson from "../../package.json";
import release from "../../right-package.json";
import { APP_VERSION, INSTALLER_PATHS } from "./updates";

it("runs as the packaged version and downloads the installers the release publishes", () => {
  expect(APP_VERSION).toBe(packageJson.version);
  expect(`mac/current/${release.mac.installer}`).toBe(INSTALLER_PATHS.macos);
  expect(`windows/current/${release.windows.installer}`).toBe(INSTALLER_PATHS.windows);
});
