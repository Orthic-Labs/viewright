import { expect, it } from "vitest";
import packageJson from "../../package.json";
// @ts-expect-error The release config is plain JavaScript without types.
import release from "../../right-release.config.mjs";
import { APP_VERSION, INSTALLER_PATHS } from "./updateLicense";

const publishedKey = (platform: "mac" | "win") => release.targets[platform].installer.artifacts[0].key;

it("runs as the packaged version and downloads the installers the release publishes", () => {
  expect(APP_VERSION).toBe(packageJson.version);
  expect(publishedKey("mac")).toBe(`viewright/installers/${INSTALLER_PATHS.macos}`);
  expect(publishedKey("win")).toBe(`viewright/installers/${INSTALLER_PATHS.windows}`);
});
