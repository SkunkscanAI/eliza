import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCacheKey,
  InvestigationCache,
  normalizeCacheAddress,
} from "./investigationCache";

afterEach(() => {
  vi.useRealTimers();
  delete process.env.SKUNKSCAN_RESULT_CACHE_TTL_SECONDS;
});

describe("cache key", () => {
  it("lower-cases only bech32 (bc1...) addresses", () => {
    expect(
      normalizeCacheAddress("BC1QXY2KGDYGJRSQTZQ2N0YRF2493P83KKFJHX0WLH"),
    ).toBe("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh");
    expect(
      normalizeCacheAddress("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"),
    ).toBe("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh");
  });

  it("leaves base58 addresses and xpubs exactly as given", () => {
    const legacy = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
    expect(normalizeCacheAddress(legacy)).toBe(legacy);
    expect(normalizeCacheAddress(`  ${legacy} `)).toBe(legacy);
    expect(normalizeCacheAddress("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")).toBe(
      "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
    );
    expect(buildCacheKey("bitcoin", legacy)).toBe(`bitcoin:${legacy}`);
  });

  it("contains only chain and address", () => {
    expect(buildCacheKey("bitcoin", "bc1qabc")).toBe("bitcoin:bc1qabc");
  });
});

describe("InvestigationCache", () => {
  it("serves a stored result for 10 minutes, then expires it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    const cache = new InvestigationCache<string>();

    return cache
      .run(
        "k",
        async () => "value",
        () => true,
      )
      .then(() => {
        expect(cache.lookup("k")).toEqual({ kind: "hit", value: "value" });

        vi.setSystemTime(new Date("2026-12-01T10:09:59Z"));
        expect(cache.lookup("k").kind).toBe("hit");

        vi.setSystemTime(new Date("2026-12-01T10:10:01Z"));
        expect(cache.lookup("k").kind).toBe("miss");
      });
  });

  it("does not store values the caller rejects (errors, budget stops)", async () => {
    const cache = new InvestigationCache<string>();
    await cache.run(
      "k",
      async () => "error",
      (value) => value !== "error",
    );
    expect(cache.lookup("k").kind).toBe("miss");
  });

  it("does not cache a thrown failure", async () => {
    const cache = new InvestigationCache<string>();
    await expect(
      cache.run(
        "k",
        async () => {
          throw new Error("boom");
        },
        () => true,
      ),
    ).rejects.toThrow("boom");
    expect(cache.lookup("k").kind).toBe("miss");
  });

  it("shares one in-flight run between identical simultaneous requests", async () => {
    const cache = new InvestigationCache<string>();
    let release: (value: string) => void = () => {};
    const work = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );

    const first = cache.run("k", work, () => true);
    expect(cache.lookup("k").kind).toBe("inflight");
    const second = cache.run("k", work, () => true);
    release("done");

    await expect(first).resolves.toBe("done");
    await expect(second).resolves.toBe("done");
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("honours SKUNKSCAN_RESULT_CACHE_TTL_SECONDS", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    process.env.SKUNKSCAN_RESULT_CACHE_TTL_SECONDS = "30";
    const cache = new InvestigationCache<string>();
    await cache.run(
      "k",
      async () => "v",
      () => true,
    );
    vi.setSystemTime(new Date("2026-12-01T10:00:31Z"));
    expect(cache.lookup("k").kind).toBe("miss");
  });
});
