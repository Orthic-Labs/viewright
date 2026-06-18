// POST https://viewright.cc/api/licenses/activate
// Validates an update-access license key, enforces the device-seat limit, registers the device,
// and returns an opaque activation token the app sends as a Bearer header on update checks.
//
// Request:  { app: "viewright", deviceId: string, licenseKey: string, version?: string }
// Response (always HTTP 200 unless malformed):
//   active:  { ok: true, status: "active", activationToken, licenseId, activatedAt, updatesUntil }
//   else:    { ok: false, status: "invalid", message }
//
// The client (src/state/updateLicense.ts) treats status === "active" as the sole success signal,
// and only a non-200 status maps to a hard failure. A 404 here would be read as "server not live",
// so an unknown key is reported as 200 + status:"invalid", not 404.

import { clientIp, hitRateLimit } from "../../_lib/rateLimit";
import { jsonWithCors, noContentWithCors } from "../../_lib/responses";

interface Device {
  deviceId: string;
  activationToken: string;
  activatedAt: string;
  lastVersion: string | null;
}
interface LicenseRecord {
  licenseId: string;
  tier: "personal" | "household";
  seats: number;
  updatesUntil: string | null; // null === lifetime
  email?: string;
  createdAt: string;
  revoked?: boolean;
  devices: Device[];
}
interface Env {
  LICENSES: KVNamespace;
}

const METHODS = "POST, OPTIONS";

const normalizeKey = (raw: string) => raw.trim().toUpperCase().replace(/\s+/g, "");

const newToken = () => {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return "vrt_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
};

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

  const key = normalizeKey(body.licenseKey);
  if (!(await hitRateLimit(env.LICENSES, "activate:key", key, 10)).ok) {
    return jsonWithCors({ ok: false, status: "invalid", message: "Too many activation attempts for this key. Try again shortly." }, 200, origin, METHODS);
  }
  const raw = await env.LICENSES.get(`key:${key}`);
  if (!raw) {
    return jsonWithCors({ ok: false, status: "invalid", message: "License key was not recognized." }, 200, origin, METHODS);
  }

  let rec: LicenseRecord;
  try {
    rec = JSON.parse(raw) as LicenseRecord;
  } catch {
    return jsonWithCors({ ok: false, status: "invalid", message: "License record is corrupt — contact support." }, 200, origin, METHODS);
  }
  if (rec.revoked) {
    return jsonWithCors({ ok: false, status: "invalid", message: "This license has been revoked." }, 200, origin, METHODS);
  }
  rec.devices = Array.isArray(rec.devices) ? rec.devices : [];

  let device = rec.devices.find((d) => d.deviceId === body.deviceId);
  if (!device) {
    if (rec.devices.length >= rec.seats) {
      return jsonWithCors(
        {
          ok: false,
          status: "invalid",
          message: `This license is already active on ${rec.seats} device${rec.seats === 1 ? "" : "s"}. Remove one in Settings to free a slot.`,
        },
        200,
        origin,
        METHODS,
      );
    }
    device = {
      deviceId: body.deviceId,
      activationToken: newToken(),
      activatedAt: new Date().toISOString(),
      lastVersion: typeof body.version === "string" ? body.version : null,
    };
    rec.devices.push(device);
    await env.LICENSES.put(
      `token:${device.activationToken}`,
      JSON.stringify({ key, licenseId: rec.licenseId, deviceId: device.deviceId }),
    );
  } else {
    // Idempotent re-activation on the same device — reuse the existing token.
    device.lastVersion = typeof body.version === "string" ? body.version : device.lastVersion;
  }
  await env.LICENSES.put(`key:${key}`, JSON.stringify(rec));

  return jsonWithCors(
    {
      ok: true,
      status: "active",
      activationToken: device.activationToken,
      licenseId: rec.licenseId,
      activatedAt: device.activatedAt,
      updatesUntil: rec.updatesUntil ?? null,
    },
    200,
    origin,
    METHODS,
  );
};
