// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const purgeUserPaths = vi.fn();
const toast = vi.fn();
vi.mock("../../state/tauriBridge", () => ({ purgeUserPaths: () => purgeUserPaths() }));
vi.mock("../../app/useDocumentRuntimeEffects", () => ({ drainSessionSaves: async () => {} }));
vi.mock("@rightkit/platform-ui/headless", () => ({ toast: (...a: unknown[]) => toast(...a) }));
vi.mock("../../state/diagnostics", () => ({
  clearAllDiagnostics: async () => {},
  collectDiagnosticsText: async () => "",
}));
vi.mock("../settings", () => ({
  useSettings: () => ({ settings: { restoreSession: true, diagnostics: true }, update: vi.fn() }),
}));
vi.mock("../SettingsPanelControls", () => ({
  Section: ({ children }: { children: unknown }) => <div>{children as never}</div>,
  Segmented: () => null,
}));
vi.mock("../../app/ModalShell", () => ({
  ModalShell: ({ children }: { children: unknown }) => <div role="alertdialog">{children as never}</div>,
}));

import { PrivacySection } from "./PrivacySection";

describe("Clear all history", () => {
  beforeEach(() => {
    purgeUserPaths.mockReset();
    toast.mockReset();
  });

  it("confirms, calls the bridge, clears state and toasts", async () => {
    purgeUserPaths.mockResolvedValue(undefined);
    const purged = vi.fn();
    render(<PrivacySection onHistoryPurged={purged} />);
    fireEvent.click(screen.getByText("Clear all history"));
    expect(purgeUserPaths).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Clear history"));
    await waitFor(() => expect(purged).toHaveBeenCalled());
    expect(purgeUserPaths).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith("History cleared", "success");
  });

  it("cancel does not purge; failure toasts an error", async () => {
    render(<PrivacySection />);
    fireEvent.click(screen.getByText("Clear all history"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(purgeUserPaths).not.toHaveBeenCalled();
    purgeUserPaths.mockRejectedValue(new Error("x"));
    fireEvent.click(screen.getByText("Clear all history"));
    fireEvent.click(screen.getByText("Clear history"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Couldn't clear history", "error"));
  });
});
