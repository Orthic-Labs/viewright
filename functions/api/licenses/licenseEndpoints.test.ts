import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestGet as latestRelease } from "../../releases/latest.json";
import { FakeKv } from "../../test/fakeKv";
import { onRequestPost as activateLicense } from "./activate";
import { onRequestPost as deactivateLicense } from "./deactivate";

// Phase 3 (2026-06-20): the license endpoints are thin proxies to the unified
// RightApps backend; KV is rate-limit state only. We mock the upstream fetch and
// assert the proxy forwards correctly and maps the backend responses to the
// contract the ViewRight app expects.

type Env = { LICENSES: FakeKv; RIGHTAPPS_API_URL?: string };
const API = "https://api.test";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("license endpoints proxy to the unified RightApps backend", () => {
  it("activate passes the backend's active response through unchanged", async () => {
    const kv = new FakeKv();
    const fetchFn = mockFetch(200, { ok: true, status: "active", activationToken: "sr_act_x", licenseId: "lic_1", updatesUntil: null });
    const res = await activateLicense({
      request: new Request("https://viewright.cc/api/licenses/activate", { method: "POST", body: JSON.stringify({ app: "viewright", deviceId: "d1", licenseKey: "VR-XXXX" }) }),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof activateLicense>[0]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: true, status: "active", activationToken: "sr_act_x" });
    expect(fetchFn).toHaveBeenCalledWith(`${API}/api/licenses/activate`, expect.objectContaining({ method: "POST" }));
  });

  it("activate maps a backend not-found/seat-limit into the 200 + invalid contract", async () => {
    const kv = new FakeKv();
    mockFetch(404, { ok: false, status: "not_found", message: "License not found or inactive" });
    const res = await activateLicense({
      request: new Request("https://viewright.cc/api/licenses/activate", { method: "POST", body: JSON.stringify({ app: "viewright", deviceId: "d1", licenseKey: "VR-UNKNOWN" }) }),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof activateLicense>[0]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: false, status: "invalid", message: "License not found or inactive" });
  });

  it("activation rate limiting preserves the 200 + invalid-status contract", async () => {
    const kv = new FakeKv();
    mockFetch(200, { ok: true, status: "active" }); // backend would succeed; rate-limit must trip first
    const body = JSON.stringify({ app: "viewright", deviceId: "device-1", licenseKey: "VR-TOO-MANY" });
    const request = () =>
      new Request("https://viewright.cc/api/licenses/activate", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.22" },
        body,
      });

    let last: Response | null = null;
    for (let i = 0; i < 31; i++) {
      last = await activateLicense({ request: request(), env: { LICENSES: kv, RIGHTAPPS_API_URL: API } } as Parameters<typeof activateLicense>[0]);
    }

    expect(last?.status).toBe(200);
    await expect(last?.json()).resolves.toMatchObject({
      ok: false,
      status: "invalid",
      message: expect.stringMatching(/too many activation/i),
    });
  });

  it("deactivate proxies the token to the backend and returns ok idempotently", async () => {
    const kv = new FakeKv();
    const fetchFn = mockFetch(200, { ok: true });
    const res = await deactivateLicense({
      request: new Request("https://viewright.cc/api/licenses/deactivate", { method: "POST", body: JSON.stringify({ activationToken: "sr_act_x" }) }),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof deactivateLicense>[0]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: true });
    expect(fetchFn).toHaveBeenCalledWith(`${API}/api/licenses/deactivate`, expect.objectContaining({ method: "POST" }));
  });

  it("releases returns 204 with no Authorization (free channel) without calling the backend", async () => {
    const kv = new FakeKv();
    const fetchFn = mockFetch(200, { version: "0.2.0" });
    const res = await latestRelease({
      request: new Request("https://viewright.cc/releases/latest.json"),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof latestRelease>[0]);
    expect(res.status).toBe(204);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("releases maps a backend 403 (expired window) to 403", async () => {
    const kv = new FakeKv();
    mockFetch(403, { ok: false, message: "Updates expired" });
    const res = await latestRelease({
      request: new Request("https://viewright.cc/releases/latest.json", { headers: { Authorization: "Bearer sr_act_expired" } }),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof latestRelease>[0]);
    expect(res.status).toBe(403);
  });

  it("releases maps a backend 404 (no published release) to 204 no-update", async () => {
    const kv = new FakeKv();
    mockFetch(404, { ok: false, message: "No release available" });
    const res = await latestRelease({
      request: new Request("https://viewright.cc/releases/latest.json", { headers: { Authorization: "Bearer sr_act_valid" } }),
      env: { LICENSES: kv, RIGHTAPPS_API_URL: API },
    } as Parameters<typeof latestRelease>[0]);
    expect(res.status).toBe(204);
  });
});
