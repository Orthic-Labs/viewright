import {
  deleteSecureUpdateLicense,
  getLicenseLifecycleSnapshot,
  getOrCreateSecureDeviceId,
  getSecureUpdateLicense,
  inTauri,
  openExternal,
  refreshAndReanchorLicense,
  setSecureUpdateLicense,
} from "./tauriBridge";
import {
  createLicenseClient,
  type StoredLicense as SdkLicense,
  type LicenseStorage,
} from "@rightkit/license";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { isTauri } from "@rightkit/platform-ui";
import {
  createAutoUpdateClient,
  fetchReleaseStatus,
  isNewerVersion as semverIsNewer,
  type AutoUpdateClient,
  type AutoUpdateStatus,
  type CheckForUpdate,
  type UpdateTier,
} from "@rightkit/app-update";
import { isMac } from "../platform";
import { createPersistedCheckCache } from "./persistedCheckCache";
import { logError } from "./diagnostics";

export type UpdateState =
  | "idle"
  | "checking"
  | "current"
  | "available" // a signed update is downloaded-ready; install is a separate, explicit step
  | "available-external" // a newer public release must be downloaded manually
  | "installing"
  | "install-failed"
  | "failed"
  | "license-required";

export type LicenseStatus = "none" | "active" | "invalid" | "failed";

export type StoredUpdateLicense = {
  activatedAt?: string;
  activationToken?: string;
  confirmationDueAt?: string | null;
  deviceId: string;
  entitlements?: { v: number; tier: string | null; features: string[] };
  entitlementStage?: "time_bound" | "provisional" | "final";
  key?: string;
  lastRefreshedAt?: string;
  licenseId?: string;
  licenseIssuedAt?: string | null;
  licenseKind?: "trial" | "lifetime" | "term";
  message?: string;
  signedToken?: string;
  status: LicenseStatus;
  updatesUntil?: string | null;
};

export type LicenseLifecycleKind =
  | "free"
  | "active_trial"
  | "expired_trial"
  | "active_lifetime_provisional"
  | "verification_required"
  | "active_lifetime"
  | "active_legacy"
  | "clock_repair_required"
  | "invalid"
  | "storage_error";

export type LicenseLifecycleSnapshot = {
  confirmationDueAtUnix?: number;
  entitlementId?: string;
  expiresAtUnix?: number;
  isPro: boolean;
  kind: LicenseLifecycleKind;
  message?: string;
};

type LifecycleSdkLicense = SdkLicense & {
  confirmationDueAt?: string | null;
  entitlements?: { v: number; tier: string | null; features: string[] };
  entitlementStage?: "time_bound" | "provisional" | "final";
  lastRefreshedAt?: string;
  licenseIssuedAt?: string | null;
  licenseKind?: "trial" | "lifetime" | "term";
};

const FALLBACK_APP_VERSION = "0.0.0-dev";

