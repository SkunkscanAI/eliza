/**
 * The finished Bitcoin report data for each result type. Runs the whole
 * investigation against a fake Blockchair whose sanctions list holds the
 * addresses used below.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));

import { createFakeBlockchair, UNLABELLED_SENDER } from "../__fixtures__/fakeBlockchair";
import { resetBudgetStateForTests } from "../abuse/blockchairBudget";
import { resetDashboardMemoForTests, resetMarketPriceCacheForTests } from "../blockchair";
import {
  ensureSanctionsRegistryStarted,
  getSanctionsStartupState,
  resetSanctionsRegistryForTests,
} from "../exposure/sanctionsRegistry";
import type { WalletInvestigationResult } from "../types";
import { investigateWallet } from "../wallet";
import {
  BITCOIN_LIMITATIONS,
  finishBitcoinReport,
  LISTED_SENDER_HEADLINE,
} from "./bitcoinReport";
import { buildTrustCheckCard } from "./trustCheckCard";
import {
  BITCOIN_HEADLINES,
  incompleteHeadline,
  NO_SCAM_LIST,
} from "./bitcoinWording";
import { listedSenderNote, matchHeadline } from "./sanctionsListWording";

const LISTED_SENDER_NOTE = listedSenderNote([{} as never]);
const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";
const LISTED_SELF = "1CounterpartyXXXXXXXXXXXXXXXUWLpVr";
// Only ever sends funds to the checked address in the fixture.
const SENDER = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";
const UNTRUE =
  /exposure level|manual review|adverse media status|risk level is|trust level is|smart-money|DeFi protocol|token\(s\)/i;

beforeAll(() => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
});
afterEach(() => vi.unstubAllGlobals());

const TOKEN_LINE =
  "Bitcoin has no tokens, so we do not show a token list. We do not cover Ordinals or BRC-20, which are other kinds of items recorded on Bitcoin.";
const EXCHANGE_LINE =
  "We can recognise only a few exchanges' main holding addresses (Binance and Bitfinex), not the separate deposit address each customer gets. So many exchange-linked addresses appear with no label.";
const XPUB_LINE =
  "This report was made from an extended public key (xpub, ypub or zpub), a code that covers many addresses of one wallet. We look only at the addresses our data provider, Blockchair, found in its scan, so some may be missing. Totals cover all the found addresses together.";
const PLAIN_LIMITATIONS = [...BITCOIN_LIMITATIONS, TOKEN_LINE, EXCHANGE_LINE];
const XPUB = `xpub${"6".repeat(107)}`;

async function report(
  address: string,
  sanctioned: string[],
  total = 12,
  failBatches: number[] = [],
): Promise<WalletInvestigationResult> {
  vi.stubGlobal(
    "fetch",
    createFakeBlockchair([{ address, total, firstSenders: [UNLABELLED_SENDER] }], {
      sanctioned,
      failBatches,
    }).fetch,
  );
  resetSanctionsRegistryForTests();
  if (sanctioned.length > 0) {
    ensureSanctionsRegistryStarted();
    await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));
  }
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  return investigateWallet("bitcoin", address, {});
}

function expectOnlyRealContent(result: WalletInvestigationResult) {
  expect(result.evidenceRecords?.map((r) => r.id).sort()).toEqual([
    "activity-summary",
    "compliance-screening",
    "exposure-summary",
    "funding-assessment",
    "relationship-summary",
    "wallet-age",
    "wallet-dormancy",
  ]);
  const shown = JSON.stringify([
    result.evidenceRecords,
    result.evidence,
    result.executiveVerdict?.headline,
    result.executiveVerdict?.why,
    result.executiveVerdict?.suggestedAction,
    result.sanctionsScreening,
  ]);
  expect(shown).not.toMatch(UNTRUE);
  expect(result.sanctionsScreening?.scamListNote).toBe(NO_SCAM_LIST);
  expect(result.complianceScreening?.adverseMediaStatus).toBe("not_screened");
  // Old fields are still sent.
  expect(result.skunkScore).toBeDefined();
  expect(result.trust).toBeDefined();
  expect(result.risk).toBeDefined();
  expect(result.complianceScreening?.scamStatus).toBeDefined();
}

describe("finished Bitcoin report", () => {
  it("lists the plain limits first, then only what they do not cover", async () => {
    // More transactions than are read in detail: no extra line for that.
    const single = await report(ADDRESS, [SENDER], 150);
    expect(single.warnings).toEqual(PLAIN_LIMITATIONS);

    const xpub = await report(XPUB, [SENDER]);
    expect(xpub.warnings).toEqual([...PLAIN_LIMITATIONS, XPUB_LINE]);
  });

  it("says how many transactions were listed and read in detail", async () => {
    for (const [total, sentence] of [
      [12, "We listed 12 transactions and read all of them in detail."],
      [150, "We listed 150 transactions and read the newest 100 in detail."],
    ] as const) {
      const result = await report(ADDRESS, [SENDER], total);
      expect(
        result.evidenceRecords?.find((r) => r.id === "activity-summary")?.fact,
      ).toBe(sentence);
    }
  });

  const fact = (result: WalletInvestigationResult, id: string) =>
    result.evidenceRecords?.find((r) => r.id === id)?.fact;
  const ELSEWHERE = ["1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF"];

  it("every batch read: no note anywhere", async () => {
    const result = await report(ADDRESS, ELSEWHERE, 150);
    expect(result.unreadNote).toBeUndefined();
    expect(buildTrustCheckCard(result).unreadNote).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("could not read");
  });

  it("a failed batch: says how many were missed, next to the no-match line", async () => {
    const result = await report(ADDRESS, ELSEWHERE, 150, [0]);
    const note =
      "We could not read 10 of the 101 transactions we meant to read in detail, so this result may have missed connections or a listed address.";
    expect(result.unreadNote).toBe(note);
    expect(buildTrustCheckCard(result).unreadNote).toBe(note);
    expect(result.warnings).toEqual([note, ...PLAIN_LIMITATIONS]);
    expect(fact(result, "activity-summary")).toBe(`We listed 150 transactions. ${note}`);
    expect(result.sanctionsScreening?.summary).toContain("in what we could check");
    expect(result.sanctionsScreening?.summary).toContain(note);
    expect(fact(result, "exposure-summary")).toBe(result.sanctionsScreening?.summary);
    // The verdict itself is unchanged.
    expect(result.executiveVerdict?.verdict).toBe("low_risk");
  });

  it("a failed first transaction: does not say there was no sender", async () => {
    const result = await report(ADDRESS, ELSEWHERE, 150, [10]);
    expect(result.unreadNote).toContain("could not read 1 of the 101 transactions");
    expect(fact(result, "funding-assessment")).toBe(
      "We could not read the first transaction, so its sender is not known.",
    );
  });

  it("green: says no match, in one sentence", async () => {
    // A listed address that has nothing to do with this one.
    const result = await report(ADDRESS, ["1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF"]);
    expectOnlyRealContent(result);
    expect(result.warnings).toEqual(PLAIN_LIMITATIONS);
    expect(result.sanctionsScreening).toMatchObject({ status: "no_match", matches: [] });
    expect(result.executiveVerdict?.why).toEqual([result.sanctionsScreening?.summary]);
  });

  it("red: names what matched, with the address in its own field", async () => {
    const result = await report(LISTED_SELF, [LISTED_SELF]);
    expectOnlyRealContent(result);
    expect(result.warnings).toEqual(PLAIN_LIMITATIONS);
    expect(result.executiveVerdict?.headline).toBe(matchHeadline([{} as never]));
    expect(result.sanctionsScreening?.status).toBe("match");
    expect(result.sanctionsScreening?.matches[0]).toMatchObject({
      matched: "checked_address",
      address: LISTED_SELF,
    });
    expect(result.sanctionsScreening?.summary).not.toContain(LISTED_SELF);
  });

  it("yellow listed sender: no manual review and no exposure level anywhere", async () => {
    const result = await report(ADDRESS, [SENDER]);
    expectOnlyRealContent(result);
    expect(result.executiveVerdict?.verdict).toBe("review");
    expect(result.executiveVerdict?.headline).toBe(LISTED_SENDER_HEADLINE);
    expect(result.executiveVerdict?.why).toEqual([LISTED_SENDER_NOTE]);
    expect(result.executiveVerdict?.exposureDisplay).toBe("");
    expect(result.sanctionsScreening?.matches).toMatchObject([
      { matched: "counterparty", direction: "incoming", address: SENDER },
    ]);
    expect(LISTED_SENDER_NOTE).not.toContain(SENDER);
    expect(JSON.stringify(result)).not.toMatch(
      /exposure level|manual review recommended|no known exposure|no us sanctions match/i,
    );
  });

  it("screening unavailable: says so and claims no match", async () => {
    const result = await report(ADDRESS, []);
    expectOnlyRealContent(result);
    expect(result.sanctionsScreening?.status).toBe("unavailable");
    expect(result.executiveVerdict?.headline).toBe(incompleteHeadline(["us", "uk"]));
    expect(result.executiveVerdict?.why).toEqual([result.sanctionsScreening?.summary]);
  });

  it("leaves other chains as they are", () => {
    const other = { chain: "ethereum", status: "supported" } as WalletInvestigationResult;
    expect(finishBitcoinReport(other)).toBe(other);
  });
});
