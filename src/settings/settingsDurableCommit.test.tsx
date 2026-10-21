// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  load: vi.fn(async () => ({ value: null as string | null, revision: 0 })),
  save: vi.fn(
    async (
      _value: string,
      _options?: { expectedRevision?: number; merge?: boolean },
    ): Promise<{ value: string; revision: number } | null> => null,
  ),
  toast: vi.fn(),
}));

vi.mock("../state/tauriBridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../state/tauriBridge")>()),
  loadSettingsDocument: bridge.load,
  saveSettingsDocument: bridge.save,
}));
vi.mock("@rightkit/platform-ui/headless", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@rightkit/platform-ui/headless")>()),
  toast: bridge.toast,
}));

import {
  LEGAL_MATERIAL_SHA256,
  REQUIRED_LEGAL_ACCEPTANCE_VERSION,
  legalAcceptanceCurrent,
  legalReceiptFields,
} from "../state/legal";
import { SettingsProvider, useSettings } from "./settings";

const wrapper = ({ children }: { children: ReactNode }) => (
  <SettingsProvider>{children}</SettingsProvider>
);

const RECEIPT = legalReceiptFields({
  version: REQUIRED_LEGAL_ACCEPTANCE_VERSION,
  acceptedAt: "2026-10-21T00:00:00.000Z",
  eligibilityBasis: "individual",
  documentsHash: LEGAL_MATERIAL_SHA256,
});

/** The calls `updateAsync` makes (merge commits); the store's own writes are not merges. */
const mergeCalls = () => bridge.save.mock.calls.filter(([, options]) => options?.merge === true);

describe("durable settings commit (legal receipt)", () => {
  it("uses a receipt that would open the gate if it were stored", () => {
    expect(legalAcceptanceCurrent(RECEIPT)).toBe(true);
  });

  beforeEach(() => {
    bridge.load.mockClear();
    bridge.save.mockReset();
    bridge.toast.mockClear();
    bridge.load.mockResolvedValue({ value: null, revision: 0 });
  });

  it("rejects when the native commit fails and leaves the gate state unaccepted", async () => {
    bridge.save.mockImplementation(async (_value, options) => {
      if (options?.merge) throw new Error("disk full");
      return null;
    });
    const { result } = renderHook(() => useSettings(), { wrapper });
    await waitFor(() => expect(bridge.load).toHaveBeenCalled());
    const before = result.current.settings.legalAcceptedAt;
    await act(async () => {
      await expect(result.current.updateAsync(RECEIPT)).rejects.toThrow("disk full");
    });
    // The gate derives from this state: it must not have been moved optimistically.
    expect(legalAcceptanceCurrent(result.current.settings)).toBe(false);
    expect(result.current.settings.legalAcceptedAt).toBe(before);
    expect(result.current.settings.legalAcceptedAt).not.toBe(RECEIPT.legalAcceptedAt);
    // One error surface only: the caller's rejection, never the store's toast.
    expect(bridge.toast).not.toHaveBeenCalled();
    expect(mergeCalls()).toHaveLength(1);
  });

  it("rejects when the committed document lacks the key", async () => {
    bridge.save.mockImplementation(async (value, options) =>
      options?.merge ? { value: JSON.stringify({}), revision: 1 } : { value, revision: 1 },
    );
    const { result } = renderHook(() => useSettings(), { wrapper });
    await waitFor(() => expect(bridge.load).toHaveBeenCalled());
    const before = result.current.settings.legalAcceptedAt;
    await act(async () => {
      await expect(result.current.updateAsync(RECEIPT)).rejects.toThrow(/could not be saved/);
    });
    expect(legalAcceptanceCurrent(result.current.settings)).toBe(false);
    expect(result.current.settings.legalAcceptedAt).toBe(before);
    expect(bridge.toast).not.toHaveBeenCalled();
    expect(mergeCalls()).toHaveLength(1);
  });

  it("resolves and updates state only after the committed document holds every key", async () => {
    bridge.save.mockImplementation(async (value) => ({ value, revision: 1 }));
    const { result } = renderHook(() => useSettings(), { wrapper });
    await waitFor(() => expect(bridge.load).toHaveBeenCalled());
    await act(async () => {
      await result.current.updateAsync(RECEIPT);
    });
    await waitFor(() => expect(legalAcceptanceCurrent(result.current.settings)).toBe(true));
    expect(result.current.settings.legalAcceptedAt).toBe(RECEIPT.legalAcceptedAt);
    // One durable write only: the store reloads instead of writing the same keys again.
    expect(mergeCalls()).toHaveLength(1);
    expect(bridge.toast).not.toHaveBeenCalled();
  });
});
