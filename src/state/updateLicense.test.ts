// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nativeBridge = vi.hoisted(() => ({
  inTauri: vi.fn(() => true),
  lifecycle: vi.fn(async () => ({ kind: "active_lifetime", isPro: true })),
  refresh: vi.fn(async () => {}),
}));

const nativeHttp = vi.hoisted(() => ({
  fetch: vi.fn((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)),
}));

// Mock secure-storage bridge so the module loads without Tauri
vi.mock("./tauriBridge", () => ({
  deleteSecureUpdateLicense: vi.fn(async () => false),
  getLicenseLifecycleSnapshot: nativeBridge.lifecycle,
  getSecureUpdateLicense: vi.fn(async () => null),
  getOrCreateSecureDeviceId: vi.fn(async () => ({ id: "native-device" })),
  inTauri: nativeBridge.inTauri,
  openExternal: vi.fn(async () => {}),
  refreshAndReanchorLicense: nativeBridge.refresh,
  setSecureUpdateLicense: vi.fn(async () => false),
}));

// Mock Tauri plugins (not available in jsdom); individual updater tests replace check().
vi.mock("@tauri-apps/plugin-updater", () => ({
  check: vi.fn(async () => {
    throw new Error("not in tauri");
  }),
}));
vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/plugin-http", () => ({
  fetch: nativeHttp.fetch,
}));

import {
  UPDATE_CHECK_CACHE_KEY,
  type StoredUpdateLicense,
  checkForBackgroundUpdate,
  updateArtifactHeaders,
} from "./updateLicense";

// The update-check cache (vr.updateCheck.v1) persists across checkForUpdate() calls within the
// 30s debounce window by design (V-A). Clear it around every test so cache writes from one test
// never short-circuit the next.
beforeEach(() => {
  localStorage.removeItem(UPDATE_CHECK_CACHE_KEY);
  nativeBridge.inTauri.mockReset().mockReturnValue(true);
  nativeBridge.lifecycle.mockReset().mockResolvedValue({ kind: "active_lifetime", isPro: true });
  nativeBridge.refresh.mockReset().mockResolvedValue(undefined);
  nativeHttp.fetch.mockClear();
});
afterEach(() => localStorage.removeItem(UPDATE_CHECK_CACHE_KEY));

function activeLicense(): StoredUpdateLicense {
  return {
    activatedAt: "2026-01-01T00:00:00Z",
    activationToken: "tok_abc",
    deviceId: "dev-1",
    key: undefined,
    licenseId: "lic_1",
    message: "OK",
    signedToken: "signed_pro_abc",
    status: "active",
    updatesUntil: null,
  };
}

describe("checkForBackgroundUpdate", () => {
  afterEach(() => vi.restoreAllMocks());

  it("never reads Keychain-backed lifecycle state or sends license credentials", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null; // no update available
      },
    );

    await checkForBackgroundUpdate();

    const headers = capturedHeaders as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
    expect(headers?.["X-ViewRight-Device"]).toBeUndefined();
    expect(headers?.["X-ViewRight-License"]).toBeUndefined();
    expect(nativeBridge.lifecycle).not.toHaveBeenCalled();
    expect(nativeBridge.refresh).not.toHaveBeenCalled();
  });
});

describe("artifact authorization", () => {
  it("uses the signed entitlement, never the activation token, for paid artifacts", () => {
    expect(
      updateArtifactHeaders("update", activeLicense(), {
        kind: "active_lifetime",
        isPro: true,
      }),
    ).toEqual({ Authorization: "Bearer signed_pro_abc" });
  });

  it("fails closed when a paid update has no signed entitlement", () => {
    expect(() =>
      updateArtifactHeaders(
        "update",
        { ...activeLicense(), signedToken: undefined },
        { kind: "active_lifetime", isPro: true },
      ),
    ).toThrow("signed Pro entitlement");
  });
});

