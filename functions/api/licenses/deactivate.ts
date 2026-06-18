// POST https://viewright.cc/api/licenses/deactivate
// Frees a device seat so the user can move their license to a new machine without contacting support.
// Request:  { activationToken: string }
// Response: { ok: true }   (idempotent — unknown/already-removed tokens still return ok)
// Rate-limit: 429 { ok:false, message } when the same IP/token is retried too aggressively.

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";
import { jsonWithCors, noContentWithCors } from "../../_lib/responses";

interface Env {
  LICENSES: KVNamespace;
}

const METHODS = "POST, OPTIONS";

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
  if (!(await hitRateLimit(env.LICENSES, "deactivate:token", token, 10)).ok) {
    return jsonWithCors({ ok: false, message: "Too many deactivation attempts for this token. Try again shortly." }, 429, origin, METHODS);
  }

  const tokenRaw = await env.LICENSES.get(`token:${token}`);
  if (!tokenRaw) {
    return jsonWithCors({ ok: true }, 200, origin, METHODS); // already gone — nothing to do
  }

  try {
    const { key, deviceId } = JSON.parse(tokenRaw) as { key: string; deviceId: string };
    const recRaw = await env.LICENSES.get(`key:${key}`);
    if (recRaw) {
      const rec = JSON.parse(recRaw) as { devices?: { deviceId: string }[] };
      rec.devices = Array.isArray(rec.devices) ? rec.devices.filter((d) => d.deviceId !== deviceId) : [];
      await env.LICENSES.put(`key:${key}`, JSON.stringify(rec));
    }
  } catch {
    /* corrupt token/record — fall through and just drop the token below */
  }
  await env.LICENSES.delete(`token:${token}`);

  return jsonWithCors({ ok: true }, 200, origin, METHODS);
};
