/**
 * Short-lived in-memory cache of finished investigations, plus coalescing of
 * identical requests that arrive while one is already running. Keyed on chain
 * and address ONLY - no account, IP or any visitor data is part of the key or
 * the stored value (investigateWallet's result is not visitor-specific).
 *
 * Only successful results are cached; errors and budget stops never are.
 */
import { getAbuseConfig } from "./config";

const MAX_ENTRIES = 500;

type CacheEntry<T> = { value: T; expiresAt: number };

/**
 * Bech32 addresses (bc1...) are case-insensitive, so they are lower-cased to
 * share a cache entry. Base58 addresses ARE case-sensitive and are left as is.
 */
export function normalizeCacheAddress(address: string): string {
  const trimmed = address.trim();
  return /^bc1/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;
}

export function buildCacheKey(chain: string, address: string): string {
  return `${chain}:${normalizeCacheAddress(address)}`;
}

export type CacheLookup<T> =
  | { kind: "hit"; value: T }
  | { kind: "inflight"; promise: Promise<T> }
  | { kind: "miss" };

export class InvestigationCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();

  lookup(key: string, now = Date.now()): CacheLookup<T> {
    const entry = this.entries.get(key);
    if (entry) {
      if (now < entry.expiresAt) return { kind: "hit", value: entry.value };
      this.entries.delete(key);
    }
    const pending = this.inflight.get(key);
    if (pending) return { kind: "inflight", promise: pending };
    return { kind: "miss" };
  }

  /**
   * Runs `work` as the one in-flight computation for this key. `shouldCache`
   * decides whether the finished value is stored.
   */
  run(
    key: string,
    work: () => Promise<T>,
    shouldCache: (value: T) => boolean,
  ): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing;

    const promise = work()
      .then((value) => {
        if (shouldCache(value)) this.store(key, value);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  private store(key: string, value: T, now = Date.now()): void {
    if (this.entries.size >= MAX_ENTRIES) {
      for (const [entryKey, entry] of this.entries) {
        if (now >= entry.expiresAt) this.entries.delete(entryKey);
      }
      // Still full: drop the oldest insertion (Map keeps insertion order).
      if (this.entries.size >= MAX_ENTRIES) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) this.entries.delete(oldest);
      }
    }
    this.entries.set(key, {
      value,
      expiresAt: now + getAbuseConfig().resultCacheTtlMs,
    });
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }
}
