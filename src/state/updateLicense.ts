import { deleteSecureValue, getSecureValue, openExternal, setSecureValue } from "./tauriBridge";
import {
  createLicenseClient,
  type StoredLicense as SdkLicense,
  type LicenseStorage,
} from "@rightkit/license";
import { updateTierFromManifest, type UpdateTier } from "@rightkit/updates";
import type { Update as TauriUpdate } from "@tauri-apps/plugin-updater";

export type UpdateState =
  | "idle"
  | "checking"
  | "current"
  | "available" // a signed update is downloaded-ready; install is a separate, explicit step
  | "available-external" // a newer GitHub release exists but must be installed manually (browser)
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
  signedToken?: string;
  status: LicenseStatus;
  updatesUntil?: string | null;
};

const FALLBACK_APP_VERSION = "0.0.0-dev";

export function resolvedAppVersion(): string {
  const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__.trim() : "";
  if (version) return version;

  const message = "ViewRight build is missing __APP_VERSION__; release/update version truth is unavailable.";
  if (import.meta.env.PROD) {
    throw new Error(message);
  }
  console.warn(`${message} Using ${FALLBACK_APP_VERSION} for this non-production harness.`);
  return FALLBACK_APP_VERSION;
}

export const APP_VERSION = resolvedAppVersion();
export const LICENSE_STORE_KEY = "vr.updateLicense.v1";
export const DEVICE_STORE_KEY = "vr.deviceId.v1";
// Brand host forwards /v1/* to the unified RightApps backend (rightapps-api). Must
// equal the shared client's activate endpoint so call sites + tests stay in sync.
export const LICENSE_ACTIVATE_URL = "https://viewright.cc/v1/licenses/activate";
// Purchase CTA. /pricing is the real route (→ /checkout); /updates does not exist (was a 404).
export const UPDATE_LICENSE_URL = "https://viewright.cc/pricing/";
const DEFAULT_EXTERNAL_RELEASE_URL = "https://github.com/adrdsouza/viewright/releases/latest";
// Mirrors the Tauri updater endpoints in src-tauri/tauri.conf.json. Order matters: Tauri's updater
// iterates them in declared order, so the open (patches) endpoint comes first to avoid free users
// paying a 4xx round-trip wait. Tier is read from the exact manifest returned by Tauri (`rawJson`),
// never reconstructed with a second network probe.
const RELEASES_MANIFEST_URL = "https://viewright.cc/releases/latest.json";
const PATCHES_MANIFEST_URL = "https://viewright.cc/releases/patches.json";

/** A per-version label picked up from the manifest's `tier` field. "patch" = open/free; "update" = gated/Pro. */
export type { UpdateTier };

// Durable device id. Source of truth is the OS keyring (it survives an app-data / browser-storage
// clear, so re-activation on the same machine stays idempotent and does not burn a seat).
// localStorage is a synchronous cache so deviceId() can remain sync for existing call sites;
// ensureDeviceId() runs once at startup to reconcile the keyring and the cache.
let deviceIdCache: string | null = null;