export function resolvedAppVersion(): string {
  const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__.trim() : "";
  if (version) return version;

  const message =
    "ViewRight build is missing __APP_VERSION__; release/update version truth is unavailable.";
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
const RELEASE_STATUS_URL = "https://api.spoares.com/v1/apps/viewright/releases/status.json";
const PUBLIC_INSTALLER_BASE = "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev";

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

// Native code owns first-run identity creation and serializes credential-store writes. Browser
// builds retain a local-only identity for QA, but a Tauri credential-store error fails closed.
export async function ensureDeviceId(): Promise<string> {
  if (!inTauri()) return deviceId();
  const secure = await getOrCreateSecureDeviceId();
  if (secure?.id) {
    deviceIdCache = secure.id;
    try {
      localStorage.setItem(DEVICE_STORE_KEY, secure.id);
    } catch {
      /* cache only */
    }
    return secure.id;
  }
  throw new Error("Native device identity is unavailable.");
}

// Kicked off once at module init: reconciles the keyring device id before any activation call.
// A user who pastes a license key quickly must not activate against a throwaway localStorage
// UUID — the keyring value (durable across app-data clears) is the one that should be sent.
// This promise is intentionally module-scoped (not per-call) so every caller shares one
// in-flight reconcile instead of racing multiple keyring round-trips.
let deviceIdReadyPromise: Promise<string> | null = null;

export function deviceIdReady(): Promise<string> {
  if (!deviceIdReadyPromise) {
    const pending = ensureDeviceId();
    deviceIdReadyPromise = pending.catch((error) => {
      deviceIdReadyPromise = null;
      throw error;
    });
  }
  return deviceIdReadyPromise;
}

// Bound the native credential-store call without accepting a renderer-created fallback. A timeout
// fails closed so activation cannot bind a seat to an identity the native store did not establish.
export async function deviceIdReadyOrTimeout(timeoutMs = 3000): Promise<string> {
  return Promise.race([
    deviceIdReady(),
    new Promise<string>((_resolve, reject) => {
      setTimeout(() => reject(new Error("Native device identity timed out.")), timeoutMs);
    }),
  ]);
}

// ── @rightkit/license — the shared Right Suite license client. Replaces the
//    bespoke activate/deactivate/storage below; ViewRight keeps only its Tauri
//    updater-gating. Talks to viewright.cc/v1/* -> the unified RightApps backend. ──
// Browser-build license record: process memory only, never web storage.
let memoryLicense: LifecycleSdkLicense | null = null;

const sdkStorage: LicenseStorage = {
  async get() {
    if (!inTauri()) return localSdkLicense();
    const secure = await getSecureUpdateLicense<LifecycleSdkLicense>();
    removeLocalUpdateLicense();
    return secure;
  },
  async set(lic) {
    if (inTauri()) {
      if (lic) await setSecureUpdateLicense(lic);
      else await deleteSecureUpdateLicense();
      removeLocalUpdateLicense();
      return;
    }
    // Browser (non-native) builds: memory only. Nothing token-bearing reaches web storage.
    memoryLicense = lic ? { ...lic } : null;
    removeLocalUpdateLicense();
  },
};

/** Browser (non-native) builds have no keyring. They never persist a readable bearer token:
 * each credential is replaced by a one-way digest so the record still shows "present". */
export const REDACTED_TOKEN_PREFIX = "redacted:";

async function digestToken(value: string): Promise<string> {
  try {
    const bytes = new TextEncoder().encode(value);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "unavailable";
  }
}

export async function redactTokens<T extends LifecycleSdkLicense>(lic: T): Promise<T> {
  const out = { ...lic };
  for (const field of ["activationToken", "signedToken", "key"] as const) {
    const value = out[field];
    if (typeof value === "string" && value) {
      out[field] = `${REDACTED_TOKEN_PREFIX}${await digestToken(value)}`;
    }
  }
  return out;
}

export const LICENSE_HTTP_TIMEOUT_MS = 15_000;

/** fetch that aborts after a deadline. Mirrors the SDK's default transport choice. */
export function fetchWithDeadline(
  timeoutMs = LICENSE_HTTP_TIMEOUT_MS,
  pickBase: () => typeof fetch = () =>
    isTauri() ? tauriFetch : fetch,
): typeof fetch {
  return async (input, init) => {
    const base = pickBase();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const outer = init?.signal;
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener("abort", () => controller.abort(), { once: true });
    }
    try {
      return await base(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

const licenseClient = createLicenseClient({
  fetchImpl: fetchWithDeadline(),
  app: "viewright",
  host: "viewright.cc",
  appVersion: APP_VERSION,
  storage: sdkStorage,
  deviceId,
});

function localSdkLicense(): LifecycleSdkLicense | null {
  const parsed = memoryLicense;
  if (!parsed || (!parsed.key && !parsed.activationToken)) return null;
  return {
    ...parsed,
    status: parsed.status ?? "none",
    deviceId: parsed.deviceId || deviceId(),
  } as LifecycleSdkLicense;
}

// Map the shared StoredLicense <-> ViewRight's surface (updatesUntil; ViewRight's
// gate is updates-only, so tier/features are not stored).
function toVr(lic: LifecycleSdkLicense | null): StoredUpdateLicense | null {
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
    confirmationDueAt: lic.confirmationDueAt,
    entitlements: lic.entitlements,
    entitlementStage: lic.entitlementStage,
    lastRefreshedAt: lic.lastRefreshedAt,
    licenseIssuedAt: lic.licenseIssuedAt,
    licenseKind: lic.licenseKind,
    updatesUntil: lic.validUntil ?? null,
  };
}

function fromVr(lic: StoredUpdateLicense): LifecycleSdkLicense {
  return {
    status: lic.status,
    deviceId: lic.deviceId,
    activationToken: lic.activationToken,
    licenseId: lic.licenseId,
    key: lic.key,
    message: lic.message,
    signedToken: lic.signedToken,
    activatedAt: lic.activatedAt,
    confirmationDueAt: lic.confirmationDueAt,
    entitlements: lic.entitlements,
    entitlementStage: lic.entitlementStage,
    lastRefreshedAt: lic.lastRefreshedAt,
    licenseIssuedAt: lic.licenseIssuedAt,
    licenseKind: lic.licenseKind,
    validUntil: lic.updatesUntil ?? null,
  } as LifecycleSdkLicense;
}

export function cachedUpdateLicense(): StoredUpdateLicense | null {
  return inTauri() ? null : toVr(localSdkLicense());
}

export async function loadUpdateLicense(): Promise<StoredUpdateLicense | null> {
  return toVr(await licenseClient.load());
}

function lifecycleStorageError(error: unknown): LicenseLifecycleSnapshot {
  return {
    kind: "storage_error",
    isPro: false,
    message: error instanceof Error ? error.message : String(error),
  };
}

/** Native signature, expiry and anti-rollback verdict. Renderer fields never grant Pro access. */
export async function loadUpdateLicenseLifecycle(): Promise<LicenseLifecycleSnapshot> {
  if (!inTauri()) {
    const local = localSdkLicense();
    return local?.status === "active"
      ? { kind: "active_legacy", isPro: true }
      : { kind: "free", isPro: false };
  }
  try {
    return await getLicenseLifecycleSnapshot<LicenseLifecycleSnapshot>();
  } catch (error) {
    return lifecycleStorageError(error);
  }
}

/** Explicit one-time online confirmation for a provisional lifetime purchase or clock repair. */
export async function verifyUpdateLicensePurchase(): Promise<LicenseLifecycleSnapshot> {
  await deviceIdReadyOrTimeout();
  await refreshAndReanchorLicense();
  return getLicenseLifecycleSnapshot<LicenseLifecycleSnapshot>();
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

// One-time startup purge of legacy token-bearing localStorage records.
removeLocalUpdateLicense();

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
  lifecycle: LicenseLifecycleSnapshot,
): Record<string, string> | undefined {
  if (tier === "patch") return undefined;
  if (!lifecycle.isPro || license?.status !== "active" || !license.signedToken) {
    throw new Error("A current signed Pro entitlement is required to install this update.");
  }
  return { Authorization: `Bearer ${license.signedToken}` };
}

async function freshUpdateArtifactHeaders(tier: UpdateTier) {
  if (tier === "patch") return undefined;
  await deviceIdReadyOrTimeout();
  let lifecycle = await getLicenseLifecycleSnapshot<LicenseLifecycleSnapshot>();
  if (lifecycle.kind === "verification_required" || lifecycle.kind === "clock_repair_required") {
    await refreshAndReanchorLicense();
    lifecycle = await getLicenseLifecycleSnapshot<LicenseLifecycleSnapshot>();
  }
  return updateArtifactHeaders(tier, toVr(await licenseClient.load()), lifecycle);
}

// Handle to the shared orchestration client from the last foreground check. Check and install
// remain separate explicit user actions; ViewRight owns only the UI/cache adapter around it.
let pendingUpdateClient: AutoUpdateClient | null = null;
let pendingUpdateTier: UpdateTier | null = null;
let pendingExternalUpdateUrl: string | null = null;

function publicInstallerUrl(): string {
  return isMac()
    ? `${PUBLIC_INSTALLER_BASE}/viewright/installers/mac/current/ViewRight_universal.dmg`
    : `${PUBLIC_INSTALLER_BASE}/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
}

export async function openPendingExternalUpdate(): Promise<void> {
  if (pendingExternalUpdateUrl) await openExternal(pendingExternalUpdateUrl);
}

// ── Last-known-good update-check cache. A network hiccup shouldn't read as "failed" to a user
//    who successfully checked five minutes ago — surface "you're on X, last checked <time>"
//    instead, and only fall back to "failed" when there has never been a successful check. ──
export const UPDATE_CHECK_CACHE_KEY = "vr.updateCheck.v2";
// Re-checking within this window (e.g. clicking "Check for updates" twice) returns the cached
// "up to date" result without a network round-trip (applied in checkForUpdate(), from the persisted record).
const UPDATE_CHECK_DEBOUNCE_MS = 30_000;

type CachedUpdateCheck = {
  state: Extract<UpdateState, "current" | "available" | "available-external">;
  tier?: UpdateTier | null;
  version: string;
};
/** What one check produced; only the `CachedUpdateCheck` states are worth keeping. */
type UpdateCheckResult = CachedUpdateCheck | { state: "license-required" | "failed" };

const CACHEABLE_STATES = new Set<UpdateState>(["current", "available", "available-external"]);

const updateCheckCache = createPersistedCheckCache<UpdateCheckResult>({
  key: UPDATE_CHECK_CACHE_KEY,
  validate: (value): value is UpdateCheckResult => {
    const v = value as Partial<CachedUpdateCheck> | null;
    return typeof v === "object" && v !== null && CACHEABLE_STATES.has(v.state as UpdateState) && typeof v.version === "string";
  },
  shouldCache: (value) => CACHEABLE_STATES.has(value.state),
});

// The v1 record had a different shape; drop it once.
try {
  localStorage.removeItem("vr.updateCheck.v1");
} catch {
  /* ignore */
}

// Last-checked timestamp of the most recent successful (or cache-surfaced) update check, for the
// Settings UI's "last checked <time>" message.
export function lastUpdateCheckedAt(): number | null {
  return updateCheckCache.lastCheckedAt();
}

function applyCachedUpdateCheck(
  cached: CachedUpdateCheck,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
  setLatestTier?: (tier: UpdateTier | null) => void,
) {
  setLatestVersion(cached.version);
  setLatestTier?.(cached.tier ?? null);
  setUpdateState(cached.state);
}

function releaseStatusUrl(): string {
  const platform = isMac() ? "darwin" : "windows";
  return `${RELEASE_STATUS_URL}?platform=${platform}`;
}

function fetchCurrentReleaseStatus() {
  return fetchReleaseStatus(releaseStatusUrl(), fetchWithDeadline(LICENSE_HTTP_TIMEOUT_MS, () => (isTauri() ? tauriFetch : fetch)));
}

async function latestProUpdateVersion(): Promise<string | null> {
  try {
    const status = await fetchCurrentReleaseStatus();
    return status.updateVersion && isNewerVersion(status.updateVersion, APP_VERSION)
      ? status.updateVersion
      : null;
  } catch {
    return null;
  }
}

export function createViewRightUpdateClient(
  license: StoredUpdateLicense | null,
  paidUpdateEligible: boolean,
  check: CheckForUpdate,
  onStatus?: (status: AutoUpdateStatus) => void,
): AutoUpdateClient {
  return createAutoUpdateClient({
    check,
    getHeaders: () => licenseHeaders(license),
    getInstallHeaders: (tier) => freshUpdateArtifactHeaders(tier),
    getProUpdateVersion: latestProUpdateVersion,
    isEligible: (tier) =>
      tier === "patch" ||
      (tier === "update" && paidUpdateEligible && Boolean(license?.signedToken)),
    shouldAutoInstall: () => false,
    // The package relaunches after `ready`; the install flow no longer calls the process plugin itself.
    relaunch: async () => {
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    },
    relaunchAfterInstall: true,
    onStatus,
  });
}

// Step 1: check only. The shared SDK owns tier parsing, eligibility and pending-update state;
// ViewRight maps its statuses into the existing explicit-install UI and last-known-good cache.
export async function checkForUpdate(
  license: StoredUpdateLicense | null,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
  setLatestTier?: (tier: UpdateTier | null) => void,
): Promise<UpdateState> {
  pendingUpdateClient = null;
  pendingUpdateTier = null;
  pendingExternalUpdateUrl = null;

  const peeked = updateCheckCache.peek();
  const cached = peeked && CACHEABLE_STATES.has(peeked.value.state) ? (peeked.value as CachedUpdateCheck) : null;
  // Only an up-to-date result is safe to replay. An available result also needs the native
  // updater handle, which is process-local and cannot be reconstructed from localStorage.
  if (peeked && cached?.state === "current" && Date.now() - peeked.checkedAt < UPDATE_CHECK_DEBOUNCE_MS) {
    applyCachedUpdateCheck(cached, setLatestVersion, setUpdateState, setLatestTier);
    return cached.state;
  }

  setUpdateState("checking");
  const { check } = await import("@tauri-apps/plugin-updater");
  const lifecycle = await loadUpdateLicenseLifecycle();
  const client = createViewRightUpdateClient(license, lifecycle.isPro, check, (status) => {
    if (status.kind === "downloading") setUpdateState("installing");
  });
  pendingUpdateClient = client;
  let result: UpdateCheckResult & { tier?: UpdateTier | null; version?: string };
  try {
    // The freshness window is applied above, to "current" only. A thrown failure falls back
    // to the last good result (`stale-cache`) or, with none, rejects.
    const outcome = await updateCheckCache.run(
      async () => {
        const status = await client.checkOnce();
        if (status.kind === "available") {
          return status.eligible
            ? { state: "available" as const, tier: status.tier, version: status.version }
            : { state: "license-required" as const, tier: status.tier, version: status.version };
        }
        if (status.kind === "up_to_date") {
          return { state: "current" as const, tier: null, version: APP_VERSION };
        }
        if (status.kind === "error") throw new Error(status.message);
        return { state: "failed" as const };
      },
    );
    if (outcome.source === "stale-cache") {
      pendingUpdateClient = null;
      pendingUpdateTier = null;
      const last = outcome.value;
      if (last.state === "current") {
        applyCachedUpdateCheck(last as CachedUpdateCheck, setLatestVersion, setUpdateState, setLatestTier);
        return "current";
      }
      if (last.state === "available") {
        setUpdateState("failed");
        return "failed";
      }
      return checkPublicReleaseFallback(setLatestVersion, setUpdateState, setLatestTier);
    }
    result = outcome.value;
  } catch {
    pendingUpdateClient = null;
    pendingUpdateTier = null;
    return checkPublicReleaseFallback(setLatestVersion, setUpdateState, setLatestTier);
  }

  if (result.state === "available") {
    setLatestVersion(result.version ?? "");
    setLatestTier?.(result.tier ?? null);
    pendingUpdateTier = result.tier ?? null;
    setUpdateState("available");
    return "available";
  }
  if (result.state === "license-required") {
    setLatestVersion(result.version ?? "");
    setLatestTier?.(result.tier ?? null);
    pendingUpdateClient = null;
    setUpdateState("license-required");
    return "license-required";
  }
  pendingUpdateClient = null;
  pendingUpdateTier = null;
  if (result.state === "current") {
    setLatestTier?.(null);
    setUpdateState("current");
    return "current";
  }
  setUpdateState("failed");
  return "failed";
}

async function checkPublicReleaseFallback(
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
  setLatestTier?: (tier: UpdateTier | null) => void,
): Promise<UpdateState> {
  try {
    const status = await fetchCurrentReleaseStatus();
    const version = status.patchVersion?.trim() ?? "";
    if (!version || !isNewerVersion(version, APP_VERSION)) {
      if (status.updateVersion && isNewerVersion(status.updateVersion, APP_VERSION)) {
        setLatestVersion(status.updateVersion);
        setLatestTier?.("update");
        setUpdateState("license-required");
        return "license-required";
      } else {
        setUpdateState("current");
        return "current";
      }
    }

    pendingExternalUpdateUrl = publicInstallerUrl();
    setLatestVersion(version);
    setLatestTier?.(null);
    setUpdateState("available-external");
    await updateCheckCache.run(async () => ({ state: "available-external" as const, tier: null, version }));
    return "available-external";
  } catch {
    setUpdateState("failed");
    return "failed";
  }
}

// Step 2: explicit install of the update found by checkForUpdate(), then relaunch.
export async function installPendingUpdate(
  _license: StoredUpdateLicense | null,
  setUpdateState: (state: UpdateState) => void,
  setInstallError?: (message: string) => void,
): Promise<UpdateState> {
  if (!pendingUpdateClient) return "idle";
  const client = pendingUpdateClient;
  const tier = pendingUpdateTier;
  pendingUpdateClient = null;
  pendingUpdateTier = null;
  setUpdateState("installing");
  const status = await client.installAvailable();
  if (status.kind === "ready") return "installing";
  if (status.kind === "available" && !status.eligible) {
    setUpdateState("license-required");
    return "license-required";
  }
  // Any other non-ready outcome is an install failure. Surface it two ways: setInstallError feeds the
  // UI (ephemeral), and logError lands it as renderer_error in the diagnostics export (durable,
  // survives restart) — the latter is what makes a failure diagnosable after the fact, e.g. the macOS
  // "update detected but install fails" case. On a patch, also stage the public installer URL so the
  // user can recover via a manual download.
  const message =
    status.kind === "error"
      ? status.message
      : "The updater could not finish installing this release.";
  if (status.kind === "error" && tier === "patch") pendingExternalUpdateUrl = publicInstallerUrl();
  setInstallError?.(message);
  logError("update:install-failed", message);
  setUpdateState("install-failed");
  return "install-failed";
}

/** True while a manual-download installer URL is staged (public fallback or failed patch install). */
export function hasPendingExternalUpdate(): boolean {
  return pendingExternalUpdateUrl !== null;
}

/**
 * ViewRight's update flow as the function-style client `@rightkit/settings-ui` `updatesSection`
 * expects (`UpdatesAdapter`): check()/install() resolve to an `AutoUpdateStatus`. The explicit
 * check -> install split, the last-known-good cache and the public-release fallback stay in
 * checkForUpdate()/installPendingUpdate(); this only maps their UpdateState into the shared status.
 * `onChange` fires after each call so UI outside the section can re-read hasPendingExternalUpdate().
 */
export function createViewRightUpdatesAdapter(onChange?: () => void): {
  check(): Promise<AutoUpdateStatus>;
  install(): Promise<AutoUpdateStatus>;
} {
  let version = "";
  let tier: UpdateTier | null = null;
  const toStatus = (state: UpdateState, error = ""): AutoUpdateStatus => {
    switch (state) {
      case "current":
        return { kind: "up_to_date" };
      case "available":
        return { kind: "available", version, tier, eligible: true };
      case "license-required":
        return { kind: "available", version, tier, eligible: false, reason: "pro_required" };
      case "available-external":
        return { kind: "deferred", version, tier: null, reason: "manual_download" };
      case "installing":
        return { kind: "ready", version, tier };
      case "install-failed":
        return { kind: "error", message: error || "The updater could not finish installing this release." };
      case "failed":
        return { kind: "error", message: "Couldn't check releases." };
      default:
        return { kind: "idle" };
    }
  };
  return {
    async check() {
      try {
        const state = await checkForUpdate(
          await loadUpdateLicense(),
          (v) => (version = v),
          () => {},
          (t) => (tier = t),
        );
        return toStatus(state);
      } finally {
        onChange?.();
      }
    },
    async install() {
      let error = "";
      try {
        const state = await installPendingUpdate(null, () => {}, (m) => (error = m));
        return state === "idle"
          ? { kind: "error", message: "No update is ready to install. Check for updates first." }
          : toStatus(state, error);
      } finally {
        onChange?.();
      }
    },
  };
}

export async function checkForBackgroundUpdate(): Promise<{
  version: string;
  tier: UpdateTier | null;
} | null> {
  const { check } = await import("@tauri-apps/plugin-updater");
  // Startup checks must remain public: reading Keychain-backed license/device state here makes
  // ordinary dev launches prompt for credentials. Paid updates stay behind Settings' explicit check.
  const status = await createViewRightUpdateClient(null, false, check).checkOnce();
  return status.kind === "available" && status.eligible
    ? { version: status.version, tier: status.tier }
    : null;
}

export async function activateUpdateLicense(key: string): Promise<StoredUpdateLicense> {
  // Await the keyring reconcile FIRST — activating against a throwaway sync UUID (before the
  // keyring round-trip lands) burns a device seat on a value that's about to be replaced.
  // Bounded by deviceIdReadyOrTimeout(); a slow/unavailable secure store fails closed.
  await deviceIdReadyOrTimeout();
  // Exchange the key via the shared client (POSTs viewright.cc/v1/licenses/activate
  // and persists the result); map back to ViewRight's surface. Same canonical
  // semantics as before: status==="active" is the only success; 404 -> "not live".
  const activated = toVr(await licenseClient.activate(key)) as StoredUpdateLicense;
  if (inTauri() && activated.status === "active") {
    const lifecycle = await getLicenseLifecycleSnapshot<LicenseLifecycleSnapshot>();
    if (!lifecycle.isPro) {
      const failed: StoredUpdateLicense = {
        ...activated,
        status: "invalid",
        message:
          lifecycle.message ?? "Activation did not include a valid signed paid-update entitlement.",
      };
      await sdkStorage.set(fromVr(failed));
      return failed;
    }
  }
  return activated;
}

/** Package semver compare, but an unparseable version never counts as newer (it throws on garbage). */
function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return semverIsNewer(candidate, current);
  } catch {
    return false;
  }
}
