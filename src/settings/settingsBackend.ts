import type { SettingsBackend, SettingsSnapshot, SettingsValues } from "@rightkit/settings-ui";

/** The ports the backend needs. `read` / `write` are the native settings document commands and
 *  reject on failure; the cache is the synchronous boot copy in localStorage. */
export interface SettingsBackendDeps {
  read(): Promise<string | null>;
  write(raw: string): Promise<void>;
  /** Forward migrations plus defaults over a raw JSON payload (the app schema lives in settings.tsx). */
  migrate(raw: string): SettingsValues;
  readCache(): string | null;
  writeCache(values: SettingsValues): void;
}

/**
 * `SettingsBackend` over ViewRight's native settings commands (`rightkit-app-settings` Document).
 *
 * - The native document is authoritative. `load()` reads it once (memoised); only when it holds
 *   nothing does the boot cache seed it, so an upgrade from the localStorage-only era keeps data.
 * - Every write waits for that first read and merges onto what was read, so an early change can
 *   never overwrite settings the app has not read yet. If the read failed, writes are refused and
 *   the error reaches the caller (no silent second store, no write over unread data).
 * - The boot cache is written only after a native commit.
 * - The native commands carry no revision, so `revision` is a local counter and `expectedRevision`
 *   is not enforced; ViewRight is the only writer of this document.
 */
export function createSettingsBackend(
  deps: SettingsBackendDeps,
  initial?: SettingsValues,
): SettingsBackend {
  let current: SettingsValues | null = initial ?? null;
  let revision = 0;
  let hydration: Promise<void> | null = null;

  const hydrate = (): Promise<void> => {
    hydration ??= (async () => {
      const raw = await deps.read();
      if (raw != null) {
        current = deps.migrate(raw);
        deps.writeCache(current);
        return;
      }
      const cached = deps.readCache();
      current = deps.migrate(cached ?? "{}");
      if (cached != null) await deps.write(JSON.stringify(current));
      deps.writeCache(current);
    })().catch((error: unknown) => {
      hydration = null; // a later load or write retries the read
      throw error;
    });
    return hydration;
  };

  const snapshot = (): SettingsSnapshot => ({ values: current ?? {}, revision });

  return {
    async load() {
      await hydrate();
      return snapshot();
    },
    async patch(patch) {
      await hydrate();
      const next: SettingsValues = { ...current };
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete next[key];
        else next[key] = value;
      }
      await deps.write(JSON.stringify(next));
      current = next;
      revision += 1;
      deps.writeCache(next);
      return snapshot();
    },
  };
}
