/**
 * Permanent regression tests for Bitcoin funding-source detection. It once
 * stopped working silently (the first transaction's id stopped being passed),
 * so these run the whole investigation against a fake Blockchair.
 */
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("./email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));

import {
  BINANCE_RESERVE,
  createFakeBlockchair,
  type FakeWallet,
  SANCTIONED_SENDER,
  UNLABELLED_SENDER,
} from "./__fixtures__/fakeBlockchair";
import {
  getBudgetSnapshot,
  resetBudgetStateForTests,
} from "./abuse/blockchairBudget";
import {
  resetDashboardMemoForTests,
  resetMarketPriceCacheForTests,
} from "./blockchair";
import { bitcoinBlockchainConnector } from "./chains/bitcoin";
import {
  ensureSanctionsRegistryStarted,
  lookupSanctionsRegistry,
} from "./exposure/sanctionsRegistry";
import { investigateWallet } from "./wallet";

/** Everything except free-text strings containing spaces (sentences). */
function withoutText(value: unknown): unknown {
  if (typeof value === "string")
    return /\s\S+\s/.test(value) ? "<sentence>" : value;
  if (Array.isArray(value)) return value.map(withoutText);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, withoutText(v)]),
    );
  }
  return value;
}

const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";

function wallet(total: number, firstSenders: string[]): FakeWallet {
  return { address: ADDRESS, total, firstSenders };
}

async function investigate(
  fake: ReturnType<typeof createFakeBlockchair>,
  options: { withoutFirstTransactionId?: boolean } = {},
) {
  vi.stubGlobal("fetch", fake.fetch);
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();

  // "without the id" reproduces the old behaviour: funding unknown.
  const original = bitcoinBlockchainConnector.getOldestTransaction.bind(
    bitcoinBlockchainConnector,
  );
  const spy = options.withoutFirstTransactionId
    ? vi
        .spyOn(bitcoinBlockchainConnector, "getOldestTransaction")
        .mockImplementation(async (a) => {
          const result = await original(a);
          if (result.data) result.data.transactionId = null;
          return result;
        })
    : null;

  try {
    const result = await investigateWallet("bitcoin", ADDRESS, {});
    if (result.status !== "supported") throw new Error(JSON.stringify(result));
    return result as Required<typeof result>;
  } finally {
    spy?.mockRestore();
  }
}

// The sanctions list loads once per process: serve one that contains the test's
// sanctioned sender, and wait until it is in place.
beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    createFakeBlockchair([], { sanctioned: [SANCTIONED_SENDER] }).fetch,
  );
  ensureSanctionsRegistryStarted();
  await vi.waitFor(() =>
    expect(lookupSanctionsRegistry("bitcoin", SANCTIONED_SENDER)).toBeTruthy(),
  );
  vi.unstubAllGlobals();
});

beforeEach(() => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET;
});

describe("a first deposit from a known exchange reserve is detected", () => {
  it.each([
    ["from the fetched list (up to 1,000 transactions)", 40, 0],
    ["through the offset lookup (more than 1,000 transactions)", 1500, 1],
  ])("%s", async (_name, total, offsetCalls) => {
    const fake = createFakeBlockchair([wallet(total, [BINANCE_RESERVE])]);
    const result = await investigate(fake);

    expect(result.funding.fundingSourceType).toBe("exchange");
    expect(result.funding.fundingWallet).toBe(BINANCE_RESERVE);
    expect(result.funding.fundingSourceLabel?.label).toBe(
      "Binance (reserve wallet)",
    );
    expect(result.funding.fundingSenderCount).toBe(1);
    expect(fake.calls.filter((c) => c.offset)).toHaveLength(offsetCalls);
  });

  it.each([
    [60, 0],
    [1500, 1],
  ])("works for an xpub too (%i transactions)", async (total, offsetCalls) => {
    const xpub = `xpub6${"C".repeat(105)}`;
    const fake = createFakeBlockchair([
      { address: xpub, total, firstSenders: [BINANCE_RESERVE] },
    ]);
    vi.stubGlobal("fetch", fake.fetch);
    resetDashboardMemoForTests();
    const result = await investigateWallet("bitcoin", xpub, {});
    expect(result.status).toBe("supported");
    expect(
      (result as { funding?: { fundingSourceType: string } }).funding
        ?.fundingSourceType,
    ).toBe("exchange");
    expect(fake.calls.filter((c) => c.offset)).toHaveLength(offsetCalls);
  });

  it("counts the extra offset call against the daily budget", async () => {
    const fake = createFakeBlockchair([wallet(1500, [BINANCE_RESERVE])], {
      requestCost: 2,
    });
    await investigate(fake);
    expect(fake.calls.some((c) => c.offset === "1480")).toBe(true);
    expect(getBudgetSnapshot().units).toBe(fake.calls.length * 2);
  });

  it("leaves age exactly as it was", async () => {
    for (const total of [40, 1500]) {
      const fake = createFakeBlockchair([wallet(total, [BINANCE_RESERVE])]);
      const withId = await investigate(fake);
      const without = await investigate(fake, {
        withoutFirstTransactionId: true,
      });
      expect(withId.age).toEqual(without.age);
    }
  });

  it("a failed offset lookup leaves funding unknown without failing the check", async () => {
    const fake = createFakeBlockchair([wallet(1500, [BINANCE_RESERVE])], {
      failOffsetCalls: true,
    });
    const result = await investigate(fake);
    expect(result.funding.fundingWallet).toBeNull();
    expect(result.age.firstKnownTransactionAt).toBeGreaterThan(0);
  });
});

