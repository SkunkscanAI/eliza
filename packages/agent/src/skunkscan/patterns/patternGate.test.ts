/**
 * Pattern detection is off unless SKUNKSCAN_PATTERN_ALERTS_CHAINS lists the
 * chain. Runs the whole investigation against a fake Blockchair with a wallet
 * that receives once and spends it all two days later (the ordinary shape the
 * old rule flagged as raise-and-drain).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeWalletPatternAlerts } from "../analyzers/patternAlerts";
import { buildTrustCheckCard } from "../analyzers/trustCheckCard";
import type { RuntimeDb } from "../candidates/sql";
import { investigateWallet } from "../wallet";

vi.mock("drizzle-orm", () => ({
  sql: { raw: (text: string) => ({ __sql: text, queryChunks: [text] }) },
}));

const WALLET = "1SweptWa11et111111111111111111111A";
const FUNDER = "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2";
const DESTINATION = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";
const RECEIVE = { hash: "a".repeat(64), time: "2025-03-01 10:00:00" };
const SPEND = { hash: "b".repeat(64), time: "2025-03-03 10:00:00" };

const fakeBlockchair = (async (input: unknown) => {
  const url = new URL(String(input));
  if (url.hostname !== "api.blockchair.com") return new Response("");
  const context = { request_cost: 1, market_price_usd: 90_000 };
  const path = url.pathname.replace("/bitcoin", "");
  if (path.startsWith("/dashboards/address/")) {
    return Response.json({
      data: {
        [WALLET]: {
          address: {
            balance: 0,
            transaction_count: 2,
            first_seen_receiving: RECEIVE.time,
            last_seen_receiving: RECEIVE.time,
            first_seen_spending: SPEND.time,
            last_seen_spending: SPEND.time,
          },
          transactions: [
            { ...SPEND, block_id: 2, balance_change: -100_000_000 },
            { ...RECEIVE, block_id: 1, balance_change: 100_000_000 },
          ],
        },
      },
      context,
    });
  }
  if (path.startsWith("/dashboards/transactions/")) {
    return Response.json({
      data: {
        [RECEIVE.hash]: {
          transaction: RECEIVE,
          inputs: [{ recipient: FUNDER, value: 100_000_000 }],
          outputs: [{ recipient: WALLET, value: 100_000_000 }],
        },
        [SPEND.hash]: {
          transaction: SPEND,
          inputs: [{ recipient: WALLET, value: 100_000_000 }],
          outputs: [{ recipient: DESTINATION, value: 99_990_000 }],
        },
      },
      context,
    });
  }
  return Response.json({ data: {}, context });
}) as unknown as typeof fetch;

/** A database holding a pending candidate for this wallet; records every query. */
function dbWithPendingRow() {
  const queries: string[] = [];
  const db = {
    execute: async (query: { __sql?: string }) => {
      queries.push(query.__sql ?? "");
      return [
        {
          id: "11111111-1111-1111-1111-111111111111",
          chain: "bitcoin",
          address: WALLET,
          patterns: ["raise_and_drain"],
          evidence: {
            drainRatio: 5.89,
            hoursBetweenInboundAndOutbound: 120,
            dormancyDays: 2394,
          },
          has_known_label_match: false,
          label_matches: [],
          review_status: "pending",
          reviewed_by: null,
          reviewed_at: null,
          review_notes: null,
          created_at: "2026-11-30T10:00:00Z",
        },
      ];
    },
  } as unknown as RuntimeDb;
  return { db, queries };
}

beforeEach(() => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  vi.stubGlobal("fetch", fakeBlockchair);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SKUNKSCAN_PATTERN_ALERTS_CHAINS;
});

describe("off by default", () => {
  it("never reads a stored candidate, pending or otherwise", async () => {
    const { db, queries } = dbWithPendingRow();
    await expect(
      analyzeWalletPatternAlerts("bitcoin", WALLET, [], db),
    ).resolves.toEqual([]);
    expect(queries).toEqual([]);
  });

  it("a swept wallet with a stored pending row is not high_risk, shows nothing, and touches no database", async () => {
    const { db, queries } = dbWithPendingRow();
    const result = await investigateWallet("bitcoin", WALLET, { db });

    expect(result.status).toBe("supported");
    expect(result.patternDetectionRan).toBe(false);
    expect(result.patternAlerts).toEqual([]);
    expect(result.executiveVerdict?.verdict).not.toBe("high_risk");
    expect(JSON.stringify(result)).not.toMatch(
      /behavioral scam pattern|raise_and_drain|drained within/i,
    );
    expect(queries).toEqual([]);

    const card = buildTrustCheckCard(result);
    expect(card.patternDetectionRan).toBe(false);
    expect(card.patternAlerts).toEqual([]);
    expect(card.tier).not.toBe("red");
  });
});

describe("when explicitly enabled", () => {
  it("the same wallet does match (so the test above is meaningful)", async () => {
    process.env.SKUNKSCAN_PATTERN_ALERTS_CHAINS = "bitcoin";
    const result = await investigateWallet("bitcoin", WALLET, {});
    expect(result.patternDetectionRan).toBe(true);
    expect(result.patternAlerts).toHaveLength(1);
    expect(result.executiveVerdict?.verdict).toBe("high_risk");
  });

  it("is per chain", async () => {
    process.env.SKUNKSCAN_PATTERN_ALERTS_CHAINS = "ethereum";
    const result = await investigateWallet("bitcoin", WALLET, {});
    expect(result.patternDetectionRan).toBe(false);
    expect(result.patternAlerts).toEqual([]);
  });
});
