import { describe, expect, it } from "vitest";
import { clientIp, hitRateLimit } from "./rateLimit";
import { FakeKv } from "../test/fakeKv";

describe("rate-limit helper", () => {
  it("does not copy sensitive subjects into KV key names", async () => {
    const kv = new FakeKv();

    await hitRateLimit(kv, "activate:key", "VR-SENSITIVE-KEY", 10, 60_000, 1_000);

    const [key] = [...kv.store.keys()];
    expect(key).toMatch(/^rate:activate:key:[a-f0-9]{64}$/);
    expect(key).not.toContain("VR-SENSITIVE-KEY");
  });

  it("ignores spoofable X-Forwarded-For and trusts only Cloudflare's client IP", () => {
    expect(
      clientIp(new Request("https://viewright.app", { headers: { "X-Forwarded-For": "1.2.3.4" } })),
    ).toBe("unknown");
    expect(
      clientIp(
        new Request("https://viewright.app", {
          headers: { "CF-Connecting-IP": "203.0.113.7", "X-Forwarded-For": "1.2.3.4" },
        }),
      ),
    ).toBe("203.0.113.7");
  });
});
