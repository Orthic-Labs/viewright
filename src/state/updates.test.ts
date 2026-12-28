import { expect, it } from "vitest";
import packageJson from "../../package.json";
import release from "../../right-package.json";
import { APP_VERSION, DOWNLOAD_PAGE } from "./updates";

it("runs as the packaged version and sends people to the releases it is published in", () => {
  expect(APP_VERSION).toBe(packageJson.version);
  expect(DOWNLOAD_PAGE).toBe(`https://github.com/${release.repository}/releases/latest`);
});
