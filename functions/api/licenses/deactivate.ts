// POST https://viewright.cc/api/licenses/deactivate
// THIN PROXY (Phase 3, 2026-06-20) → unified RightApps backend. Frees a device
// seat so the user can move their license to a new machine. KV is rate-limit only.
// Request:  { activationToken: string }
// Response: { ok: true }   (idempotent — unknown/already-removed tokens still return ok)

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";
import { jsonWithCors, noContentWithCors } from "../../_lib/responses";

interface Env {
  LICENSES: KVNamespace; // rate-limit counters only
  RIGHTAPPS_API_URL?: string;
}

const METHODS = "POST, OPTIONS";
const DEFAULT_API = "https://api.spoares.com";

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  noContentWithCors(request.headers.get("Origin"), METHODS);

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  const ip = clientIp(request);

  if (!(await hitRateLimit(env.LICENSES, "deactivate:ip", ip, 20)).ok) {
    return jsonWithCors({ ok: false, message: "Too many deactivation attempts. Try again shortly." }, 429, origin, METHODS);
  }

  let body: { activationToken?: string };
  try {
    body = await request.json();
  } catch {
    return jsonWithCors({ ok: false, message: "Malformed request." }, 200, origin, METHODS);
  }
  const token = body.activationToken;
  if (typeof token !== "string" || !token) {
    return jsonWithCors({ ok: false, message: "Missing activation token." }, 200, origin, METHODS);
  }

  const base = env.RIGHTAPPS_API_URL || DEFAULT_API;
  try {
    await fetch(`${base}/api/licenses/deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ app: "viewright", activationToken: token }),
    });
  } catch {
    // best-effort — the backend deactivate is idempotent and the local clear
    // proceeds regardless; never block seat release on a transient network error.
  }

  return jsonWithCors({ ok: true }, 200, origin, METHODS);
};
