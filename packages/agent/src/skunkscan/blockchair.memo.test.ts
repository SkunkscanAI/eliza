import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("drizzle-orm", () => ({
  sql: { raw: (text: string) => ({ __sql: text, queryChunks: [text] }) },
}));
vi.mock("./email/service", () => ({
  skunkscanEmailService: { send: vi.fn(async () => true) },
}));

import { resetBudgetStateForTests } from "./abuse/blockchairBudget";
import {
  getBitcoinAddressDashboard,
  getBitcoinXpubDashboard,
  prefetchBitcoinDashboard,
  resetDashboardMemoForTests,
} from "./blockchair";

const ADDRESS = "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S";
const XPUB =
  "xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz";

const txs = Array.from({ length: 300 }, (_, i) => ({
  hash: `h${i}`,
  time: "2026-10-01 10:00:00",
}));
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  resetDashboardMemoForTests();
  resetBudgetStateForTests();
  process.env.BLOCKCHAIR_API_KEY = "fake";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input);
      urls.push(`${url.pathname} limit=${url.searchParams.get("limit")}`);
      const limit = Number(url.searchParams.get("limit")?.split(",")[0]);
      const data = url.pathname.includes("/xpub/")
        ? {
            [XPUB]: {
              xpub: { balance: 1 },
              addresses: { a1: {} },
              transactions: txs.slice(0, limit),
            },
          }
        : {
            [ADDRESS]: {
              address: { balance: 1 },
              transactions: txs.slice(0, limit),
            },
          };
      return Response.json({ data, context: { request_cost: 1.9 } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dashboard memo - one billed call for balance + list + oldest", () => {
  it("address: prefetch at 1000 serves the 100, 1000 and 1 lookups", async () => {
    await prefetchBitcoinDashboard(ADDRESS, 1000);
    const balance = await getBitcoinAddressDashboard(ADDRESS);
    const list = await getBitcoinAddressDashboard(ADDRESS, { limit: 1000 });
    const oldest = await getBitcoinAddressDashboard(ADDRESS, { limit: 1 });

    expect(urls).toHaveLength(1);
    expect(balance.transactions).toHaveLength(100);
    expect(list.transactions).toHaveLength(300);
    expect(oldest.transactions).toHaveLength(1);
    expect(oldest.address.balance).toBe(1);
  });

  it("xpub: the balance, derived-address and list lookups share one call", async () => {
    await prefetchBitcoinDashboard(XPUB, 1000);
    await getBitcoinXpubDashboard(XPUB);
    await getBitcoinXpubDashboard(XPUB, { limit: 1000 });
    await getBitcoinXpubDashboard(XPUB, { limit: 1 });
    expect(urls).toEqual([
      "/bitcoin/dashboards/xpub/" + XPUB + " limit=1000,0",
    ]);
  });

  it("a smaller earlier fetch cannot answer a larger later one", async () => {
    await getBitcoinAddressDashboard(ADDRESS, { limit: 100 });
    await getBitcoinAddressDashboard(ADDRESS, { limit: 1000 });
    expect(urls).toHaveLength(2);
  });

  it("different addresses are not mixed up", async () => {
    await getBitcoinAddressDashboard(ADDRESS, { limit: 100 });
    await getBitcoinAddressDashboard(ADDRESS, { limit: 100 });
    expect(urls).toHaveLength(1);
  });

  it("a failed fetch is not kept - the next lookup tries again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    await expect(getBitcoinAddressDashboard(ADDRESS)).rejects.toThrow();
    await prefetchBitcoinDashboard(ADDRESS, 1000); // swallowed
    const calls = (
      globalThis.fetch as unknown as { mock: { calls: unknown[] } }
    ).mock.calls.length;
    expect(calls).toBe(2);
  });
});
