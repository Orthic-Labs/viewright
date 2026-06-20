// POST https://viewright.cc/api/licenses/activate
// THIN PROXY (Phase 3, 2026-06-20). The licensing AUTHORITY is the unified
// RightApps backend (rightapps-api). This Cloudflare Function keeps only the edge
// concerns — CORS + rate-limiting — and forwards activation to the backend; KV is
// no longer a license store. The legacy KV activation path is retired.
//
// Request:  { app: "viewright", deviceId: string, licenseKey: string, version?: string }
// Response (unchanged contract — always HTTP 200 unless OPTIONS):
//   active:  { ok: true, status: "active", activationToken, licenseId, updatesUntil, ... }
//   else:    { ok: false, status: "invalid", message }
// The client (src/state/updateLicense.ts) treats status === "active" as the sole
// success signal, so the backend's HTTP-status responses (404 not-found / 409 seat
// limit) are mapped to 200 + status:"invalid" with the backend's message.

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";
import { jsonWithCors, noContentWithCors } from "../../_lib/responses";

interface Env {
  LICENSES: KVNamespace; // rate-limit counters only
  RIGHTAPPS_API_URL?: string; // unified backend base, e.g. https://api.spoares.com
}

const METHODS = "POST, OPTIONS";
const DEFAULT_API = "https://api.spoares.com";

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  noContentWithCors(request.headers.get("Origin"), METHODS);

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  const ip = clientIp(request);

  if (!(await hitRateLimit(env.LICENSES, "activate:ip", ip, 30)).ok) {
    return jsonWithCors({ ok: false, status: "invalid", message: "Too many activation attempts. Try again shortly." }, 200, origin, METHODS);
  }

  let body: { app?: string; deviceId?: string; licenseKey?: string; version?: string };
  try {
    body = await request.json();
  } catch {
    return jsonWithCors({ ok: false, status: "invalid", message: "Malformed request." }, 200, origin, METHODS);
  }
  if (body.app !== "viewright") {
    return jsonWithCors({ ok: false, status: "invalid", message: "Unknown app." }, 200, origin, METHODS);
  }
  if (typeof body.deviceId !== "string" || !body.deviceId || typeof body.licenseKey !== "string" || !body.licenseKey) {
    return jsonWithCors({ ok: false, status: "invalid", message: "Missing device or license key." }, 200, origin, METHODS);
  }

  const base = env.RIGHTAPPS_API_URL || DEFAULT_API;
  let upstream: Response;
  try {
    upstream = await fetch(`${base}/api/licenses/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return jsonWithCors({ ok: false, status: "failed", message: "Activation server unreachable." }, 200, origin, METHODS);
  }

  const data = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
  // Active passes straight through (the backend already returns the app's contract).
  if (upstream.status === 200 && data.status === "active") {
    return jsonWithCors(data, 200, origin, METHODS);
  }
  // Map the backend's not-found (404) / seat-limit (409) into the 200 + invalid
  // contract the client expects (a raw 404 would be misread as "server not live").
  const message =
    typeof data.message === "string" ? data.message
      : upstream.status === 409 ? "This license is already active on the maximum number of devices."
      : "License key was not accepted.";
  return jsonWithCors({ ok: false, status: "invalid", message }, 200, origin, METHODS);
};
