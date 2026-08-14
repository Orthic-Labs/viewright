// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPDATE_HOST_CONTRACT_VECTORS } from "@rightkit/updates";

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
  APP_VERSION,
  LICENSE_ACTIVATE_URL,
  UPDATE_CHECK_CACHE_KEY,
  type StoredUpdateLicense,
  activateUpdateLicense,
  checkForBackgroundUpdate,
  deviceId,
  ensureDeviceId,
  checkForUpdate,
  installPendingUpdate,
  loadUpdateLicense,
  openPendingExternalUpdate,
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

function inactiveLicense(status: "none" | "invalid" | "failed" = "invalid"): StoredUpdateLicense {
  return {
    deviceId: "dev-1",
    key: "VR-RAW-KEY",
    status,
    message: "bad",
  };
}

describe("deviceId", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("generates and persists a UUID", () => {
    const id = deviceId();
    expect(id).toBeTruthy();
  });

  it("uses the native atomic identity command as the authoritative source", async () => {
    const bridge = await import("./tauriBridge");

    await expect(ensureDeviceId()).resolves.toBe("native-device");
    expect(bridge.getOrCreateSecureDeviceId).toHaveBeenCalledWith();
    expect(bridge.setSecureUpdateLicense).not.toHaveBeenCalled();
  });

  it("does not touch device identity during a background license read", async () => {
    const bridge = await import("./tauriBridge");
    vi.mocked(bridge.getOrCreateSecureDeviceId).mockClear();

    await loadUpdateLicense();

    expect(bridge.getOrCreateSecureDeviceId).not.toHaveBeenCalled();
  });

  it("returns the same value on subsequent calls (cached in localStorage)", () => {
    const first = deviceId();
    const second = deviceId();
    expect(first).toBe(second);
  });
});

describe("public release fallback", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens the cached manual-download URL only after explicit user action", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("updater unavailable"));
    const { openExternal } = await import("./tauriBridge");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        schema: 1,
        appKey: "viewright",
        platform: "windows",
        patchVersion: "0.2.0",
        updateVersion: null,
      }),
    } as Response);

    await checkForUpdate(null, vi.fn(), vi.fn());
    expect(openExternal).not.toHaveBeenCalled();

    const { openPendingExternalUpdate } = await import("./updateLicense");
    await openPendingExternalUpdate();
    expect(openExternal).toHaveBeenCalledWith(
      "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/current/ViewRight_x64-setup.exe",
    );
  });
});

describe("activateUpdateLicense", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends POST with Content-Type json and required body keys", async () => {
    let capturedUrl: string | undefined;
    let capturedInit: RequestInit | undefined;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      capturedUrl = input as string;
      capturedInit = init;
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "active", activationToken: "tok", licenseId: "lic" }),
      } as Response;
    });

    await activateUpdateLicense("VR-TEST");

    expect(capturedUrl).toBe(LICENSE_ACTIVATE_URL);
    expect((capturedInit?.method ?? "").toUpperCase()).toBe("POST");
    const headers = capturedInit?.headers as Record<string, string> | undefined;
    const ct = headers?.["Content-Type"];
    expect(ct).toMatch(/application\/json/);

    const body = JSON.parse(capturedInit?.body as string) as Record<string, unknown>;
    expect(body).toHaveProperty("app");
    expect(body).toHaveProperty("deviceId");
    expect(body).toHaveProperty("licenseKey");
    expect(body).toHaveProperty("version");
  });

  it("returns status active when server returns status: active", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        activationToken: "tok_ok",
        licenseId: "lic_ok",
        ok: true,
        status: "active",
        updatesUntil: null,
      }),
    } as Response);

    const result = await activateUpdateLicense("VR-KEY");
    expect(result.status).toBe("active");
    expect(result.activationToken).toBe("tok_ok");
  });

  // FIX 2: status:pending with ok:true must NOT be treated as active
  it("returns invalid when server returns status: pending (ok:true does not override)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, status: "pending", message: "Pending review" }),
    } as Response);

    const result = await activateUpdateLicense("VR-PENDING");
    expect(result.status).toBe("invalid");
    expect(result.status).not.toBe("active");
  });

  it("returns invalid when status is undefined even with ok:true", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    const result = await activateUpdateLicense("VR-MISSING-STATUS");
    expect(result.status).toBe("invalid");
  });

  it("returns failed when server responds with HTTP error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({}),
    } as Response);

    const result = await activateUpdateLicense("VR-BAD");
    expect(result.status).toBe("failed");
  });

  it("returns failed with 'not live' message on 404", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response);

    const result = await activateUpdateLicense("VR-KEY");
    expect(result.status).toBe("failed");
    expect(result.message).toMatch(/not live/i);
  });
});

