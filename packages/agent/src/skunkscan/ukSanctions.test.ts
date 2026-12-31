/**
 * The UK Sanctions List next to the US one: what matches, what is said, and
 * what happens when a list is missing, old or broken. Network is faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));

import {
  createFakeBlockchair,
  fakeUkList,
  SANCTIONED_SENDER,
  UK_FILLER_ADDRESSES,
  UNLABELLED_SENDER,
} from "./__fixtures__/fakeBlockchair";
import { resetBudgetStateForTests } from "./abuse/blockchairBudget";
import { NO_SCAM_LIST } from "./analyzers/bitcoinWording";
import { buildTrustCheckCard } from "./analyzers/trustCheckCard";
import { resetDashboardMemoForTests, resetMarketPriceCacheForTests } from "./blockchair";
import { findBitcoinAddresses } from "./exposure/bitcoinAddress";
import {
  ensureSanctionsRegistryStarted,
  getSanctionsListStatus,
  getSanctionsStartupState,
  lookupSanctionsRegistry,
  resetSanctionsRegistryForTests,
} from "./exposure/sanctionsRegistry";
import { readUkSanctionsList } from "./exposure/ukSanctionsList";
import { investigateWallet } from "./wallet";

const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";
const UK_LISTED = "12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX";
const HOUR = 60 * 60 * 1000;

let ukList: string | undefined;

beforeEach(() => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
  resetSanctionsRegistryForTests();
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  ukList = undefined;
});
afterEach(() => {
  resetSanctionsRegistryForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function stub(firstSender: string) {
  const options = { sanctioned: [SANCTIONED_SENDER], ukSanctioned: [UK_LISTED] };
  const wallets = [{ address: ADDRESS, total: 4, firstSenders: [firstSender] }];
  vi.stubGlobal("fetch", (input: string) =>
    createFakeBlockchair(wallets, { ...options, ukList }).fetch(input),
  );
}

async function check(firstSender: string) {
  stub(firstSender);
  ensureSanctionsRegistryStarted();
  // Both first attempts have finished, whether or not they worked.
  await vi.waitFor(() => expect(getSanctionsListStatus("us").connected).toBe(true));
  if (ukList === undefined) {
    await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));
  }
  const result = await investigateWallet("bitcoin", ADDRESS, {});
  return { result, card: buildTrustCheckCard(result) };
}

describe("two sanctions lists", () => {
  it("a UK match is red and names the UK list", async () => {
    const { result, card } = await check(UK_LISTED);
    expect(card.tier).toBe("red");
    expect(card.headline).toBe(
      "UK sanctions match: this address, or one it dealt with, is on the UK Sanctions List.",
    );
    expect(card.reasons).toContain(
      "The address that first sent funds to it is on the UK Sanctions List.",
    );
    expect(result.exposure?.matches[0]).toMatchObject({
      label: "UK Sanctions List",
      sanctionsLists: ["uk"],
      listedParties: ["FIXTURE PARTY 3"],
    });
    expect(JSON.stringify([result, card])).not.toContain("US sanctions match");
  });

  it("a US match is red and names the US list", async () => {
    const { card } = await check(SANCTIONED_SENDER);
    expect(card.tier).toBe("red");
    expect(card.headline).toBe(
      "US sanctions match: this address, or one it dealt with, is on the US sanctions list.",
    );
    expect(card.reasons).toContain(
      "The address that first sent funds to it is on the US OFAC sanctions list.",
    );
  });

  it("no match with both lists loaded is green and names both", async () => {
    const { result, card } = await check(UNLABELLED_SENDER);
    expect(card.tier).toBe("green");
    expect(card.sanctionsScreened).toBe(true);
    expect(card.headline).toBe(`No US or UK sanctions match found. ${NO_SCAM_LIST}`);
    expect(card.scopeDisclosure).toContain("OFAC Sanctions List (SDN) and UK Sanctions List");
    expect(result.sanctionsScreening).toMatchObject({
      status: "no_match",
      uncheckedLists: [],
    });
  });

  it("no match with the UK list missing is yellow and names it", async () => {
    ukList = "fail";
    const { result, card } = await check(UNLABELLED_SENDER);
    expect(card.tier).toBe("yellow");
    expect(card.sanctionsScreened).toBe(false);
    expect(card.headline).toBe(
      `Screening incomplete: we could not check the UK Sanctions List. ${NO_SCAM_LIST}`,
    );
    expect(result.sanctionsScreening).toMatchObject({
      status: "unavailable",
      headline: "Screening incomplete",
      summary:
        "Screening incomplete: we could not check the UK Sanctions List. No match was found on the US OFAC sanctions list.",
      uncheckedLists: ["uk"],
    });
    expect(result.warnings?.[0]).toBe(
      "Screening incomplete: we could not check the UK Sanctions List.",
    );
    expect(JSON.stringify([result, card])).not.toContain("No US or UK sanctions match");
    // No evidence line names the missing list as its source.
    expect(result.evidenceRecords?.find((r) => r.id === "exposure-summary")?.sourceName).toBe(
      "OFAC Sanctions List (SDN)",
    );
  });

  it("a match on the loaded list stays red when the other list is missing", async () => {
    ukList = "fail";
    const { result, card } = await check(SANCTIONED_SENDER);
    expect(card.tier).toBe("red");
    expect(result.sanctionsScreening?.status).toBe("match");
    expect(result.warnings?.[0]).toBe(
      "Screening incomplete: we could not check the UK Sanctions List.",
    );
  });

  it("a broken UK file never becomes 'no match'", async () => {
    // Right shape, but every address has gone: a changed format.
    ukList = fakeUkList([]).replace(/XBT [13][A-Za-z0-9]+/g, "XBT removed");
    const { card } = await check(UNLABELLED_SENDER);
    expect(getSanctionsListStatus("uk").connected).toBe(false);
    expect(card.tier).toBe("yellow");
    expect(card.headline).toContain("could not check the UK Sanctions List");
  });

  it("a list that has not refreshed for 3 days stops counting, but still matches", async () => {
    vi.useFakeTimers();
    stub(UNLABELLED_SENDER);
    ensureSanctionsRegistryStarted();
    await vi.advanceTimersByTimeAsync(100);
    expect(getSanctionsListStatus("uk").connected).toBe(true);

    ukList = "fail";
    stub(UNLABELLED_SENDER);
    await vi.advanceTimersByTimeAsync(71 * HOUR);
    expect(getSanctionsListStatus("uk").connected).toBe(true);
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(getSanctionsListStatus("uk").connected).toBe(false);
    expect(getSanctionsListStatus("us").connected).toBe(true);
    expect(lookupSanctionsRegistry("bitcoin", UK_LISTED)).toBeTruthy();
  });

  it("the UK list is used for Bitcoin only", async () => {
    await check(UNLABELLED_SENDER);
    expect(lookupSanctionsRegistry("ethereum", UK_LISTED)).toBeNull();
  });
});

async function* inPieces(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

describe("reading the UK file", () => {
  it("finds the same addresses however the download is split up", async () => {
    const found = await readUkSanctionsList(inPieces(fakeUkList([UK_LISTED]), 7));
    expect([...found.keys()]).toEqual([...UK_FILLER_ADDRESSES, UK_LISTED]);
  });

  it.each([
    ["cut short", fakeUkList([UK_LISTED]).slice(0, -100), "incomplete"],
    ["too few entries", fakeUkList([UK_LISTED], { entries: 10 }), "too few entries"],
    ["not the list", "<html>Sorry</html>", "incomplete"],
  ])("rejects a file that is %s", async (_, xml, reason) => {
    await expect(readUkSanctionsList(inPieces(xml, 4096))).rejects.toThrow(reason);
  });

  it("takes only addresses whose checksum is right", () => {
    expect(
      findBitcoinAddresses(
        "XBT 12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX, typo 12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJY, " +
          "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4 USDT: TGJVc3JXgNbKHgXbLt8i8dfWwz3H8TXyzz " +
          "ETH: 0x1111111111111111111111111111111111111111",
      ),
    ).toEqual([
      "12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX",
      "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
    ]);
  });
});
