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
  lookupSanctionsRegistry,
  resetSanctionsRegistryForTests,
} from "../exposure/sanctionsRegistry";
import type { WalletInvestigationResult } from "../types";
import { investigateWallet } from "../wallet";
import {
  BITCOIN_LIMITATIONS,
  finishBitcoinReport,
  LISTED_SENDER_HEADLINE,
} from "./bitcoinReport";
import { BITCOIN_HEADLINES, LISTED_SENDER_NOTE, NO_SCAM_LIST } from "./bitcoinWording";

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

async function report(
  address: string,
  sanctioned: string[],
): Promise<WalletInvestigationResult> {
  vi.stubGlobal(
    "fetch",
    createFakeBlockchair([{ address, total: 12, firstSenders: [UNLABELLED_SENDER] }], {
      sanctioned,
    }).fetch,
  );
  resetSanctionsRegistryForTests();
  if (sanctioned.length > 0) {
    ensureSanctionsRegistryStarted();
    await vi.waitFor(() =>
      expect(lookupSanctionsRegistry("bitcoin", sanctioned[0])).toBeTruthy(),
    );
  }
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  return investigateWallet("bitcoin", address, {});
}

function expectOnlyRealContent(result: WalletInvestigationResult) {
  expect(result.warnings?.slice(0, BITCOIN_LIMITATIONS.length)).toEqual(BITCOIN_LIMITATIONS);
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
  it("green: says no match, in one sentence", async () => {
    // A listed address that has nothing to do with this one.
    const result = await report(ADDRESS, ["1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF"]);
    expectOnlyRealContent(result);
    expect(result.sanctionsScreening).toMatchObject({ status: "no_match", matches: [] });
    expect(result.executiveVerdict?.why).toEqual([result.sanctionsScreening?.summary]);
  });

  it("red: names what matched, with the address in its own field", async () => {
    const result = await report(LISTED_SELF, [LISTED_SELF]);
    expectOnlyRealContent(result);
    expect(result.executiveVerdict?.headline).toBe(BITCOIN_HEADLINES.match);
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
    expect(result.executiveVerdict?.headline).toBe(BITCOIN_HEADLINES.unavailable);
    expect(result.executiveVerdict?.why).toEqual([result.sanctionsScreening?.summary]);
  });

  it("leaves other chains as they are", () => {
    const other = { chain: "ethereum", status: "supported" } as WalletInvestigationResult;
    expect(finishBitcoinReport(other)).toBe(other);
  });
});
