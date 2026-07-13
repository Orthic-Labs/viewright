// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock secure-storage bridge so the module loads without Tauri
vi.mock("./tauriBridge", () => ({
  deleteSecureValue: vi.fn(async () => false),
  getSecureValue: vi.fn(async () => null),
  openExternal: vi.fn(async () => {}),
  setSecureValue: vi.fn(async () => false),
}));

// Mock Tauri plugins (not available in jsdom) — make check() throw so checkForUpdate
// falls through to the GitHub fallback, and import resolves cleanly.
vi.mock("@tauri-apps/plugin-updater", () => ({
  check: vi.fn(async () => {
    throw new Error("not in tauri");
  }),
}));
vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: vi.fn(async () => {}),
}));

import {
  APP_VERSION,
  LICENSE_ACTIVATE_URL,
  UPDATE_CHECK_CACHE_KEY,
  type StoredUpdateLicense,
  activateUpdateLicense,
  checkForBackgroundUpdate,
  deviceId,
  checkForUpdate,
  installPendingUpdate,
  updateArtifactHeaders,
} from "./updateLicense";

// The update-check cache (vr.updateCheck.v1) persists across checkForUpdate() calls within the
// 30s debounce window by design (V-A). Clear it around every test so cache writes from one test
// never short-circuit the next.
beforeEach(() => localStorage.removeItem(UPDATE_CHECK_CACHE_KEY));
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

  it("returns the same value on subsequent calls (cached in localStorage)", () => {
    const first = deviceId();
    const second = deviceId();
    expect(first).toBe(second);
  });
});

describe("isNewerVersion (via checkForUpdate GitHub fallback)", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    const { openExternal } = await import("./tauriBridge");
    (openExternal as ReturnType<typeof vi.fn>).mockClear();
  });

  it("does NOT open external URL when candidate equals current version", async () => {
    const { openExternal } = await import("./tauriBridge");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: APP_VERSION, html_url: "https://github.com/r" }),
    } as Response);

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    // Same version → not newer → state "current", no external open
    expect(setState).toHaveBeenCalledWith("current");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("detects a newer semver candidate (v-prefix stripped)", async () => {
    const { openExternal } = await import("./tauriBridge");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: "v0.2.0", html_url: "https://github.com/r" }),
    } as Response);

    const setLatest = vi.fn();
    const setState = vi.fn();
    await checkForUpdate(null, setLatest, setState);

    // 0.2.0 > 0.1.0 → available + setLatestVersion called, but the browser waits for explicit user action
    expect(setLatest).toHaveBeenCalledWith("v0.2.0");
    expect(setState).toHaveBeenCalledWith("available-external");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("detects an older candidate as not-newer (no URL opened, state=current)", async () => {
    const { openExternal } = await import("./tauriBridge");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: "v0.0.9", html_url: "https://github.com/r" }),
    } as Response);

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    expect(setState).toHaveBeenCalledWith("current");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("treats pre-release 0.2.0-beta.1 as newer than 0.1.0", async () => {
    const { openExternal } = await import("./tauriBridge");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: "v0.2.0-beta.1", html_url: "https://github.com/r" }),
    } as Response);

    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);

    // 0.2 > 0.1 → newer regardless of pre-release suffix, but still no auto-open
    expect(setState).toHaveBeenCalledWith("available-external");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("treats updater 429 errors as transient and falls back to the public release check", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("429 too many update checks"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: APP_VERSION, html_url: "https://github.com/r" }),
    } as Response);

    const setState = vi.fn();
    await checkForUpdate(activeLicense(), vi.fn(), setState);

    expect(setState).toHaveBeenCalledWith("current");
    expect(setState).not.toHaveBeenCalledWith("license-required");
  });

  it("flags license-required from a 403 manifest probe, not just from error-text matching", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    // Updater rejects with an opaque message containing NO status code — the old error-text sniff would
    // miss it and fall through to the public-release fallback. The direct manifest probe (403) catches it.
    (check as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("update check failed"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 403 } as Response);

    const setState = vi.fn();
    await checkForUpdate(activeLicense(), vi.fn(), setState);

    expect(setState).toHaveBeenCalledWith("license-required");
  });

  it("opens the cached manual-download URL only after explicit user action", async () => {
    const { openExternal } = await import("./tauriBridge");
    const { openPendingExternalUpdate } = await import("./updateLicense");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: "v0.2.0", html_url: "https://github.com/r" }),
    } as Response);

    await checkForUpdate(null, vi.fn(), vi.fn());
    expect(openExternal).not.toHaveBeenCalled();

    await openPendingExternalUpdate();
    expect(openExternal).toHaveBeenCalledWith("https://github.com/r");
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
    const ct = (capturedInit?.headers as Record<string, string>)["Content-Type"];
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

  it("sets license-required immediately when license is present but status: invalid", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const setState = vi.fn();
    await checkForUpdate(inactiveLicense("invalid"), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("license-required");
    expect(setState).not.toHaveBeenCalledWith("checking");
    // Network must NOT be hit for the updater check path
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sets license-required for status: failed without hitting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const setState = vi.fn();
    await checkForUpdate(inactiveLicense("failed"), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("license-required");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sets license-required for status: none without hitting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const setState = vi.fn();
    await checkForUpdate(inactiveLicense("none"), vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("license-required");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("proceeds past license-required when license is null (no license at all)", async () => {
    // null license → no license record → normal check flow (will fall to GitHub fallback)
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response);
    const setState = vi.fn();
    await checkForUpdate(null, vi.fn(), setState);
    expect(setState).toHaveBeenCalledWith("checking");
    expect(setState).not.toHaveBeenCalledWith("license-required");
  });
});

describe("licenseHeaders via checkForBackgroundUpdate (FIX 3)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses the exact updater manifest tier without a second network probe", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      version: "2.0.0",
      rawJson: { tier: "patch" },
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(checkForBackgroundUpdate(null)).resolves.toEqual({ version: "2.0.0", tier: "patch" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends Authorization: Bearer <activationToken> for active license; no X-ViewRight-License", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null; // no update available
      },
    );

    await checkForBackgroundUpdate(activeLicense());

    const headers = capturedHeaders as Record<string, string> | undefined;
    expect(headers?.Authorization).toBe("Bearer tok_abc");
    expect(headers?.["X-ViewRight-Device"]).toBe("dev-1");
    // FIX 3: redundant header must be absent
    expect(headers?.["X-ViewRight-License"]).toBeUndefined();
  });

  it("sends no Authorization when license is active but activationToken is absent", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null;
      },
    );

    const noToken = { ...activeLicense(), activationToken: undefined };
    await checkForBackgroundUpdate(noToken);

    const headers = capturedHeaders as Record<string, string> | undefined;
    // No token → no headers passed at all (opts is undefined)
    expect(headers?.Authorization).toBeUndefined();
  });

  it("sends no Authorization when license has only a raw key (status: none)", async () => {
    const { check } = await import("@tauri-apps/plugin-updater");
    let capturedHeaders: HeadersInit | undefined;
    (check as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (opts?: { headers?: HeadersInit }) => {
        capturedHeaders = opts?.headers;
        return null;
      },
    );

    // FIX 3: raw key must NEVER flow as Bearer on update checks
    const keyOnly: StoredUpdateLicense = {
      deviceId: "dev-2",
      key: "VR-RAW-KEY",
      status: "none",
      message: "",
    };
    await checkForBackgroundUpdate(keyOnly);

    const headers = capturedHeaders as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
  });
});

