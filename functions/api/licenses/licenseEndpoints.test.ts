import { describe, expect, it } from "vitest";
import { onRequestGet as latestRelease } from "../../releases/latest.json";
import { FakeKv } from "../../test/fakeKv";
import { onRequestPost as activateLicense } from "./activate";
import { onRequestPost as deactivateLicense } from "./deactivate";

function pagesContext(request: Request, env: { LICENSES: FakeKv }) {
  return { request, env } as Parameters<typeof latestRelease>[0];
}

describe("license endpoint consistency", () => {
  it("deactivate removes the token so the next update check is unauthorized", async () => {
    const kv = new FakeKv();
    await kv.put(
      "key:VR-TEST-KEY",
      JSON.stringify({
        licenseId: "lic_123",
        tier: "personal",
        seats: 2,
        updatesUntil: null,
        createdAt: "2026-06-17T00:00:00.000Z",
        revoked: false,
        devices: [{ deviceId: "device-1", activationToken: "tok_123", activatedAt: "2026-06-17T00:00:00.000Z", lastVersion: "0.1.0" }],
      }),
    );
    await kv.put("token:tok_123", JSON.stringify({ key: "VR-TEST-KEY", licenseId: "lic_123", deviceId: "device-1" }));
    await kv.put("release:latest", JSON.stringify({ version: "0.2.0" }));

    const before = await latestRelease(
      pagesContext(new Request("https://viewright.cc/releases/latest.json", { headers: { Authorization: "Bearer tok_123" } }), { LICENSES: kv }),
    );
    expect(before.status).toBe(200);

    const deactivate = await deactivateLicense(
      { request: new Request("https://viewright.cc/api/licenses/deactivate", { method: "POST", body: JSON.stringify({ activationToken: "tok_123" }) }), env: { LICENSES: kv } } as Parameters<typeof deactivateLicense>[0],
    );
    expect(deactivate.status).toBe(200);

    const after = await latestRelease(
      pagesContext(new Request("https://viewright.cc/releases/latest.json", { headers: { Authorization: "Bearer tok_123" } }), { LICENSES: kv }),
    );
    expect(after.status).toBe(401);

    const record = JSON.parse((await kv.get("key:VR-TEST-KEY")) ?? "{}") as { devices?: Array<{ deviceId: string }> };
    expect(record.devices ?? []).toEqual([]);
    expect(await kv.get("token:tok_123")).toBeNull();
  });

  it("expired update windows stay forbidden even with a valid token record", async () => {
    const kv = new FakeKv();
    await kv.put(
      "key:VR-EXPIRED",
      JSON.stringify({
        licenseId: "lic_expired",
        tier: "personal",
        seats: 2,
        updatesUntil: "2026-01-01T00:00:00.000Z",
        createdAt: "2025-01-01T00:00:00.000Z",
        revoked: false,
        devices: [{ deviceId: "device-1", activationToken: "tok_expired", activatedAt: "2025-01-01T00:00:00.000Z", lastVersion: "0.1.0" }],
      }),
    );
    await kv.put("token:tok_expired", JSON.stringify({ key: "VR-EXPIRED", licenseId: "lic_expired", deviceId: "device-1" }));
    await kv.put("release:latest", JSON.stringify({ version: "0.2.0" }));

    const response = await latestRelease(
      pagesContext(new Request("https://viewright.cc/releases/latest.json", { headers: { Authorization: "Bearer tok_expired" } }), { LICENSES: kv }),
    );
    expect(response.status).toBe(403);
  });

  it("activation rate limiting preserves the 200 + invalid-status contract", async () => {
    const kv = new FakeKv();
    const body = JSON.stringify({ app: "viewright", deviceId: "device-1", licenseKey: "VR-TOO-MANY" });
    const request = () =>
      new Request("https://viewright.cc/api/licenses/activate", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.22" },
        body,
      });

    let last: Response | null = null;
    for (let i = 0; i < 31; i++) {
      last = await activateLicense({ request: request(), env: { LICENSES: kv } } as Parameters<typeof activateLicense>[0]);
    }

    expect(last?.status).toBe(200);
    await expect(last?.json()).resolves.toMatchObject({
      ok: false,
      status: "invalid",
      message: expect.stringMatching(/too many activation/i),
    });
  });
});
