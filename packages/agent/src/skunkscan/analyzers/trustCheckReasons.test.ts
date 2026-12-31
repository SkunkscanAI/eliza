/**
 * The "Why this result?" list in the free Bitcoin box: only real findings,
 * never score levels. Runs the whole investigation against a fake Blockchair
 * whose sanctions list holds the addresses used below.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));

import {
  createFakeBlockchair,
  SANCTIONED_SENDER,
  UNLABELLED_SENDER,
} from "../__fixtures__/fakeBlockchair";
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
  BITCOIN_HEADLINES,
  incompleteHeadline,
  NO_SCAM_LIST,
} from "./bitcoinWording";
import { listedSenderNote } from "./sanctionsListWording";
import { buildTrustCheckCard } from "./trustCheckCard";
import { buildBitcoinReasons } from "./trustCheckReasons";

const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";
const LISTED_SELF = "1CounterpartyXXXXXXXXXXXXXXXUWLpVr";
// An address ADDRESS sends funds to in the fixture's transactions.
const LISTED_COUNTERPARTY = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const SANCTIONED_LIST = [SANCTIONED_SENDER, LISTED_SELF, LISTED_COUNTERPARTY];
const FORMULA_WORDS = /\b(risk|trust|exposure)\b.*\blevel\b|\blevel\b|score|good|risky|trusted/i;

const LISTED_SENDER_NOTE = listedSenderNote([{} as never]);

beforeAll(async () => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
  vi.stubGlobal("fetch", createFakeBlockchair([], { sanctioned: SANCTIONED_LIST }).fetch);
  ensureSanctionsRegistryStarted();
  await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));
});
afterEach(() => vi.unstubAllGlobals());

async function check(address: string, firstSender = UNLABELLED_SENDER) {
  vi.stubGlobal(
    "fetch",
    // One wallet per check: the fixture's transaction ids depend on the
    // address length, so two same-length wallets would share them.
    createFakeBlockchair([{ address, total: 12, firstSenders: [firstSender] }], {
      sanctioned: SANCTIONED_LIST,
    }).fetch,
  );
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  const result = await investigateWallet("bitcoin", address, {});
  return { result, card: buildTrustCheckCard(result) };
}

describe("free box reasons (Bitcoin)", () => {
  it("red, the checked address itself is listed: says so, and nothing about levels", async () => {
    const { card } = await check(LISTED_SELF);
    expect(card.tier).toBe("red");
    expect(card.reasons[0]).toBe("The address you checked is on the US OFAC sanctions list.");
    for (const line of card.reasons) expect(line).not.toMatch(FORMULA_WORDS);
  });

  it("red, the first sender is listed", async () => {
    const { card } = await check(ADDRESS, SANCTIONED_SENDER);
    expect(card.tier).toBe("red");
    expect(card.reasons).toContain("The address that first sent funds to it is on the US OFAC sanctions list.");
    for (const line of card.reasons) expect(line).not.toMatch(FORMULA_WORDS);
  });

  it("red, only a counterparty it sent funds to is listed", async () => {
    const { card, result } = await check(ADDRESS);
    expect(result.exposure?.matches.map((m) => m.relationship)).toEqual(["counterparty"]);
    expect(card.tier).toBe("red");
    expect(card.reasons).toEqual([
      "It sent funds to an address that is on the US OFAC sanctions list.",
    ]);
  });

  it("never lists address text, and a red result always has the line saying what matched", async () => {
    // One after another: each check replaces the stubbed fetch.
    for (const run of [
      () => check(LISTED_SELF),
      () => check(ADDRESS, SANCTIONED_SENDER),
      () => check(ADDRESS),
    ]) {
      const { card } = await run();
      expect(card.tier).toBe("red");
      expect(card.reasons.length).toBeGreaterThan(0);
      expect(card.reasons.join(" ")).not.toMatch(/\b[13][1-9A-HJ-NP-Za-km-z]{25,34}\b|bc1/);
    }
  });
});

describe("free box reasons - other cases", () => {
  async function greenResult(): Promise<WalletInvestigationResult> {
    const { result } = await check(ADDRESS, UNLABELLED_SENDER);
    // This address's only list match is the counterparty; make a clean copy.
    return { ...result, exposure: { ...result.exposure!, matches: [] } };
  }

  it("green shows no reasons", async () => {
    const result = await greenResult();
    result.executiveVerdict = { ...result.executiveVerdict!, verdict: "low_risk" };
    const card = buildTrustCheckCard(result);
    expect(card.tier).toBe("green");
    expect(card.reasons).toEqual([]);
  });

  it("yellow (screening unavailable) shows no reasons", async () => {
    const result = await greenResult();
    result.executiveVerdict = {
      ...result.executiveVerdict!,
      verdict: "low_risk",
      headline: incompleteHeadline(["us", "uk"]),
    };
    result.complianceScreening = {
      ...result.complianceScreening!,
      sourcesChecked: result.complianceScreening!.sourcesChecked.map((source) => ({
        ...source,
        status: "unavailable" as const,
      })),
    };
    const card = buildTrustCheckCard(result);
    expect(card.tier).toBe("yellow");
    expect(card.sanctionsScreened).toBe(false);
    expect(card.reasons).toEqual([]);
    expect(card.headline).toBe(incompleteHeadline(["us", "uk"]));
    expect(card.headline).toContain(NO_SCAM_LIST);
    expect(card.scopeDisclosure).toContain("not a guarantee of safety");
    expect(card).not.toHaveProperty("listedSenderNote");
  });

  it("pattern alert on: adds the pattern line; off: it does not", async () => {
    const result = await greenResult();
    const alert = { patternId: "raise_and_drain", detectedAt: "2026-01-01T00:00:00.000Z" } as never;
    expect(
      buildBitcoinReasons({ ...result, patternDetectionRan: true, patternAlerts: [alert] }),
    ).toEqual([
      "Its recent transactions matched the raise-and-drain pattern. This is a pattern in its behaviour, not a list match.",
    ]);
    expect(buildBitcoinReasons({ ...result, patternDetectionRan: false, patternAlerts: [alert] })).toEqual([]);
  });

  it("a listed address that only sent funds in is not given as a reason", async () => {
    const result = await greenResult();
    const matches = [
      {
        address: LISTED_COUNTERPARTY,
        label: "x",
        category: "sanctioned",
        confidence: "high",
        source: "external_provider",
        relationship: "counterparty",
        contributesToScore: false,
        direction: "incoming",
      },
    ] as never;
    expect(buildBitcoinReasons({ ...result, exposure: { ...result.exposure!, matches } })).toEqual([]);
  });

  it("a listed address that only sent money in: yellow, and says so", async () => {
    // In the fixture this address only ever sends funds to the checked one.
    const sender = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";
    vi.stubGlobal(
      "fetch",
      createFakeBlockchair([{ address: ADDRESS, total: 12, firstSenders: [UNLABELLED_SENDER] }], {
        sanctioned: [sender],
      }).fetch,
    );
    resetSanctionsRegistryForTests();
    ensureSanctionsRegistryStarted();
    await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));
    resetDashboardMemoForTests();
    const found = await investigateWallet("bitcoin", ADDRESS, {});
    expect(found.exposure?.matches).toMatchObject([
      { category: "sanctioned", direction: "incoming", contributesToScore: false },
    ]);
    const card = buildTrustCheckCard(found);
    expect(card.tier).toBe("yellow");
    expect(card.sanctionsScreened).toBe(true);
    expect(card.listedSenderNote).toBe(LISTED_SENDER_NOTE);
    expect(card.headline).toBe(`${LISTED_SENDER_NOTE} ${NO_SCAM_LIST}`);
    expect(card.scopeDisclosure).toContain("not a guarantee of safety");
    expect(card.reasons).toEqual([]);
    // The full report says the same thing.
    expect(found.executiveVerdict?.headline).toBe("Received funds from a listed address");
    expect(card.listedSenderNote).not.toMatch(/safe|good|trusted|risky|scam|does not count/i);
  });

  it("the note is absent on an ordinary green result and on a red one", async () => {
    const green = await greenResult();
    green.executiveVerdict = {
      ...green.executiveVerdict!,
      verdict: "low_risk",
      headline: BITCOIN_HEADLINES.noMatch,
    };
    expect(buildTrustCheckCard(green)).not.toHaveProperty("listedSenderNote");
    const red = {
      ...green,
      executiveVerdict: { ...green.executiveVerdict!, verdict: "high_risk" as const },
    };
    expect(buildTrustCheckCard(red)).not.toHaveProperty("listedSenderNote");
  });

  it("other chains keep their reasons from the verdict", async () => {
    const result = await greenResult();
    const card = buildTrustCheckCard({
      ...result,
      chain: "ethereum",
      executiveVerdict: { ...result.executiveVerdict!, verdict: "high_risk", why: ["Some reason."] },
    });
    expect(card.tier).toBe("red");
    expect(card.reasons).toEqual(["Some reason."]);
  });
});
