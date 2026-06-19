// POST https://viewright.cc/api/licenses/issue
// Server-to-server: RightApps (the Hetzner-deployed checkout backend, built on SellRight) calls
// this on a successful purchase or founders preorder to mint a license key into the LICENSES KV.
// The key is returned so RightApps can email it to the buyer.
//
// Auth: Authorization: Bearer <LICENSE_ISSUE_SECRET> — a shared secret set on BOTH the Pages
// project (wrangler pages secret put LICENSE_ISSUE_SECRET) and in SellRight. Fails CLOSED:
// if the secret is unset on the server, every call is rejected.
//
// Request:  { tier: "personal" | "household", email?: string, orderId?: string,
//             updatesUntil?: string (ISO; omit = lifetime), key?: string (override) }
// Response: { ok: true, key, licenseId, tier, seats, updatesUntil }

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";

interface Env {
  LICENSES: KVNamespace;
  LICENSE_ISSUE_SECRET?: string;
}

const SEATS: Record<string, number> = { personal: 2, household: 5 };
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I — hand-typable

function rand(len: number): Uint8Array {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return b;
}
function group(n: number): string {
  const b = rand(n);
  let out = "";
  for (let i = 0; i < n; i++) out += ALPHABET[b[i] % ALPHABET.length];
  return out;
}
function genKey(): string {
  return `VR-${group(4)}-${group(4)}-${group(4)}`;
}
function hex(n: number): string {
  return Array.from(rand(n))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  if (va.length !== vb.length) return false;
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = clientIp(request);
  if (!(await hitRateLimit(env.LICENSES, "issue:ip", ip, 30)).ok) {
    return Response.json({ ok: false, status: "invalid", message: "Too many requests. Try again shortly." }, { status: 200 });
  }

  const secret = env.LICENSE_ISSUE_SECRET;
  const provided = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "")?.[1]?.trim();
  if (!secret || !provided || !(await timingSafeEqual(provided, secret))) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: { tier?: string; email?: string; orderId?: string; updatesUntil?: string; key?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "malformed request" }, { status: 400 });
  }

  const tier = String(body.tier || "").toLowerCase();
  if (!SEATS[tier]) {
    return Response.json({ ok: false, error: "unknown tier — use personal | household" }, { status: 400 });
  }

  const key = typeof body.key === "string" && body.key ? body.key.toUpperCase() : genKey();
  // Refuse to clobber an existing key (idempotency / accidental reuse guard).
  if (await env.LICENSES.get(`key:${key}`)) {
    return Response.json({ ok: false, error: "key already exists" }, { status: 409 });
  }

  const record = {
    licenseId: `lic_${hex(8)}`,
    tier,
    seats: SEATS[tier],
    updatesUntil: typeof body.updatesUntil === "string" ? body.updatesUntil : null, // null = lifetime
    email: typeof body.email === "string" ? body.email : undefined,
    orderId: typeof body.orderId === "string" ? body.orderId : undefined, // RightApps order ref
    createdAt: new Date().toISOString(),
    revoked: false,
    devices: [],
  };

  await env.LICENSES.put(`key:${key}`, JSON.stringify(record));

  return Response.json(
    { ok: true, key, licenseId: record.licenseId, tier, seats: record.seats, updatesUntil: record.updatesUntil },
    { status: 200 },
  );
};
