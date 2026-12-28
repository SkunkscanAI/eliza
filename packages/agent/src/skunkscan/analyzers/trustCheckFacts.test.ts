import { describe, expect, it } from "vitest";
import type { WalletInvestigationResult } from "../types";
import { buildTrustCheckCard, buildTrustCheckFacts } from "./trustCheckCard";

// 2021-05-10 and 2026-11-30 (UTC).
const FIRST = 1620604800;
const LAST = 1796000000;

function result(overrides: Partial<WalletInvestigationResult> = {}): WalletInvestigationResult {
  return {
    chain: "bitcoin",
    address: "1BoatSLRHtKNngkdXEeobR76b53LETtpyT",
    status: "supported",
    summary: "Wallet found.",
    warnings: [],
    balance: { nativeAmount: 0.12345678, nativeSymbol: "BTC", rawAmount: 12345678 },
    portfolio: { estimatedTotalUsdValue: 11111.11 },
    age: { firstKnownTransactionAt: FIRST, classification: "veteran" },
    activity: {
      recentTransactionCount: 12,
      failedTransactionCount: 0,
      lastActiveAt: LAST,
      activityLevel: "medium",
    },
    transactionCountSample: 12,
    ...overrides,
  } as unknown as WalletInvestigationResult;
}

describe("free box facts (Bitcoin)", () => {
  it("carries the balance, dates and how many transactions were looked at", () => {
    expect(buildTrustCheckFacts(result())).toEqual({
      balanceBtc: "0.12345678",
      balanceUsd: 11111,
      firstSeenDate: "2021-05-10",
      lastActivityDate: "2026-11-30",
      transactionsLooked: 12,
      transactionReadLimit: 1000,
    });
  });

  it("trims trailing zeros but keeps a real zero balance", () => {
    const balance = (nativeAmount: number) =>
      buildTrustCheckFacts(result({ balance: { nativeAmount, nativeSymbol: "BTC", rawAmount: 0 } }))
        ?.balanceBtc;
    expect(balance(1)).toBe("1");
    expect(balance(10.5)).toBe("10.5");
    expect(balance(100)).toBe("100");
    expect(balance(0.1)).toBe("0.1");
    expect(balance(0)).toBe("0");
  });

  it("leaves out every fact whose data is missing - never a zero or a guess", () => {
    const facts = buildTrustCheckFacts(
      result({
        balance: undefined,
        portfolio: undefined,
        age: { classification: "unknown" },
        activity: { recentTransactionCount: 0, failedTransactionCount: 0, activityLevel: "none" },
        transactionCountSample: 0,
      }),
    );
    expect(facts).toBeUndefined();
  });

  it("leaves out only what is missing", () => {
    const facts = buildTrustCheckFacts(
      result({ portfolio: { estimatedTotalUsdValue: null } as never, age: { firstKnownTransactionAt: null, classification: "unknown" } }),
    );
    expect(facts).toEqual({
      balanceBtc: "0.12345678",
      lastActivityDate: "2026-11-30",
      transactionsLooked: 12,
      transactionReadLimit: 1000,
    });
    expect(facts).not.toHaveProperty("balanceUsd");
    expect(facts).not.toHaveProperty("firstSeenDate");
  });

  it("ignores impossible dates and counts", () => {
    const facts = buildTrustCheckFacts(
      result({
        age: { firstKnownTransactionAt: 0, classification: "unknown" },
        activity: { recentTransactionCount: 1, failedTransactionCount: 0, lastActiveAt: Number.NaN, activityLevel: "low" },
        transactionCountSample: -3,
      }),
    );
    expect(facts).toEqual({ balanceBtc: "0.12345678", balanceUsd: 11111 });
  });

  it("is absent for other chains and for failed checks", () => {
    expect(buildTrustCheckFacts(result({ chain: "ethereum" }))).toBeUndefined();
    expect(buildTrustCheckFacts(result({ status: "error" }))).toBeUndefined();
  });

  it("is on the card for every tier, and carries no judgement words", () => {
    const card = buildTrustCheckCard(result());
    expect(card.facts?.balanceBtc).toBe("0.12345678");
    expect(JSON.stringify(card.facts)).not.toMatch(/good|risky|trusted|safe/i);
  });
});
