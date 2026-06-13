import { deleteSecureValue, getSecureValue, openExternal, setSecureValue } from "./bridge";

export type UpdateState =
  | "idle"
  | "checking"
  | "current"
  | "available"
  | "installing"
  | "failed"
  | "license-required";

export type LicenseStatus = "none" | "active" | "invalid" | "failed";

export type StoredUpdateLicense = {
  activatedAt?: string;
  activationToken?: string;
  deviceId: string;
  key?: string;
  licenseId?: string;
  message?: string;
  status: LicenseStatus;
  updatesUntil?: string | null;
};

export const APP_VERSION = "0.1.0";
export const LICENSE_STORE_KEY = "vr.updateLicense.v1";
export const DEVICE_STORE_KEY = "vr.deviceId.v1";
export const LICENSE_ACTIVATE_URL = "https://viewright.cc/api/licenses/activate";
export const UPDATE_LICENSE_URL = "https://viewright.cc/updates";

// TODO(server): move deviceId to the OS keyring before seat enforcement ships.
// Today it lives in localStorage, so clearing app data resets it and would let one
// machine re-register as a new device. Not yet exploitable — server-side seat limits
// do not exist yet — so this hardening is deferred to land with the activation server.
export function deviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_STORE_KEY);
    if (stored) return stored;
    const generated =
      crypto.randomUUID?.() ?? `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(DEVICE_STORE_KEY, generated);
    return generated;
  } catch {
    return "device-unavailable";
  }
}

export function cachedUpdateLicense(): StoredUpdateLicense | null {
  return localUpdateLicense();
}

export async function loadUpdateLicense(): Promise<StoredUpdateLicense | null> {
  const secure = await getSecureValue<StoredUpdateLicense>("secure_update_license_get");
  if (secure) {
    removeLocalUpdateLicense();
    return secure;
  }

  const local = localUpdateLicense();
  if (local) {
    await saveUpdateLicense(local);
    return local;
  }

  return null;
}

export async function saveUpdateLicense(license: StoredUpdateLicense | null) {
  const secureSaved = license
    ? await setSecureValue("secure_update_license_set", license)
    : await deleteSecureValue("secure_update_license_delete");

  if (secureSaved) {
    removeLocalUpdateLicense();
    return;
  }

  try {
    if (license) localStorage.setItem(LICENSE_STORE_KEY, JSON.stringify(license));
    else localStorage.removeItem(LICENSE_STORE_KEY);
  } catch {
    /* ignore */
  }
}

function localUpdateLicense(): StoredUpdateLicense | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredUpdateLicense>;
    if (!parsed.key && !parsed.activationToken) return null;
    return {
      deviceId: parsed.deviceId || deviceId(),
      key: parsed.key,
      status: parsed.status ?? "none",
      activatedAt: parsed.activatedAt,
      activationToken: parsed.activationToken,
      licenseId: parsed.licenseId,
      message: parsed.message,
      updatesUntil: parsed.updatesUntil,
    };
  } catch {
    return null;
  }
}

function removeLocalUpdateLicense() {
  try {
    localStorage.removeItem(LICENSE_STORE_KEY);
  } catch {
    /* ignore */
  }
}

function licenseHeaders(license: StoredUpdateLicense | null): HeadersInit | undefined {
  // Only attach auth when license is confirmed active and we have an activation token.
  // The raw purchase key (license.key) NEVER flows on update checks — it only goes out
  // during the activation POST. If only a key exists (no token) we send no auth header.
  if (!license || license.status !== "active" || !license.activationToken) return undefined;
  return {
    Authorization: `Bearer ${license.activationToken}`,
    "X-ViewRight-App": "viewright",
    "X-ViewRight-Device": license.deviceId,
  };
}

export async function runUpdaterCheck(
  license: StoredUpdateLicense | null,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  // FIX 5: if a license record exists but is not active, surface the
  // "license-required" state immediately rather than silently falling
  // through to the GitHub public-release path.
  if (license && license.status !== "active") {
    setUpdateState("license-required");
    return;
  }

  setUpdateState("checking");
  try {
    const [{ check }, { relaunch }] = await Promise.all([
      import("@tauri-apps/plugin-updater"),
      import("@tauri-apps/plugin-process"),
    ]);
    const headers = licenseHeaders(license);
    const update = await check(headers ? { headers } : undefined);
    if (update) {
      setLatestVersion(update.version);
      setUpdateState("installing");
      await update.downloadAndInstall(undefined, headers ? { headers } : undefined);
      await relaunch();
      return;
    }
    setUpdateState("current");
  } catch (err) {
    // FIX 5: prefer "license-required" when the error looks like an auth rejection.
    if (
      err instanceof Error &&
      (err.message.includes("401") || err.message.includes("403") || err.message.includes("Unauthorized"))
    ) {
      setUpdateState("license-required");
      return;
    }
    try {
      await checkGithubReleaseFallback(setLatestVersion, setUpdateState);
    } catch {
      setUpdateState("failed");
    }
  }
}

export async function checkForBackgroundUpdate(
  license: StoredUpdateLicense | null,
): Promise<{ version: string } | null> {
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const headers = licenseHeaders(license);
    const update = await check(headers ? { headers } : undefined);
    return update ? { version: update.version } : null;
  } catch {
    const latest = await latestGithubRelease();
    if (!latest || !isNewerVersion(latest.tag, APP_VERSION)) return null;
    return { version: latest.tag };
  }
}

export async function activateUpdateLicense(key: string): Promise<StoredUpdateLicense> {
  const trimmed = key.trim();
  const id = deviceId();
  const response = await fetch(LICENSE_ACTIVATE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      app: "viewright",
      deviceId: id,
      licenseKey: trimmed,
      version: APP_VERSION,
    }),
  });
  if (!response.ok) {
    return {
      deviceId: id,
      key: trimmed,
      message:
        response.status === 404
          ? "Activation server is not live yet."
          : `Activation failed (${response.status}).`,
      status: "failed",
    };
  }
  const body = (await response.json()) as {
    activationToken?: string;
    licenseId?: string;
    message?: string;
    ok?: boolean;
    status?: string;
    updatesUntil?: string | null;
  };
  // FIX 2: status is the single canonical success signal.
  // body.ok === true with status !== "active" (e.g. "pending") is NOT a success.
  if (body.status !== "active") {
    return {
      deviceId: id,
      key: trimmed,
      message: body.message || "License key was not accepted.",
      status: "invalid",
    };
  }
  return {
    activatedAt: new Date().toISOString(),
    activationToken: body.activationToken,
    deviceId: id,
    key: body.activationToken ? undefined : trimmed,
    licenseId: body.licenseId,
    message: body.message,
    status: "active",
    updatesUntil: body.updatesUntil ?? null,
  };
}

async function checkGithubReleaseFallback(
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  const latest = await latestGithubRelease();
  if (!latest) {
    setUpdateState("current");
    return;
  }
  setLatestVersion(latest.tag);
  if (isNewerVersion(latest.tag, APP_VERSION)) {
    setUpdateState("available");
    if (latest.htmlUrl) await openExternal(latest.htmlUrl);
  } else {
    setUpdateState("current");
  }
}

async function latestGithubRelease(): Promise<{ htmlUrl?: string; tag: string } | null> {
  const response = await fetch("https://api.github.com/repos/adrdsouza/viewright/releases/latest", {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`release check failed: ${response.status}`);
  const latest = (await response.json()) as { tag_name?: string; html_url?: string };
  return { htmlUrl: latest.html_url, tag: latest.tag_name ?? "" };
}

function isNewerVersion(candidate: string, current: string): boolean {
  const normalize = (v: string) =>
    v
      .replace(/^v/i, "")
      .split(/[.-]/)
      .map((part) => Number(part))
      .map((part) => (Number.isFinite(part) ? part : 0));
  const a = normalize(candidate);
  const b = normalize(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff > 0) return true;
    if (diff < 0) return false;
  }
  return false;
}