describe("artifact authorization", () => {
  it("installs public patches without forwarding manifest credentials", () => {
    expect(updateArtifactHeaders("patch", activeLicense())).toBeUndefined();
  });

  it("uses the signed entitlement, never the activation token, for paid artifacts", () => {
    expect(updateArtifactHeaders("update", activeLicense())).toEqual({
      Authorization: "Bearer signed_pro_abc",
    });
  });

  it("fails closed when a paid update has no signed entitlement", () => {
    expect(() => updateArtifactHeaders("update", { ...activeLicense(), signedToken: undefined })).toThrow(
      "signed Pro entitlement",
    );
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
      deleteSecureValue: vi.fn(async () => false),
      getSecureValue: vi.fn(async () => new Promise((resolve) => {
        setTimeout(() => resolve({ id: "keyring-device-id" }), 20);
      })),
      openExternal: vi.fn(async () => {}),
      setSecureValue: vi.fn(async () => false),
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

  it("falls back to the local device id if the keyring reconcile does not resolve within the timeout", async () => {
    vi.resetModules();
    vi.doMock("./tauriBridge", () => ({
      deleteSecureValue: vi.fn(async () => false),
      // Never resolves within the test's timeout window — simulates an unavailable secure store.
      getSecureValue: vi.fn(() => new Promise(() => {})),
      openExternal: vi.fn(async () => {}),
      setSecureValue: vi.fn(async () => false),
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

    await mod.activateUpdateLicense("VR-TIMEOUT-PATH");

    // Falls back to the sync local id (a generated UUID) rather than hanging forever.
    expect(typeof capturedBody?.deviceId).toBe("string");
    expect(capturedBody?.deviceId).not.toBe("keyring-device-id");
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
    // GitHub fallback also fails (network down) and manifest probe is inconclusive.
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
});
