// POST https://viewright.cc/api/checkout/intent
// Thin proxy: the checkout PAGE is on viewright.cc; RightApps (the Hetzner-deployed fork of SellRight)
// is the payment BACKEND that owns the Stripe account. This asks the RightApps backend to create a
// Stripe PaymentIntent for a ViewRight founder license and returns the clientSecret + publishable key
// for the Stripe Payment Element to render against. On a paid order, the RightApps Stripe webhook calls
// /api/licenses/issue to mint + email the key.
//
// If SELLRIGHT_INTENT_URL is absent or unusable, this fails CLOSED to a reservation (no fake payment).
// (SELLRIGHT_INTENT_URL and SELLRIGHT_API_KEY are the env-var names for the RightApps backend endpoint.)
//
// Request:  { plan: "personal" | "household", email, name? }
// Response: { ok:true, clientSecret, publishableKey, paymentIntentId }  (live)
//        |  { ok:true, mode:"reserved" }                                (not yet configured)
//
// SUPERSEDED: checkout now lives at store.viewright.cc (RightApps-hosted). This worker is kept
// deployed only until legacy-client traffic to /api/checkout/intent drops to zero; every response
// carries `X-VR-Endpoint: superseded-by-rightapps` so a future debugger isn't misled into thinking
// this is the canonical checkout path. Decommissioning it entirely is a separate, Adrian-gated step.

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";
import { jsonWithCors, noContentWithCors } from "../../_lib/responses";

interface Env {
  LICENSES: KVNamespace;
  SELLRIGHT_INTENT_URL?: string; // SellRight create-payment-intent endpoint
  SELLRIGHT_API_KEY?: string; // shared secret with SellRight
}

// Locked pricing (docs/GO-TO-MARKET.md: Personal $39 one-time / founder $29 / 3 devices;
// Household $59 one-time / founder $39 / 5 devices — verified 2026-07-04).
const PLANS: Record<string, { seats: number; founder: number; price: number }> = {
  personal: { seats: 3, founder: 29, price: 39 },
  household: { seats: 5, founder: 39, price: 59 },
};

const METHODS = "POST, OPTIONS";
const DEPRECATION_HEADERS = { "X-VR-Endpoint": "superseded-by-rightapps" };

function withDeprecationHeader(response: Response): Response {
  response.headers.set("X-VR-Endpoint", DEPRECATION_HEADERS["X-VR-Endpoint"]);
  return response;
}

const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.trim().length <= 254;

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  withDeprecationHeader(noContentWithCors(request.headers.get("Origin"), METHODS));

export const onRequestPost: PagesFunction<Env> = async (context) =>
  withDeprecationHeader(await handleCheckoutIntent(context));

const handleCheckoutIntent: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  const ip = clientIp(request);

  if (!(await hitRateLimit(env.LICENSES, "checkout:ip", ip, 40)).ok) {
    return jsonWithCors({ ok: false, error: "rate_limited" }, 429, origin, METHODS);
  }

  let body: { plan?: string; email?: string; name?: string };
  try {
    body = await request.json();
  } catch {
    return jsonWithCors({ ok: false, error: "malformed request" }, 400, origin, METHODS);
  }
  const plan = String(body.plan || "").toLowerCase();
  if (!PLANS[plan]) return jsonWithCors({ ok: false, error: "unknown plan" }, 400, origin, METHODS);
  if (!isEmail(body.email))
    return jsonWithCors({ ok: false, error: "invalid email" }, 400, origin, METHODS);
  const email = body.email.trim().toLowerCase();
  if (!(await hitRateLimit(env.LICENSES, "checkout:email", email, 5)).ok) {
    return jsonWithCors({ ok: false, error: "rate_limited" }, 429, origin, METHODS);
  }
  const name = typeof body.name === "string" ? body.name.slice(0, 120) : undefined;
  const spec = PLANS[plan];

  // Live path — RightApps backend creates the PaymentIntent (server owns the amount).
  if (env.SELLRIGHT_INTENT_URL) {
    try {
      const res = await fetch(env.SELLRIGHT_INTENT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(env.SELLRIGHT_API_KEY ? { Authorization: `Bearer ${env.SELLRIGHT_API_KEY}` } : {}),
        },
        body: JSON.stringify({
          app: "viewright",
          plan,
          email,
          name,
          seats: spec.seats,
          amount: spec.founder, // founders price, in dollars; SellRight converts to the smallest unit
          currency: "USD",
          founder: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          clientSecret?: string;
          publishableKey?: string;
          paymentIntentId?: string;
        };
        if (data.clientSecret && data.publishableKey) {
          return jsonWithCors(
            {
              ok: true,
              clientSecret: data.clientSecret,
              publishableKey: data.publishableKey,
              paymentIntentId: data.paymentIntentId,
            },
            200,
            origin,
            METHODS,
          );
        }
      }
      // RightApps backend didn't return a usable intent → fall through to reservation
    } catch {
      // network error → fall through to reservation
    }
  }

  // Fail-closed reservation — capture founder intent; no fake payment shown.
  await env.LICENSES.put(
    `reserve:${email}`,
    JSON.stringify({
      email,
      plan,
      seats: spec.seats,
      founderPrice: spec.founder,
      reservedAt: new Date().toISOString(),
    }),
  );
  return jsonWithCors({ ok: true, mode: "reserved" }, 200, origin, METHODS);
};