export function deviceId(): string {
  if (deviceIdCache) return deviceIdCache;
  try {
    const stored = localStorage.getItem(DEVICE_STORE_KEY);
    if (stored) {
      deviceIdCache = stored;
      return stored;
    }
    const generated =
      crypto.randomUUID?.() ?? `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(DEVICE_STORE_KEY, generated);
    deviceIdCache = generated;
    return generated;
  } catch {
    return deviceIdCache ?? "device-unavailable";
  }
}

// Reconcile the device id with the OS keyring. Prefer the keyring value (durable); if absent,
// seed it from the local value. Safe to call repeatedly; falls back to local-only when the
// secure store is unavailable (browser/QA builds).
export async function ensureDeviceId(): Promise<string> {
  try {
    const secure = await getSecureValue<{ id: string }>("secure_device_id_get");
    if (secure?.id) {
      deviceIdCache = secure.id;
      try {
        localStorage.setItem(DEVICE_STORE_KEY, secure.id);
      } catch {
        /* ignore */
      }
      return secure.id;
    }
  } catch {
    /* keyring unavailable — fall back to the local value below */
  }
  const id = deviceId();
  try {
    await setSecureValue("secure_device_id_set", { id });
  } catch {
    /* ignore — local value still works */
  }
  return id;
}

// Kicked off once at module init: reconciles the keyring device id before any activation call.
// A user who pastes a license key quickly must not activate against a throwaway localStorage
// UUID — the keyring value (durable across app-data clears) is the one that should be sent.
// This promise is intentionally module-scoped (not per-call) so every caller shares one
// in-flight reconcile instead of racing multiple keyring round-trips.
let deviceIdReadyPromise: Promise<string> | null = null;

export function deviceIdReady(): Promise<string> {
  if (!deviceIdReadyPromise) {
    deviceIdReadyPromise = ensureDeviceId();
  }
  return deviceIdReadyPromise;
}

// Resolve deviceIdReady() but never hang the caller: fall back to the sync local id after
// `timeoutMs` if the keyring round-trip hasn't finished yet (browser/QA builds, or a slow
// secure-store backend, must not brick the Activate button). The underlying reconcile keeps
// running in the background and deviceIdCache still updates when it completes.
export async function deviceIdReadyOrTimeout(timeoutMs = 3000): Promise<string> {
  return Promise.race([
    deviceIdReady(),
    new Promise<string>((resolve) => {
      setTimeout(() => resolve(deviceId()), timeoutMs);
    }),
  ]);
}

// ── @rightkit/license — the shared Right Suite license client. Replaces the
//    bespoke activate/deactivate/storage below; ViewRight keeps only its Tauri
//    updater-gating. Talks to viewright.cc/v1/* -> the unified RightApps backend. ──
const sdkStorage: LicenseStorage = {
  async get() {
    const secure = await getSecureValue<SdkLicense>("secure_update_license_get");
    if (secure) {
      removeLocalUpdateLicense();
      return secure;
    }
    return localSdkLicense();
  },
  async set(lic) {
    const saved = lic
      ? await setSecureValue("secure_update_license_set", lic)
      : await deleteSecureValue("secure_update_license_delete");
    if (saved) {
      removeLocalUpdateLicense();
      return;
    }
    try {
      if (lic) localStorage.setItem(LICENSE_STORE_KEY, JSON.stringify(lic));
      else localStorage.removeItem(LICENSE_STORE_KEY);
    } catch {
      /* ignore */
    }
  },
};

const licenseClient = createLicenseClient({
  app: "viewright",
  host: "viewright.cc",
  appVersion: APP_VERSION,
  storage: sdkStorage,
  deviceId,
});

function localSdkLicense(): SdkLicense | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SdkLicense>;
    if (!parsed.key && !parsed.activationToken) return null;
    return { ...parsed, status: parsed.status ?? "none", deviceId: parsed.deviceId || deviceId() } as SdkLicense;
  } catch {
    return null;
  }
}

// Map the shared StoredLicense <-> ViewRight's surface (updatesUntil; ViewRight's
// gate is updates-only, so tier/features are not stored).
function toVr(lic: SdkLicense | null): StoredUpdateLicense | null {
  if (!lic) return null;
  return {
    status: lic.status,
    deviceId: lic.deviceId,
    activationToken: lic.activationToken,
    licenseId: lic.licenseId,
    key: lic.key,
    message: lic.message,
    signedToken: lic.signedToken,
    activatedAt: lic.activatedAt,
    updatesUntil: lic.validUntil ?? null,
  };
}

function fromVr(lic: StoredUpdateLicense): SdkLicense {
  return {
    status: lic.status,
    deviceId: lic.deviceId,
    activationToken: lic.activationToken,
    licenseId: lic.licenseId,
    key: lic.key,
    message: lic.message,
    signedToken: lic.signedToken,
    activatedAt: lic.activatedAt,
    validUntil: lic.updatesUntil ?? null,
  } satisfies SdkLicense;
}

export function cachedUpdateLicense(): StoredUpdateLicense | null {
  return toVr(localSdkLicense());
}

export async function loadUpdateLicense(): Promise<StoredUpdateLicense | null> {
  await ensureDeviceId(); // reconcile durable device id before any activation/check uses it
  return toVr(await licenseClient.load());
}

export async function saveUpdateLicense(license: StoredUpdateLicense | null) {
  // Clearing routes through the shared client (frees the server-side seat + clears
  // storage); a non-null save persists the mapped shape.
  if (!license) {
    await licenseClient.deactivate();
    return;
  }
  await sdkStorage.set(fromVr(license));
}

function removeLocalUpdateLicense() {
  try {
    localStorage.removeItem(LICENSE_STORE_KEY);
  } catch {
    /* ignore */
  }
}

function licenseHeaders(license: StoredUpdateLicense | null): Record<string, string> | undefined {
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

/** Artifact authorization is deliberately separate from manifest authorization.
 * Public patches carry no credential; paid updates carry only the signed Pro
 * entitlement accepted by the private R2 Worker. */
export function updateArtifactHeaders(
  tier: UpdateTier,
  license: StoredUpdateLicense | null,
): Record<string, string> | undefined {
  if (tier === "patch") return undefined;
  if (license?.status !== "active" || !license.signedToken) {
    throw new Error("A current signed Pro entitlement is required to install this update.");
  }
  return { Authorization: `Bearer ${license.signedToken}` };
}

async function freshUpdateArtifactHeaders(tier: UpdateTier) {
  if (tier === "patch") return undefined;
  await deviceIdReadyOrTimeout();
  return updateArtifactHeaders(tier, toVr(await licenseClient.refresh()));
}

// Deterministic license-state probe: read the manifest endpoint's HTTP status directly. 401/403 means
// the paid update stream rejected this license. A network error returns false so the caller falls back
// rather than falsely claiming "license-required".
async function manifestRejectsLicense(license: StoredUpdateLicense | null): Promise<boolean> {
  try {
    const headers = licenseHeaders(license);
    const res = await fetch(RELEASES_MANIFEST_URL, { headers: headers as HeadersInit | undefined, cache: "no-store" });
    return res.status === 401 || res.status === 403;
  } catch {
    return false;
  }
}

// Handle to a downloaded-ready signed update from the last checkForUpdate() call. "Check" and
// "install" are deliberately two steps — we never auto-install/relaunch on a check.
let pendingUpdate: {
  version: string;
  tier: UpdateTier;
  downloadAndInstall: TauriUpdate["downloadAndInstall"];
} | null = null;
let pendingExternalUpdateUrl: string | null = null;

export async function openPendingExternalUpdate(): Promise<void> {
  if (!pendingExternalUpdateUrl) return;
  await openExternal(pendingExternalUpdateUrl);
}

// ── Last-known-good update-check cache. A network hiccup shouldn't read as "failed" to a user
//    who successfully checked five minutes ago — surface "you're on X, last checked <time>"
//    instead, and only fall back to "failed" when there has never been a successful check. ──
export const UPDATE_CHECK_CACHE_KEY = "vr.updateCheck.v1";
// Re-checking within this window (e.g. clicking "Check for updates" twice) returns the cached
// result without a network round-trip.
const UPDATE_CHECK_DEBOUNCE_MS = 30_000;

type CachedUpdateCheck = {
  checkedAt: number;
  state: Extract<UpdateState, "current" | "available" | "available-external">;
  version: string;
};

function readUpdateCheckCache(): CachedUpdateCheck | null {
  try {
    const raw = localStorage.getItem(UPDATE_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUpdateCheck>;
    if (
      typeof parsed.checkedAt !== "number" ||
      typeof parsed.state !== "string" ||
      typeof parsed.version !== "string"
    ) {
      return null;
    }
    return parsed as CachedUpdateCheck;
  } catch {
    return null;
  }
}

function writeUpdateCheckCache(entry: CachedUpdateCheck) {
  lastCheckedAtMs = entry.checkedAt;
  try {
    localStorage.setItem(UPDATE_CHECK_CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* ignore — cache is best-effort */
  }
}

// Exported so Settings UI can render "last checked <relative time>" alongside the cached
// "current" state without re-deriving cache-read logic.
export function relativeTimeFrom(ms: number): string {
  const deltaSeconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (deltaSeconds < 60) return "just now";
  const minutes = Math.round(deltaSeconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Last-checked timestamp of the most recent successful (or cache-surfaced) update check, for the
// Settings UI's "last checked <time>" message. Updated by checkForUpdate()'s cache reads/writes.
let lastCheckedAtMs: number | null = null;

export function lastUpdateCheckedAt(): number | null {
  return lastCheckedAtMs;
}

// Surface a cached result as the current state — used both for the within-debounce-window
// short-circuit and for the network-failure fallback. Restores pendingUpdate's version display
// (not the downloadAndInstall handle itself — that only exists after a real updater `check()`).
function applyCachedUpdateCheck(
  cached: CachedUpdateCheck,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  lastCheckedAtMs = cached.checkedAt;
  setLatestVersion(cached.version);
  setUpdateState(cached.state);
}

// Step 1: check only. Sets "available" (signed, installable in-app) or "available-external"
// (newer GitHub release, install manually). Never installs. `setLatestTier` is optional — when
// provided, the manifest's `tier` field is surfaced so the UI can label "Patch X" vs "Update X".
export async function checkForUpdate(
  license: StoredUpdateLicense | null,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
  setLatestTier?: (tier: UpdateTier | null) => void,
) {
  pendingUpdate = null;
  pendingExternalUpdateUrl = null;
  if (license && license.status !== "active") {
    setUpdateState("license-required");
    return;
  }

  const cached = readUpdateCheckCache();
  if (cached && Date.now() - cached.checkedAt < UPDATE_CHECK_DEBOUNCE_MS) {
    // Recent enough — skip the network round-trip entirely.
    applyCachedUpdateCheck(cached, setLatestVersion, setUpdateState);
    return;
  }

  setUpdateState("checking");
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const headers = licenseHeaders(license);
    const update = await check(headers ? { headers } : undefined);
    if (update) {
      const tier = updateTierFromManifest(update.rawJson);
      if (tier !== "patch" && tier !== "update") {
        throw new Error('Update manifest tier must be exactly "patch" or "update".');
      }
      pendingUpdate = {
        version: update.version,
        tier,
        downloadAndInstall: update.downloadAndInstall.bind(update),
      };
      setLatestVersion(update.version);
      setLatestTier?.(tier);
      setUpdateState("available");
      writeUpdateCheckCache({ checkedAt: Date.now(), state: "available", version: update.version });
      return;
    }
    setUpdateState("current");
    setLatestTier?.(null);
    writeUpdateCheckCache({ checkedAt: Date.now(), state: "current", version: APP_VERSION });
  } catch (err) {
    // Primary, deterministic signal: probe the manifest and read the actual HTTP status. Fall back to
    // the updater's error text only if the probe is inconclusive (e.g. it hit a network error).
    const rejected = await manifestRejectsLicense(license);
    if (
      rejected ||
      (err instanceof Error &&
        (err.message.includes("401") || err.message.includes("403") || err.message.includes("Unauthorized")))
    ) {
      setUpdateState("license-required");
      return;
    }
    // A 403 from GitHub's unauthenticated rate limit is "unknown", not "failed" — this client
    // ships to users and never embeds a GH_TOKEN, so hitting the anonymous rate limit is expected
    // under load. Prefer the cached last-known-good result when one exists.
    try {
      await checkGithubReleaseFallback(setLatestVersion, setUpdateState);
    } catch (fallbackErr) {
      if (cached) {
        applyCachedUpdateCheck(cached, setLatestVersion, setUpdateState);
        return;
      }
      const isRateLimited =
        fallbackErr instanceof Error && fallbackErr.message.includes("403");
      setUpdateState(isRateLimited ? "current" : "failed");
    }
  }
}

// Step 2: explicit install of the update found by checkForUpdate(), then relaunch.
export async function installPendingUpdate(
  _license: StoredUpdateLicense | null,
  setUpdateState: (state: UpdateState) => void,
) {
  if (!pendingUpdate) return;
  setUpdateState("installing");
  try {
    const { relaunch } = await import("@tauri-apps/plugin-process");
    const headers = await freshUpdateArtifactHeaders(pendingUpdate.tier);
    await pendingUpdate.downloadAndInstall(undefined, headers ? { headers } : undefined);
    await relaunch();
  } catch {
    setUpdateState("failed");
  }
}

export async function checkForBackgroundUpdate(
  license: StoredUpdateLicense | null,
): Promise<{ version: string; tier: UpdateTier | null } | null> {
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const headers = licenseHeaders(license);
    const update = await check(headers ? { headers } : undefined);
    if (!update) return null;
    // Classify the exact signed manifest Tauri returned. Do not issue a second tier probe that
    // could disagree with the artifact selected by the updater.
    const tier = updateTierFromManifest(update.rawJson);
    return { version: update.version, tier };
  } catch {
    const latest = await latestGithubRelease();
    if (!latest || !isNewerVersion(latest.tag, APP_VERSION)) return null;
    const tier = await fetchTierForVersion(latest.tag, license);
    return { version: latest.tag, tier };
  }
}

/**
 * Probe both update manifests and return the `tier` field for the given version, or null.
 * The patches manifest is open (free for all). The gated manifest requires a Pro license; a free
 * caller gets 401 and we fall through. If the same version appears in both, we honor the open one
 * first because it implies "this is a patch release even if a paid stream also ships it".
 */
async function fetchTierForVersion(
  version: string,
  license: StoredUpdateLicense | null,
): Promise<UpdateTier | null> {
  const patches = await fetchManifestTier(PATCHES_MANIFEST_URL, version);
  if (patches) return patches;
  return fetchManifestTier(RELEASES_MANIFEST_URL, version, licenseHeaders(license));
}

async function fetchManifestTier(
  url: string,
  version: string,
  headers?: Record<string, string>,
): Promise<UpdateTier | null> {
  try {
    const res = await fetch(url, { headers, cache: "no-store" });
    if (!res.ok) return null;
    const manifest = (await res.json()) as { version?: string; tier?: string; platforms?: Record<string, { version?: string }> };
    if (manifest.version === version || matchesPlatformVersion(manifest.platforms, version)) {
      const tier = manifest.tier;
      return tier === "patch" || tier === "update" ? tier : null;
    }
    return null;
  } catch {
    return null;
  }
}

function matchesPlatformVersion(
  platforms: Record<string, { version?: string }> | undefined,
  version: string,
): boolean {
  if (!platforms) return false;
  for (const key of Object.keys(platforms)) {
    if (platforms[key]?.version === version) return true;
  }
  return false;
}

export async function activateUpdateLicense(key: string): Promise<StoredUpdateLicense> {
  // Await the keyring reconcile FIRST — activating against a throwaway sync UUID (before the
  // keyring round-trip lands) burns a device seat on a value that's about to be replaced.
  // Bounded by deviceIdReadyOrTimeout() so a slow/unavailable secure store can't hang activation.
  await deviceIdReadyOrTimeout();
  // Exchange the key via the shared client (POSTs viewright.cc/v1/licenses/activate
  // and persists the result); map back to ViewRight's surface. Same canonical
  // semantics as before: status==="active" is the only success; 404 -> "not live".
  return toVr(await licenseClient.activate(key)) as StoredUpdateLicense;
}

async function checkGithubReleaseFallback(
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  const latest = await latestGithubRelease();
  if (!latest) {
    setUpdateState("current");
    writeUpdateCheckCache({ checkedAt: Date.now(), state: "current", version: APP_VERSION });
    return;
  }
  setLatestVersion(latest.tag);
  if (isNewerVersion(latest.tag, APP_VERSION)) {
    pendingExternalUpdateUrl = latest.htmlUrl || DEFAULT_EXTERNAL_RELEASE_URL;
    setUpdateState("available-external");
    writeUpdateCheckCache({ checkedAt: Date.now(), state: "available-external", version: latest.tag });
  } else {
    setUpdateState("current");
    writeUpdateCheckCache({ checkedAt: Date.now(), state: "current", version: latest.tag });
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