describe("checkForUpdate — license-required", () => {
  afterEach(() => vi.restoreAllMocks());

  it("still offers a public patch when an inactive license record exists", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
      downloadAndInstall: vi.fn(async () => {}),
    });
    const setState = vi.fn();
    await checkForUpdate(inactiveLicense("invalid"), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("available");
  });

  it("requires Pro when an inactive license record receives a feature update", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "update" },
      downloadAndInstall: vi.fn(async () => {}),
    });
    const setState = vi.fn();
    await checkForUpdate(inactiveLicense("failed"), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("license-required");
  });

  it("rejects an active-looking renderer record when the native lifecycle is Free", async () => {
    nativeBridge.lifecycle.mockResolvedValueOnce({ kind: "free", isPro: false });
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "update" },
      downloadAndInstall: vi.fn(async () => {}),
    });
    const setState = vi.fn();

    await checkForUpdate(activeLicense(), vi.fn(), setState);

    expect(setState).toHaveBeenCalledWith("license-required");
  });
});

describe("installPendingUpdate — failure telemetry", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // This test seeds vr.settings.v1 and writes a diagnostics entry; the file's top-level
    // beforeEach only clears the update-check cache, so leave no residue for sibling tests.
    localStorage.removeItem("vr.settings.v1");
    localStorage.removeItem("vr.diagnostics");
  });

  it("persists the install-failure reason to the diagnostics export, not just the UI", async () => {
    // Complements "reports an installation failure ..." (which asserts the state + the ephemeral
    // setInstallError UI surface). This asserts the DURABLE half: the reason must also land in the
    // diagnostics ring buffer as an error entry, which is what survives a restart and shows up in an
    // exported bundle — the only thing that makes the macOS "detected but install fails" case
    // diagnosable after the fact.
    localStorage.setItem("vr.settings.v1", JSON.stringify({ diagnostics: true }));
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
      downloadAndInstall: vi.fn(async () => {
        throw new Error("NSIS installer exited non-zero");
      }),
    });
    const { clearDiagnostics, getDiagnostics } = await import("./diagnostics");
    clearDiagnostics();

    const setState = vi.fn();
    await checkForUpdate(activeLicense(), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("available");

    setState.mockClear();
    const result = await installPendingUpdate(activeLicense(), setState);

    expect(result).toBe("install-failed");
    expect(setState).toHaveBeenLastCalledWith("install-failed");
    const failure = getDiagnostics().find((entry) => entry.msg === "update:install-failed");
    expect(failure?.kind).toBe("error");
    expect(failure?.detail).toContain("NSIS installer exited non-zero");
  });
});

describe("checkForBackgroundUpdate", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses the exact updater manifest tier without a second network probe", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(checkForBackgroundUpdate()).resolves.toEqual({
      version: "2.0.0",
      tier: "patch",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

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

  it("uses public routing without loading renderer license state", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null;
      },
    );

    await checkForBackgroundUpdate();

    const headers = capturedHeaders as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
    expect(nativeBridge.lifecycle).not.toHaveBeenCalled();
  });

  it("does not forward raw keys", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null;
      },
    );

    // FIX 3: raw key must NEVER flow as Bearer on update checks
    await checkForBackgroundUpdate();

    const headers = capturedHeaders as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
  });
});

describe("artifact authorization", () => {
  it("installs public patches without forwarding manifest credentials", () => {
    expect(
      updateArtifactHeaders("patch", activeLicense(), {
        kind: "active_lifetime",
        isPro: true,
      }),
    ).toBeUndefined();
  });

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

  it("fails closed when renderer fields look active but native lifecycle is Free", () => {
    expect(() =>
      updateArtifactHeaders("update", activeLicense(), { kind: "free", isPro: false }),
    ).toThrow("signed Pro entitlement");
  });

  it("keeps the native updater receiver and sends no headers for a public patch", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    const receiver = { marker: "native-update" };
    let receivedOptions: unknown = "not-called";
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...receiver,
      version: "2.0.0",
      rawJson: { tier: "patch" },
      async downloadAndInstall(this: typeof receiver, _onEvent?: unknown, options?: unknown) {
        expect(this.marker).toBe("native-update");
        receivedOptions = options;
      },
    });

    await checkForUpdate(null, vi.fn(), vi.fn());
    await installPendingUpdate(null, vi.fn());
    expect(receivedOptions).toBeUndefined();
  });

  it("reports an installation failure without relabeling it as a release-check failure", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
      downloadAndInstall: vi.fn(async () => {
        throw new Error("Failed to move the new app into place");
      }),
    });
    const setState = vi.fn();
    const setInstallError = vi.fn();

    await checkForUpdate(null, vi.fn(), setState);
    const result = await installPendingUpdate(null, setState, setInstallError);

    expect(result).toBe("install-failed");
    expect(setState).toHaveBeenLastCalledWith("install-failed");
    expect(setInstallError).toHaveBeenCalledWith(
      expect.stringContaining("Failed to move the new app into place"),
    );

    const bridge = await import("./tauriBridge");
    await openPendingExternalUpdate();
    expect(bridge.openExternal).toHaveBeenCalledWith(
      expect.stringContaining("/viewright/installers/"),
    );
  });
});