describe("a known but unlabelled sender is neutral", () => {
  it.each([
    40, 450, 1500,
  ])("changes no score or verdict (%i transactions)", async (total) => {
    const fake = createFakeBlockchair([wallet(total, [UNLABELLED_SENDER])]);
    const withId = await investigate(fake);
    const without = await investigate(fake, {
      withoutFirstTransactionId: true,
    });

    expect(withId.funding.fundingWallet).toBe(UNLABELLED_SENDER);
    // No placeholder "Unknown Wallet" label for an address nobody knows.
    expect(withId.funding.fundingSourceLabel).toBeNull();
    expect(JSON.stringify(withId.evidenceRecords)).toContain(
      "not a labelled service",
    );
    // No section may claim the source could not be identified.
    const { funding: _funding, ...rest } = withId as Record<string, unknown>;
    expect(JSON.stringify(rest)).not.toMatch(
      /could not be (confidently )?(identified|confirmed)|funding source (type )?is unknown|Could Not Be Confirmed/i,
    );
    for (const key of [
      "trust",
      "risk",
      "whale",
      "exposure",
      "custodyProfile",
      "relationships",
      "skunkScore",
      "smartMoney",
      "reputation",
      "executiveVerdict",
      "decision",
      "assessment",
      "display",
      "behavior",
      "caseSummary",
      "transactionRisk",
    ] as const) {
      // Numbers, levels, verdicts and ids must be identical; only the wording
      // of sentences about the sender may differ.
      expect(withoutText(withId[key as keyof typeof withId]), key).toEqual(
        withoutText(without[key as keyof typeof without]),
      );
    }
  });

  it("reports how many distinct senders the first transaction had", async () => {
    const fake = createFakeBlockchair([
      wallet(40, [
        UNLABELLED_SENDER,
        "1SecondSender111111111111111111111",
        "1ThirdSender1111111111111111111111",
      ]),
    ]);
    const result = await investigate(fake);
    expect(result.funding.fundingSenderCount).toBe(3);
    expect(result.funding.fundingWallet).toBe(UNLABELLED_SENDER); // the largest
    expect(result.funding.notes[0]).toContain(
      "a sender in this wallet's first transaction",
    );
    expect(result.funding.notes[0]).toContain("3 distinct senders");
  });
});

describe("a sanctioned first sender still lowers the verdict", () => {
  it.each([40, 450, 1500])("%i transactions", async (total) => {
    const fake = createFakeBlockchair([wallet(total, [SANCTIONED_SENDER])], {
      sanctioned: [SANCTIONED_SENDER],
    });
    const withId = await investigate(fake);
    const without = await investigate(fake, {
      withoutFirstTransactionId: true,
    });

    // Within the newest 100 transactions the sender was already seen as a
    // counterparty; further back, only funding detection can find it.
    if (total > 100) {
      expect(without.exposure.hasKnownSanctionedExposure).toBe(false);
      expect(without.executiveVerdict.verdict).toBe("low_risk");
    }
    expect(withId.exposure.hasKnownSanctionedExposure).toBe(true);
    expect(withId.executiveVerdict.verdict).not.toBe("low_risk");
  });
});
