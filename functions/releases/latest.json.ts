// GET https://viewright.cc/releases/latest.json
// The Tauri updater manifest endpoint (also the app's configured updater endpoint
// in tauri.conf.json). THIN PROXY (Phase 3, 2026-06-20) → unified RightApps backend,
// which is the licensing authority and gates the paid update stream on the
// activation token. KV is rate-limit only. The installed app keeps working either way.
//
// Behaviour (preserved for the Tauri updater + the client license probe):
//   - No Authorization (free build)                         -> 204 No Content
//   - Bearer present, token unknown / revoked               -> 401 (client: "license required")
//   - Bearer valid but updates window expired               -> 403 (client: "license required")
//   - Too many checks from the same client                  -> 429 (client: transient)
//   - Bearer valid, no published paid release yet           -> 204
//   - Bearer valid, a release is published                  -> 200 + Tauri updater manifest JSON

import { clientIp, hitRateLimit } from "@rightkit/waitlist-worker/rate-limit";
import { corsHeaders } from "../_lib/cors";
import { jsonWithCors, noContentWithCors } from "../_lib/responses";

interface Env {
  LICENSES: KVNamespace; // rate-limit counters only
  RIGHTAPPS_API_URL?: string;
}

const METHODS = "GET, OPTIONS";
// Same origin as RIGHT_SUITE_API_ORIGIN (@rightkit/app-update/suite-api). A literal here because this legacy
// Worker deploys from functions/ alone, with no node_modules to resolve a package import from.
const DEFAULT_API = "https://api.orthiclabs.com";

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  noContentWithCors(request.headers.get("Origin"), METHODS);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  const ip = clientIp(request);

  if (!(await hitRateLimit(env.LICENSES, "updates:ip", ip, 120)).ok) {
    return jsonWithCors({ error: "too many update checks" }, 429, origin, METHODS);
  }

  const auth = request.headers.get("Authorization");
  if (!auth) return noContentWithCors(origin, METHODS); // free channel — no paid manifest
  if (!/^Bearer\s+.+$/i.test(auth)) return noContentWithCors(origin, METHODS);

  const base = env.RIGHTAPPS_API_URL || DEFAULT_API;
  let upstream: Response;
  try {
    const headers: Record<string, string> = { Authorization: auth, "X-ViewRight-App": "viewright" };
    const device = request.headers.get("X-ViewRight-Device");
    if (device) headers["X-ViewRight-Device"] = device;
    upstream = await fetch(`${base}/releases/latest.json`, { headers, cache: "no-store" });
  } catch {
    return noContentWithCors(origin, METHODS); // transient — treat as "no update"
  }

  if (upstream.status === 200) {
    const text = await upstream.text();
    return new Response(text, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...corsHeaders(origin, METHODS),
      },
    });
  }
  if (upstream.status === 401)
    return jsonWithCors({ error: "license not recognized" }, 401, origin, METHODS);
  if (upstream.status === 403)
    return jsonWithCors({ error: "update window expired" }, 403, origin, METHODS);
  // 404 (no release published yet) or anything else -> no update.
  return noContentWithCors(origin, METHODS);
};
