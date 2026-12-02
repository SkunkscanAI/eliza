import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("drizzle-orm", () => ({
  sql: { raw: (text: string) => ({ __sql: text, queryChunks: [text] }) },
}));
vi.mock("../email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));
vi.mock("../chains/registry", () => ({
  requireBlockchainConnector: () => ({
    validateAddress: async (address: string) => ({
      status: "success",
      data: { isValid: address !== "not-a-wallet" },
      warnings: [],
    }),
  }),
}));

import {
  assertBudgetAvailable,
  recordBlockchairUnits,
  resetBudgetStateForTests,
} from "./blockchairBudget";
import {
  BUSY_MESSAGE,
  clearCheckCacheForTests,
  runGuardedCheck,
} from "./checkGuard";
import { getEnabledChains, isChainEnabled } from "./config";
import { resetVisitorLimits } from "./visitorLimits";

const anon = { ip: "203.0.113.5", userId: null };
const ADDRESS = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";

function investigator(result: { status: string } = { status: "supported" }) {
  return vi.fn(async () => result);
}

beforeEach(() => {
  resetVisitorLimits();
  clearCheckCacheForTests();
  resetBudgetStateForTests();
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100";
});
afterEach(() => {
  delete process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET;
  delete process.env.SKUNKSCAN_ENABLED_CHAINS;
  delete process.env.SKUNKSCAN_CHECKS_PER_MINUTE;
});

describe("runGuardedCheck", () => {
  it("a cache hit uses no daily quota but still counts toward the burst limit", async () => {
    process.env.SKUNKSCAN_CHECKS_PER_MINUTE = "4";
    const investigate = investigator();
    const run = () =>
      runGuardedCheck({
        visitor: anon,
        chain: "bitcoin",
        address: ADDRESS,
        investigate,
      });

    const first = await run();
    expect(first.limited === false && first.cached).toBe(false);

    // Trust Check then Full report: 2nd and 3rd come from the cache for free...
    const second = await run();
    const third = await run();
    expect(second.limited === false && second.cached).toBe(true);
    expect(third.limited === false && third.cached).toBe(true);
    expect(investigate).toHaveBeenCalledTimes(1);

    // ...and the daily allowance (2) is still there for a different wallet.
    const other = await runGuardedCheck({
      visitor: anon,
      chain: "bitcoin",
      address: "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
      investigate,
    });
    expect(other.limited).toBe(false);

    // Burst: 4 allowed per minute, the 5th request is refused even though it
    // would have been a cache hit.
    const fifth = await run();
    expect(fifth.limited).toBe(true);
    if (fifth.limited) {
      expect(fifth.status).toBe(429);
      expect(fifth.body.message).toContain("a minute");
    }
  });

  it("refuses a third fresh check from the same network with a register nudge", async () => {
    const investigate = investigator();
    const addresses = [
      ADDRESS,
      "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
      "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
    ];
    const outcomes: Awaited<
      ReturnType<typeof runGuardedCheck<{ status: string }>>
    >[] = [];
    for (const address of addresses) {
      outcomes.push(
        await runGuardedCheck({
          visitor: anon,
          chain: "bitcoin",
          address,
          investigate,
        }),
      );
    }
    expect(outcomes[0].limited).toBe(false);
    expect(outcomes[1].limited).toBe(false);
    const third = outcomes[2];
    expect(third.limited).toBe(true);
    if (third.limited) {
      expect(third.status).toBe(429);
      expect(third.body.error).toBe("rate_limited");
      expect(third.body.message).toMatch(
        /^The free checks from your network are used up for today \(2 per day\)\. Create a free account to get 5 checks a day\. They reset in about 24 hours \(at \d\d:\d\d UTC\)\.$/,
      );
      expect(third.body.action).toEqual({
        label: "Create a free account",
        href: "/register",
      });
    }
    expect(investigate).toHaveBeenCalledTimes(2);
  });

  it("a malformed address uses no quota and no budget", async () => {
    const investigate = investigator({ status: "error" });
    for (let i = 0; i < 6; i++) {
      const outcome = await runGuardedCheck({
        visitor: { ip: `198.51.100.${i}`, userId: null },
        chain: "bitcoin",
        address: "not-a-wallet",
        investigate,
      });
      expect(outcome.limited).toBe(false);
    }
    // Same visitor, still has their full allowance.
    const good = await runGuardedCheck({
      visitor: anon,
      chain: "bitcoin",
      address: ADDRESS,
      investigate: investigator(),
    });
    expect(good.limited).toBe(false);
  });

  it("answers 'busy, try again tomorrow' with 503 once the budget is used up, but still serves cached results", async () => {
    const investigate = investigator();
    await runGuardedCheck({
      visitor: anon,
      chain: "bitcoin",
      address: ADDRESS,
      investigate,
    });

    await recordBlockchairUnits(100);

    const fresh = await runGuardedCheck({
      visitor: { ip: "198.51.100.9", userId: null },
      chain: "bitcoin",
      address: "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
      investigate,
    });
    expect(fresh.limited).toBe(true);
    if (fresh.limited) {
      expect(fresh.status).toBe(503);
      expect(fresh.body.error).toBe("service_busy");
      expect(fresh.body.message).toBe(BUSY_MESSAGE);
      expect(fresh.body.action).toBeUndefined();
    }

    const cached = await runGuardedCheck({
      visitor: { ip: "198.51.100.10", userId: null },
      chain: "bitcoin",
      address: ADDRESS,
      investigate,
    });
    expect(cached.limited).toBe(false);
  });

  it("an investigation cut off by the budget mid-way is a 503 and is not cached", async () => {
    process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100";
    await recordBlockchairUnits(99);
    const partial = vi.fn(async () => {
      await recordBlockchairUnits(1); // the call that uses up the budget
      try {
        assertBudgetAvailable(); // the next Blockchair call is refused...
      } catch {
        // ...and the investigation swallows it into a partial result
      }
      return { status: "supported" };
    });

    const outcome = await runGuardedCheck({
      visitor: anon,
      chain: "bitcoin",
      address: ADDRESS,
      investigate: partial,
    });
    expect(outcome.limited).toBe(true);
    if (outcome.limited) expect(outcome.status).toBe(503);

    resetBudgetStateForTests();
    const retry = await runGuardedCheck({
      visitor: { ip: "198.51.100.77", userId: null },
      chain: "bitcoin",
      address: ADDRESS,
      investigate: investigator(),
    });
    expect(retry.limited).toBe(false);
    if (!retry.limited) expect(retry.cached).toBe(false);
  });

  it("does not cache an error result", async () => {
    const investigate = investigator({ status: "error" });
    await runGuardedCheck({
      visitor: anon,
      chain: "bitcoin",
      address: ADDRESS,
      investigate,
    });
    await runGuardedCheck({
      visitor: { ip: "198.51.100.3", userId: null },
      chain: "bitcoin",
      address: ADDRESS,
      investigate,
    });
    expect(investigate).toHaveBeenCalledTimes(2);
  });
});

describe("chain gate", () => {
  it("accepts only bitcoin by default", () => {
    expect(getEnabledChains()).toEqual(["bitcoin"]);
    expect(isChainEnabled("bitcoin")).toBe(true);
    expect(isChainEnabled("ethereum")).toBe(false);
    expect(isChainEnabled("solana")).toBe(false);
  });

  it("can be re-enabled with SKUNKSCAN_ENABLED_CHAINS", () => {
    process.env.SKUNKSCAN_ENABLED_CHAINS = "bitcoin, Ethereum, nonsense";
    expect(getEnabledChains()).toEqual(["ethereum", "bitcoin"]);
    expect(isChainEnabled("ethereum")).toBe(true);
    expect(isChainEnabled("solana")).toBe(false);
  });
});