// V-A: activation must await the keyring reconcile so a fast paste doesn't burn a seat on a
// throwaway sync UUID. Uses vi.resetModules() + dynamic import per test so each gets a fresh
// module-scoped deviceIdReadyPromise with independently controlled keyring-mock timing.
describe("activateUpdateLicense — awaits keyring device-id reconcile (V-A)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    localStorage.clear();
  });

  it("activates with the keyring device id, not a throwaway sync UUID, when the keyring resolves before activation fires", async () => {
    vi.resetModules();
    vi.doMock("./tauriBridge", () => ({
      deleteSecureUpdateLicense: vi.fn(async () => false),
      getLicenseLifecycleSnapshot: vi.fn(async () => ({
        kind: "active_lifetime",
        isPro: true,
      })),
      getOrCreateSecureDeviceId: vi.fn(
        async () =>
          new Promise((resolve) => {
            setTimeout(() => resolve({ id: "keyring-device-id" }), 20);
          }),
      ),
      getSecureUpdateLicense: vi.fn(async () => null),
      inTauri: () => true,
      openExternal: vi.fn(async () => {}),
      refreshAndReanchorLicense: vi.fn(async () => {}),
      setSecureUpdateLicense: vi.fn(async () => false),
    }));
    vi.doMock("@tauri-apps/plugin-updater", () => ({ check: vi.fn(async () => null) }));
    vi.doMock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn(async () => {}) }));

    const mod = await import("./updateLicense");

    let capturedBody: Record<string, unknown> | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "active", activationToken: "tok", licenseId: "lic" }),
      } as Response;
    });

    // Fire activation immediately — before the 20ms delayed keyring mock resolves — to prove the
    // race is closed: the request body must carry the keyring id, not the sync fallback UUID.
    await mod.activateUpdateLicense("VR-FAST-PASTE");

    expect(capturedBody?.deviceId).toBe("keyring-device-id");
  });

  it("fails closed if native identity creation does not resolve within the timeout", async () => {
    vi.resetModules();
    vi.doMock("./tauriBridge", () => ({
      deleteSecureUpdateLicense: vi.fn(async () => false),
      getLicenseLifecycleSnapshot: vi.fn(async () => ({
        kind: "active_lifetime",
        isPro: true,
      })),
      getOrCreateSecureDeviceId: vi.fn(() => new Promise(() => {})),
      getSecureUpdateLicense: vi.fn(async () => null),
      inTauri: () => true,
      openExternal: vi.fn(async () => {}),
      refreshAndReanchorLicense: vi.fn(async () => {}),
      setSecureUpdateLicense: vi.fn(async () => false),
    }));
    vi.doMock("@tauri-apps/plugin-updater", () => ({ check: vi.fn(async () => null) }));
    vi.doMock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn(async () => {}) }));

    const mod = await import("./updateLicense");

    let capturedBody: Record<string, unknown> | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? "{}");
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "active", activationToken: "tok", licenseId: "lic" }),
      } as Response;
    });

    await expect(mod.activateUpdateLicense("VR-TIMEOUT-PATH")).rejects.toThrow(
      /native device identity timed out/i,
    );
    expect(capturedBody).toBeUndefined();
  }, 10_000);
});

describe("license transport hardening (M-02, M-03)", () => {
  it("fetchWithDeadline aborts a hung request after the deadline", async () => {
    vi.resetModules();
    vi.doMock("./tauriBridge", () => ({ inTauri: () => false }));
    const mod = await import("./updateLicense");
    const hung = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => rej(new Error("aborted")));
        }),
    );
    const f = mod.fetchWithDeadline(20, () => hung as unknown as typeof fetch);
    await expect(f("https://example.test/")).rejects.toThrow("aborted");
  });

  it("redactTokens leaves no raw bearer token or key in the stored record", async () => {
    vi.resetModules();
    vi.doMock("./tauriBridge", () => ({ inTauri: () => false }));
    const mod = await import("./updateLicense");
    const out = await mod.redactTokens({
      status: "active",
      deviceId: "d",
      activationToken: "SECRET-ACT",
      signedToken: "SECRET-SIGNED",
      key: "SECRET-KEY",
    });
    const json = JSON.stringify(out);
    expect(json).not.toContain("SECRET");
    expect(out.activationToken?.startsWith(mod.REDACTED_TOKEN_PREFIX)).toBe(true);
  });
});
