// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ check: vi.fn(), install: vi.fn() }));
vi.mock("../state/updateLicense", () => ({
  APP_VERSION: "1.0.0",
  createViewRightUpdatesAdapter: () => client,
  hasPendingExternalUpdate: () => false,
  openPendingExternalUpdate: async () => {},
}));
vi.mock("@rightkit/document-core/settings/settings", () => ({
  useSettings: () => ({ settings: { autoCheckUpdates: true }, update: () => {} }),
}));

import { UpdatesPanel } from "./publishedSections";

afterEach(cleanup);

it("keeps offering the restart while an installed update waits for it", async () => {
  const user = userEvent.setup();
  client.check.mockResolvedValue({
    kind: "available",
    version: "1.0.1",
    tier: "patch",
    eligible: true,
  });
  // What the update flow answers when the app refuses to restart, the first time and again.
  client.install.mockResolvedValue({ kind: "ready", version: "1.0.1", tier: "patch" });
  render(<UpdatesPanel />);

  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  await user.click(await screen.findByRole("button", { name: "Install & relaunch" }));
  await user.click(await screen.findByRole("button", { name: "Restart now" }));

  expect(client.install).toHaveBeenCalledTimes(2);
  expect(await screen.findByRole("button", { name: "Restart now" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe(
    "The update is installed. Restart ViewRight to finish.",
  );
});
