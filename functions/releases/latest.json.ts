// GET https://viewright.cc/releases/latest.json
// The Tauri updater manifest endpoint (also the app's configured updater endpoint in tauri.conf.json).
// It gates the PAID update stream on a valid activation token; the installed app keeps working either way.
//
// Behaviour:
//   - No Authorization header (free build / no license)        -> 204 No Content (Tauri: "no update")
//   - Bearer present but token unknown / license revoked       -> 401  (client maps to "license-required")
//   - Bearer valid but updates window expired                  -> 403  (client maps to "license-required")
//   - Too many checks from the same client                     -> 429  (client treats as transient)
//   - Bearer valid, no published paid release yet              -> 204 No Content
//   - Bearer valid, a release is published                     -> 200 + Tauri updater manifest JSON
//
// The manifest itself is produced at app-build time (tauri signs the artifact) and stored in KV under
// "release:latest" by the release pipeline. This endpoint never signs anything — it only gates delivery.

import { clientIp, hitRateLimit } from "../_lib/rateLimit";
import { corsHeaders } from "../_lib/cors";
import { jsonWithCors, noContentWithCors } from "../_lib/responses";

interface Env {
  LICENSES: KVNamespace;
}

const METHODS = "GET, OPTIONS";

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

  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return noContentWithCors(origin, METHODS);
  const token = m[1].trim();

  const tokenRaw = await env.LICENSES.get(`token:${token}`);
  if (!tokenRaw) return jsonWithCors({ error: "license not recognized" }, 401, origin, METHODS);

  let key: string;
  let rec: { revoked?: boolean; updatesUntil: string | null };
  try {
    key = (JSON.parse(tokenRaw) as { key: string }).key;
    const recRaw = await env.LICENSES.get(`key:${key}`);
    if (!recRaw) return jsonWithCors({ error: "license not found" }, 401, origin, METHODS);
    rec = JSON.parse(recRaw) as { revoked?: boolean; updatesUntil: string | null };
  } catch {
    return jsonWithCors({ error: "license record unreadable" }, 401, origin, METHODS);
  }
  if (rec.revoked) return jsonWithCors({ error: "license revoked" }, 401, origin, METHODS);
  if (rec.updatesUntil && Date.parse(rec.updatesUntil) < Date.now()) {
    return jsonWithCors({ error: "update window expired" }, 403, origin, METHODS);
  }

  // updatesUntil === null means lifetime — always allowed.
  const manifest = await env.LICENSES.get("release:latest");
  if (!manifest) return noContentWithCors(origin, METHODS); // no paid release published yet

  return new Response(manifest, {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(origin, METHODS) },
  });
};
