/**
 * What a Bitcoin result is allowed to say. SkunkScan has no list of Bitcoin
 * scam addresses, so no text may claim an internal registry or a "known scam"
 * check. Runs the whole investigation against a fake Blockchair.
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
import {
  resetDashboardMemoForTests,
  resetMarketPriceCacheForTests,
} from "../blockchair";
import {
  ensureSanctionsRegistryStarted,
  getSanctionsStartupState,
} from "../exposure/sanctionsRegistry";
import { investigateWallet } from "../wallet";
import {
  BITCOIN_HEADLINES,
  incompleteHeadline,
  NO_SCAM_LIST,
  BITCOIN_SUGGESTED_ACTION,
  rewordForBitcoinScope,
} from "./bitcoinWording";
import { listedSenderNote, matchHeadline } from "./sanctionsListWording";
import { buildTrustCheckCard } from "./trustCheckCard";

const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";
// "Internal registry" alone is fine: the wallet-label registry says that.
const CLAIMS =
  /SkunkScan Internal Registry|Exposure Registry|known scam|known rug|rug-pull wallets|suspicious wallets|Low risk wallet|Proceed normally/i;

const US_MATCH = [{} as never];

beforeAll(async () => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
  vi.stubGlobal(
    "fetch",
    createFakeBlockchair([], { sanctioned: [SANCTIONED_SENDER] }).fetch,
  );
  ensureSanctionsRegistryStarted();
  await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));
});
afterEach(() => vi.unstubAllGlobals());

async function check(firstSender: string) {
  vi.stubGlobal(
    "fetch",
    createFakeBlockchair([
      { address: ADDRESS, total: 4, firstSenders: [firstSender] },
    ]).fetch,
  );
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  const result = await investigateWallet("bitcoin", ADDRESS, {});
  return { result, card: buildTrustCheckCard(result) };
}

describe("Bitcoin result wording", () => {
  it("green: says what was screened and claims no scam list", async () => {
    const { result, card } = await check(UNLABELLED_SENDER);

    expect(card.tier).toBe("green");
    expect(card.headline).toBe(BITCOIN_HEADLINES.noMatch);
    expect(card.headline).not.toContain("Internal Registry");
    expect(card.scopeDisclosure).toContain("OFAC");
    expect(result.executiveVerdict?.suggestedAction).toBe(
      BITCOIN_SUGGESTED_ACTION,
    );
    expect(result.complianceScreening).toMatchObject({
      scamStatus: "not_screened",
      rugPullStatus: "not_screened",
      suspiciousStatus: "not_screened",
      sanctionsStatus: "no_match_in_connected_sources",
    });
    expect(JSON.stringify([result, card])).not.toMatch(CLAIMS);
  });

  it("red: says it is a US sanctions match", async () => {
    const { result, card } = await check(SANCTIONED_SENDER);

    expect(card.tier).toBe("red");
    expect(card.headline).toBe(matchHeadline(US_MATCH));
    expect(JSON.stringify([result, card])).not.toMatch(CLAIMS);
  });

  it("does not say 'no match' when it could not screen, or when a listed address sent funds", async () => {
    const { result } = await check(UNLABELLED_SENDER);
    const base = result as Required<typeof result>;
    const original = {
      ...base,
      executiveVerdict: { ...base.executiveVerdict, headline: "x" },
    };

    const unscreened = rewordForBitcoinScope("bitcoin", {
      ...original,
      complianceScreening: {
        ...base.complianceScreening,
        sourcesChecked: base.complianceScreening.sourcesChecked.filter(
          (source) => source.name !== "OFAC Sanctions List (SDN)",
        ),
      },
    });
    expect(unscreened.executiveVerdict.headline).toBe(
      incompleteHeadline(["us"]),
    );

    const listedSender = rewordForBitcoinScope("bitcoin", {
      ...original,
      exposure: {
        ...base.exposure,
        matches: [{ category: "sanctioned" } as never],
      },
    });
    expect(listedSender.executiveVerdict.headline).toBe(
      `${listedSenderNote(US_MATCH)} ${NO_SCAM_LIST}`,
    );
  });

  it("leaves other chains untouched", async () => {
    const { result } = await check(UNLABELLED_SENDER);
    const output = result as Required<typeof result>;
    expect(rewordForBitcoinScope("ethereum", output)).toBe(output);
  });
});
