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

it("offers the restart again when the app did not restart after an install, and shows the answer", async () => {
  const user = userEvent.setup();
  client.check.mockResolvedValue({
    kind: "available",
    version: "1.0.1",
    tier: "patch",
    eligible: true,
  });
  client.install
    .mockResolvedValueOnce({ kind: "ready", version: "1.0.1", tier: "patch" })
    .mockResolvedValueOnce({ kind: "error", message: "The restart was refused." });
  render(<UpdatesPanel />);

  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  await user.click(await screen.findByRole("button", { name: "Install & relaunch" }));
  await user.click(await screen.findByRole("button", { name: "Restart now" }));

  expect(await screen.findByText("The restart was refused.")).toBeTruthy();
  expect(client.install).toHaveBeenCalledTimes(2);
});
