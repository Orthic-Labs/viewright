import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeKv } from "../../test/fakeKv";
import { onRequestOptions as checkoutOptions, onRequestPost as checkoutIntent } from "./intent";

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://viewright.cc/api/checkout/intent", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function pagesContext(
  body: unknown,
  env: { LICENSES: FakeKv; SELLRIGHT_INTENT_URL?: string; SELLRIGHT_API_KEY?: string },
  headers: Record<string, string> = {},
) {
  return { request: request(body, headers), env } as Parameters<typeof checkoutIntent>[0];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("checkout intent endpoint", () => {
  it("answers checkout preflight with the shared CORS contract", async () => {
    const response = await checkoutOptions({
      request: new Request("https://viewright.cc/api/checkout/intent", {
        method: "OPTIONS",
        headers: { Origin: "https://viewright.cc" },
      }),
      env: { LICENSES: new FakeKv() },
    } as Parameters<typeof checkoutOptions>[0]);

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://viewright.cc");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");
    expect(response.headers.get("X-VR-Endpoint")).toBe("superseded-by-rightapps");
  });

  it("proxies live checkout to SellRight with server-owned founder pricing", async () => {
    const kv = new FakeKv();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          clientSecret: "pi_secret_123",
          paymentIntentId: "pi_123",
          publishableKey: "pk_live_123",
        }),
        { status: 200 },
      ),
    );

    const response = await checkoutIntent(
      pagesContext(
        { amount: 1, email: " BUYER@EXAMPLE.COM ", name: "Buyer", plan: "personal" },
        {
          LICENSES: kv,
          SELLRIGHT_API_KEY: "sellright_secret",
          SELLRIGHT_INTENT_URL: "https://rightapps.example/sellright/viewright/intent",
        },
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-VR-Endpoint")).toBe("superseded-by-rightapps");
    await expect(response.json()).resolves.toEqual({
      clientSecret: "pi_secret_123",
      ok: true,
      paymentIntentId: "pi_123",
      publishableKey: "pk_live_123",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://rightapps.example/sellright/viewright/intent",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer sellright_secret" }),
        method: "POST",
      }),
    );
    const proxiedInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const proxiedBody = JSON.parse(String(proxiedInit?.body));
    expect(proxiedBody).toMatchObject({
      amount: 29,
      app: "viewright",
      currency: "USD",
      email: "buyer@example.com",
      founder: true,
      name: "Buyer",
      plan: "personal",
      seats: 3,
    });
    expect([...kv.store.keys()].some((key) => key.startsWith("reserve:"))).toBe(false);
  });

  it("falls closed to a founder reservation when the SellRight env is absent", async () => {
    const kv = new FakeKv();

    const response = await checkoutIntent(
      pagesContext({ email: "buyer@example.com", plan: "household" }, { LICENSES: kv }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ mode: "reserved", ok: true });
    const reservation = JSON.parse((await kv.get("reserve:buyer@example.com")) ?? "{}");
    expect(reservation).toMatchObject({
      email: "buyer@example.com",
      founderPrice: 39,
      plan: "household",
      seats: 5,
    });
    expect(reservation.reservedAt).toEqual(expect.any(String));
  });

  it("falls closed to a reservation when SellRight returns an unusable intent", async () => {
    const kv = new FakeKv();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const response = await checkoutIntent(
      pagesContext(
        { email: "buyer@example.com", plan: "personal" },
        {
          LICENSES: kv,
          SELLRIGHT_INTENT_URL: "https://rightapps.example/sellright/viewright/intent",
        },
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ mode: "reserved", ok: true });
    expect(await kv.get("reserve:buyer@example.com")).not.toBeNull();
  });

  it("rate-limits repeated checkout attempts before touching SellRight again", async () => {
    const kv = new FakeKv();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          clientSecret: "pi_secret_123",
          publishableKey: "pk_live_123",
        }),
        { status: 200 },
      ),
    );

    let last: Response | null = null;
    for (let i = 0; i < 6; i++) {
      last = await checkoutIntent(
        pagesContext(
          { email: "buyer@example.com", plan: "personal" },
          {
            LICENSES: kv,
            SELLRIGHT_INTENT_URL: "https://rightapps.example/sellright/viewright/intent",
          },
          { "CF-Connecting-IP": "203.0.113.9" },
        ),
      );
    }

    expect(last?.status).toBe(429);
    await expect(last?.json()).resolves.toEqual({ ok: false, error: "rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("rejects malformed checkout requests before touching SellRight or reservations", async () => {
    const kv = new FakeKv();
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const response = await checkoutIntent(
      pagesContext(
        { email: "buyer@example.com", plan: "enterprise" },
        {
          LICENSES: kv,
          SELLRIGHT_INTENT_URL: "https://rightapps.example/sellright/viewright/intent",
        },
      ),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, error: "unknown plan" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect([...kv.store.keys()].some((key) => key.startsWith("reserve:"))).toBe(false);
  });
});
