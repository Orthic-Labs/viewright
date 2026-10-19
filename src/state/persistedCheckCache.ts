// Last-known-good record of an update check, persisted in localStorage. This is an app-owned
// ownership exception (docs/rightkit-exceptions/M18.md, entry m18-update-check-lkg-cache):
// @rightkit/app-update's `createCheckGate` is an in-memory debounce, so it neither survives a
// restart nor falls back to the last good result when a check throws.

export interface PersistedCheckCacheOptions<T> {
  key: string;
  validate: (value: unknown) => value is T;
  shouldCache: (value: T) => boolean;
}

export type PersistedCheckOutcome<T> = { value: T; source: "fresh" | "stale-cache" };

export function createPersistedCheckCache<T>(options: PersistedCheckCacheOptions<T>) {
  let lastCheckedAtMs: number | null = null;

  function peek(): { value: T; checkedAt: number } | null {
    try {
      const raw = localStorage.getItem(options.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { checkedAt?: unknown; value?: unknown } | null;
      if (!parsed || typeof parsed.checkedAt !== "number" || !options.validate(parsed.value)) {
        return null;
      }
      lastCheckedAtMs ??= parsed.checkedAt;
      return { value: parsed.value, checkedAt: parsed.checkedAt };
    } catch {
      return null;
    }
  }

  function store(value: T) {
    lastCheckedAtMs = Date.now();
    try {
      localStorage.setItem(options.key, JSON.stringify({ checkedAt: lastCheckedAtMs, value }));
    } catch {
      /* best-effort */
    }
  }

  return {
    peek,
    lastCheckedAt: () => lastCheckedAtMs ?? peek()?.checkedAt ?? null,
    /** Run `fn` (always a real check). A throw falls back to the last good result, or rethrows when none. */
    async run(fn: () => Promise<T>): Promise<PersistedCheckOutcome<T>> {
      const cached = peek();
      try {
        const value = await fn();
        if (options.shouldCache(value)) store(value);
        return { value, source: "fresh" };
      } catch (error) {
        if (cached) return { value: cached.value, source: "stale-cache" };
        throw error;
      }
    },
  };
}
