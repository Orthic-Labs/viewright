// POST https://viewright.cc/api/licenses/deactivate
// Frees a device seat so the user can move their license to a new machine without contacting support.
// Request:  { activationToken: string }
// Response: { ok: true }   (idempotent — unknown/already-removed tokens still return ok)

interface Env {
  LICENSES: KVNamespace;
}

const cors = (origin: string | null): Record<string, string> => ({
  "Access-Control-Allow-Origin": origin || "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors(origin) },
  });

export const onRequestOptions: PagesFunction<Env> = ({ request }) =>
  new Response(null, { status: 204, headers: cors(request.headers.get("Origin")) });

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");

  let body: { activationToken?: string };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, message: "Malformed request." }, 200, origin);
  }
  const token = body.activationToken;
  if (typeof token !== "string" || !token) {
    return json({ ok: false, message: "Missing activation token." }, 200, origin);
  }

  const tokenRaw = await env.LICENSES.get(`token:${token}`);
  if (!tokenRaw) {
    return json({ ok: true }, 200, origin); // already gone — nothing to do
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

  return json({ ok: true }, 200, origin);
};
