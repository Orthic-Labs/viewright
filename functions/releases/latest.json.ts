// GET https://viewright.cc/releases/latest.json
// The Tauri updater manifest endpoint (also the app's configured updater endpoint in tauri.conf.json).
// It gates the PAID update stream on a valid activation token; the installed app keeps working either way.
//
// Behaviour:
//   - No Authorization header (free build / no license)        -> 204 No Content (Tauri: "no update")
//   - Bearer present but token unknown / license revoked       -> 401  (client maps to "license-required")
//   - Bearer valid but updates window expired                  -> 403  (client maps to "license-required")
//   - Bearer valid, no published paid release yet              -> 204 No Content
//   - Bearer valid, a release is published                     -> 200 + Tauri updater manifest JSON
//
// The manifest itself is produced at app-build time (tauri signs the artifact) and stored in KV under
// "release:latest" by the release pipeline. This endpoint never signs anything — it only gates delivery.

interface Env {
  LICENSES: KVNamespace;
}

const cors = (origin: string | null): Record<string, string> => ({
  "Access-Control-Allow-Origin": origin || "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});

const noUpdate = (origin: string | null) => new Response(null, { status: 204, headers: cors(origin) });
const denied = (status: number, message: string, origin: string | null) =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", ...cors(origin) },
  });

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  new Response(null, { status: 204, headers: cors(request.headers.get("Origin")) });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");

  const auth = request.headers.get("Authorization");
  if (!auth) return noUpdate(origin); // free channel — no paid manifest

  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return noUpdate(origin);
  const token = m[1].trim();

  const tokenRaw = await env.LICENSES.get(`token:${token}`);
  if (!tokenRaw) return denied(401, "license not recognized", origin);

  let key: string;
  let rec: { revoked?: boolean; updatesUntil: string | null };
  try {
    key = (JSON.parse(tokenRaw) as { key: string }).key;
    const recRaw = await env.LICENSES.get(`key:${key}`);
    if (!recRaw) return denied(401, "license not found", origin);
    rec = JSON.parse(recRaw) as { revoked?: boolean; updatesUntil: string | null };
  } catch {
    return denied(401, "license record unreadable", origin);
  }
  if (rec.revoked) return denied(401, "license revoked", origin);
  if (rec.updatesUntil && Date.parse(rec.updatesUntil) < Date.now()) {
    return denied(403, "update window expired", origin);
  }

  // updatesUntil === null means lifetime — always allowed.
  const manifest = await env.LICENSES.get("release:latest");
  if (!manifest) return noUpdate(origin); // no paid release published yet

  return new Response(manifest, {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(origin) },
  });
};
