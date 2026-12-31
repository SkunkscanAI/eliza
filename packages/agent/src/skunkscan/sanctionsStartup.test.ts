/**
 * The sanctions list at server startup: loading, failing, retrying, what
 * readiness reports, and what a Bitcoin check says while there is no list.
 * Network is faked.
 */
import type http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));
vi.mock("../runtime/database-status", () => ({
  probeDatabase: async () => ({ status: "ok", provider: "postgres" }),
  evaluateReadiness: () => ({ ready: true, httpStatus: 200 }),
}));

import { handleSkunkScanRoute } from "../api/skunkscan-routes";
import {
  createFakeBlockchair,
  SANCTIONED_SENDER,
} from "./__fixtures__/fakeBlockchair";
import { resetBudgetStateForTests } from "./abuse/blockchairBudget";
import { clearCheckCacheForTests, runGuardedCheck } from "./abuse/checkGuard";
import { incompleteHeadline } from "./analyzers/bitcoinWording";
import { buildTrustCheckCard } from "./analyzers/trustCheckCard";
import {
  resetDashboardMemoForTests,
  resetMarketPriceCacheForTests,
} from "./blockchair";
import {
  ensureSanctionsRegistryStarted,
  getSanctionsStartupState,
  lookupSanctionsRegistry,
  resetSanctionsRegistryForTests,
} from "./exposure/sanctionsRegistry";
import { buildInvestigationCaseFromWalletResult } from "./investigations/fromWalletResult";
import { investigateWallet } from "./wallet";

const ADDRESS = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT";
const listed = () => lookupSanctionsRegistry("bitcoin", SANCTIONED_SENDER);

// How the sanctions list download behaves right now.
let download: "ok" | "fail" | "hang" = "ok";

beforeEach(() => {
  process.env.BLOCKCHAIR_API_KEY = "fake";
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100000";
  resetBudgetStateForTests();
  resetSanctionsRegistryForTests();
  clearCheckCacheForTests();
  resetDashboardMemoForTests();
  resetMarketPriceCacheForTests();
  download = "ok";
  const fake = createFakeBlockchair(
    [{ address: ADDRESS, total: 4, firstSenders: [SANCTIONED_SENDER] }],
    { sanctioned: [SANCTIONED_SENDER] },
  );
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    if (!String(input).includes("githubusercontent.com") || download === "ok") {
      return fake.fetch(input);
    }
    if (download === "fail") return Promise.reject(new Error("GitHub down"));
    return new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("abort")));
    });
  });
});
afterEach(() => {
  resetSanctionsRegistryForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function ready() {
  const replies: Array<{ body: Record<string, unknown>; status: number }> = [];
  await handleSkunkScanRoute(
    {} as http.IncomingMessage,
    { setHeader() {} } as unknown as http.ServerResponse,
    "/api/skunkscan/ready",
    "GET",
    {
      json: (_res, body, status = 200) => {
        replies.push({ body: body as Record<string, unknown>, status });
      },
      error: () => {},
      readJsonBody: async () => null,
    },
  );
  return replies[0];
}

describe("sanctions list at startup", () => {
  it("loads when started, and readiness says so", async () => {
    ensureSanctionsRegistryStarted();
    await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));

    expect(await ready()).toMatchObject({
      status: 200,
      body: { ready: true, sanctionsList: "loaded" },
    });
    expect((await ready()).body).not.toHaveProperty("warning");
  });

  it.each([
    "fail",
    "hang",
  ] as const)("download %s: not ready until the time limit, then ready with a warning, then retries", async (mode) => {
    vi.useFakeTimers();
    download = mode;
    expect(() => ensureSanctionsRegistryStarted()).not.toThrow();

    await vi.advanceTimersByTimeAsync(19_000);
    expect(await ready()).toMatchObject({
      status: 503,
      body: { ready: false, reason: "sanctions list not loaded yet" },
    });

    await vi.advanceTimersByTimeAsync(2_000);
    expect(await ready()).toMatchObject({
      status: 200,
      body: {
        ready: true,
        sanctionsList: "not_loaded",
        warning: "sanctions list not loaded yet",
      },
    });

    download = "ok";
    await vi.advanceTimersByTimeAsync(61_000);
    expect(getSanctionsStartupState()).toBe("loaded");
    expect(listed()).toBeTruthy();
  });

  it("keeps the last good list when a later refresh fails", async () => {
    vi.useFakeTimers();
    ensureSanctionsRegistryStarted();
    await vi.advanceTimersByTimeAsync(10);
    expect(listed()).toBeTruthy();

    download = "fail";
    await vi.advanceTimersByTimeAsync(13 * 60 * 60 * 1000);
    expect(listed()).toBeTruthy();
    expect(getSanctionsStartupState()).toBe("loaded");
  });
});

describe("a Bitcoin check while the list is not loaded", () => {
  it("says screening was not available, and the cached result is dropped once it loads", async () => {
    download = "fail";
    const check = () =>
      runGuardedCheck({
        visitor: { ip: "198.51.100.7", userId: null },
        chain: "bitcoin",
        address: ADDRESS,
        investigate: () => investigateWallet("bitcoin", ADDRESS, {}),
      });

    const before = await check();
    if (before.limited) throw new Error("limited");
    const card = buildTrustCheckCard(before.result);
    expect(card.sanctionsScreened).toBe(false);
    expect(card.tier).toBe("yellow");
    // The saved history dot gets the same colour.
    expect(
      buildInvestigationCaseFromWalletResult(
        "user",
        "bitcoin",
        ADDRESS,
        before.result,
      ).metadata,
    ).toMatchObject({ tier: "yellow" });
    expect(card.headline).toBe(incompleteHeadline(["us", "uk"]));
    expect(before.result.complianceScreening?.sanctionsStatus).toBe(
      "not_screened",
    );
    const text = JSON.stringify([before.result, card]);
    expect(text).not.toMatch(
      /No US (or UK )?sanctions match|Recommendation: allow|action is Allow|checked against \W|SkunkScan Internal Registry/i,
    );

    download = "ok";
    resetSanctionsRegistryForTests();
    ensureSanctionsRegistryStarted();
    await vi.waitFor(() => expect(getSanctionsStartupState()).toBe("loaded"));

    const after = await check();
    if (after.limited) throw new Error("limited");
    expect(after.cached).toBe(false);
    expect(buildTrustCheckCard(after.result)).toMatchObject({
      tier: "red",
      sanctionsScreened: true,
    });
  });
});
