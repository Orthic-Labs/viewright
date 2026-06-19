// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock secure-storage bridge so the module loads without Tauri
vi.mock("./bridge", () => ({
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
  type StoredUpdateLicense,
  activateUpdateLicense,
  checkForBackgroundUpdate,
  deviceId,
  checkForUpdate,
} from "./updateLicense";

// ─── helpers ─────────────────────────────────────────────────────────────────

function activeLicense(): StoredUpdateLicense {
  return {
    activatedAt: "2026-01-01T00:00:00Z",
    activationToken: "tok_abc",
    deviceId: "dev-1",
    key: undefined,
    licenseId: "lic_1",
    message: "OK",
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

// ─── deviceId ────────────────────────────────────────────────────────────────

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

// ─── isNewerVersion — exercised via GitHub fallback in checkForUpdate ────────

describe("isNewerVersion (via checkForUpdate GitHub fallback)", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    const { openExternal } = await import("./bridge");
    (openExternal as ReturnType<typeof vi.fn>).mockClear();
  });

  it("does NOT open external URL when candidate equals current version", async () => {
    const { openExternal } = await import("./bridge");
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
    const { openExternal } = await import("./bridge");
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
    const { openExternal } = await import("./bridge");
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
    const { openExternal } = await import("./bridge");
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
    const { openExternal } = await import("./bridge");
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

// ─── activateUpdateLicense ───────────────────────────────────────────────────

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

// ─── checkForUpdate — license-required state (FIX 5) ────────────────────────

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

// ─── licenseHeaders (FIX 3) — via checkForBackgroundUpdate ───────────────────

describe("licenseHeaders via checkForBackgroundUpdate (FIX 3)", () => {
  afterEach(() => vi.restoreAllMocks());

  // Mock the Tauri updater `check` to succeed with no update so we can observe headers
  async function mockTauriCheckWithHeaders(
    license: StoredUpdateLicense | null,
    tauriResponse: { version: string } | null,
  ) {
    const { check } = await import("@tauri-apps/plugin-updater");
    (check as ReturnType<typeof vi.fn>).mockResolvedValueOnce(tauriResponse);

    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: url as string, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({ tag_name: "v0.1.0", html_url: "" }),
      } as Response;
    });

    await checkForBackgroundUpdate(license);
    return calls;
  }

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
    expect(headers?.["Authorization"]).toBe("Bearer tok_abc");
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
    expect(headers?.["Authorization"]).toBeUndefined();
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
    expect(headers?.["Authorization"]).toBeUndefined();
  });
});