describe("shared update host contract", () => {
  it.each(UPDATE_HOST_CONTRACT_VECTORS)("honors $name eligibility", async (vector) => {
    const { check } = await import("@tauri-apps/plugin-updater");
    const downloadAndInstall = vi.fn(async () => {});
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: vector.tier },
      downloadAndInstall,
    });
    const setLatestTier = vi.fn();
    const setState = vi.fn();

    await checkForUpdate(vector.pro ? activeLicense() : null, vi.fn(), setState, setLatestTier);

    expect(setLatestTier).toHaveBeenCalledWith(vector.tier);
    expect(setState).toHaveBeenCalledWith(vector.eligible ? "available" : "license-required");

    if (vector.tier === "patch") {
      await installPendingUpdate(vector.pro ? activeLicense() : null, setState);
      expect(downloadAndInstall).toHaveBeenCalledOnce();
    } else if (!vector.eligible) {
      await installPendingUpdate(null, setState);
      expect(downloadAndInstall).not.toHaveBeenCalled();
    }
  });

  it("uses the public RightApps release status to nudge Free users about a Pro update", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        schema: 1,
        appKey: "viewright",
        platform: "windows",
        patchVersion: null,
        updateVersion: "2.0.0",
      }),
    } as Response);
    const setLatestVersion = vi.fn();
    const setState = vi.fn();

    await checkForUpdate(null, setLatestVersion, setState);

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.spoares.com/v1/apps/viewright/releases/status.json?platform=windows",
      expect.anything(),
    );
    expect(nativeHttp.fetch).toHaveBeenCalledOnce();
    expect(setLatestVersion).toHaveBeenCalledWith("2.0.0");
    expect(setState).toHaveBeenCalledWith("license-required");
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

describe("checkForUpdate — last-known-good cache (V-A)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(UPDATE_CHECK_CACHE_KEY);
  });

  it("surfaces the cached result as current+timestamp instead of failed when the check fails and a cache exists", async () => {
    // Seed a successful prior check well outside the debounce window.
    localStorage.setItem(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({ checkedAt: Date.now() - 60_000, state: "current", version: APP_VERSION }),
    );
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));
    // The shared updater check fails and the last-known-good result is retained.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    // Must NOT report "failed" — a cached last-known-good result exists.
    expect(setState).not.toHaveBeenCalledWith("failed");
    expect(setState).toHaveBeenCalledWith("current");
  });

  it("reports failed only when there has never been a successful check", async () => {
    localStorage.removeItem(UPDATE_CHECK_CACHE_KEY);
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    expect(setState).toHaveBeenCalledWith("failed");
  });

  it("does not re-fetch when re-checked within the 30s debounce window", async () => {
    localStorage.setItem(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({ checkedAt: Date.now() - 5_000, state: "current", version: APP_VERSION }),
    );
    const { check } = await import("@tauri-apps/plugin-updater");
    const checkSpy = check as ReturnType<typeof vi.fn>;
    checkSpy.mockClear();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    expect(checkSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setState).toHaveBeenCalledWith("current");
  });

  it("re-checks a cached available update so Install retains the native update handle", async () => {
    localStorage.setItem(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({
        checkedAt: Date.now() - 5_000,
        state: "available",
        tier: "patch",
        version: "2.0.0",
      }),
    );
    const { check } = await import("@tauri-apps/plugin-updater");
    const downloadAndInstall = vi.fn(async () => {});
    const checkSpy = check as ReturnType<typeof vi.fn>;
    checkSpy.mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
      downloadAndInstall,
    });

    await checkForUpdate(null, vi.fn(), vi.fn());
    await installPendingUpdate(null, vi.fn());

    expect(checkSpy).toHaveBeenCalledOnce();
    expect(downloadAndInstall).toHaveBeenCalledOnce();
  });

  it("does not surface a cached available state when re-checking cannot restore its native handle", async () => {
    localStorage.setItem(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({
        checkedAt: Date.now() - 60_000,
        state: "available",
        tier: "patch",
        version: "2.0.0",
      }),
    );
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));
    const setState = vi.fn();

    await checkForUpdate(null, vi.fn(), setState);

    expect(setState).not.toHaveBeenCalledWith("available");
    expect(setState).toHaveBeenCalledWith("failed");
  });
});
