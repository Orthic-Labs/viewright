// Last-known-good cache for an update check, persisted in localStorage. @rightkit/app-update
// ships `createCheckGate` (in-memory debounce, no persistence, no stale fallback); a network hiccup
// must not read as "failed" to a user who checked successfully earlier, so ViewRight keeps this.

export interface PersistedCheckCacheOptions<T> {
  key: string;
  minIntervalMs: number;
  validate: (value: unknown) => value is T;
  shouldCache: (value: T) => boolean;
}

export type PersistedCheckOutcome<T> = { value: T; source: "fresh" | "cache" | "stale-cache" };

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
    /** Run `fn` unless a cached result is fresh (and `force` is off). A throw falls back to the last good result. */
    async run(fn: () => Promise<T>, runOptions: { force?: boolean } = {}): Promise<PersistedCheckOutcome<T>> {
      const cached = peek();
      if (!runOptions.force && cached && Date.now() - cached.checkedAt < options.minIntervalMs) {
        return { value: cached.value, source: "cache" };
      }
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
