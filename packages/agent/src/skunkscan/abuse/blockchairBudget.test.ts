import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeDb } from "../candidates/sql";

vi.mock("drizzle-orm", () => ({
  sql: { raw: (text: string) => ({ __sql: text, queryChunks: [text] }) },
}));

const sendMock = vi.fn(async (..._args: unknown[]) => true);
vi.mock("../email/service", () => ({
  skunkscanEmailService: {
    send: (...args: unknown[]) => sendMock(...args),
  },
}));

import {
  assertBudgetAvailable,
  BlockchairBudgetExceededError,
  buildBudgetAlertEmail,
  configureBudgetDb,
  ensureBudgetLoaded,
  getBudgetSnapshot,
  isBudgetExhausted,
  recordBlockchairUnits,
  resetBudgetStateForTests,
  secondsUntilBudgetReset,
  utcDay,
  withInvestigationTally,
} from "./blockchairBudget";

let pg: PGlite;
let db: RuntimeDb;

async function usageRow(): Promise<
  { units: number; alerted_percents: number[] } | undefined
> {
  const result = await pg.query<{ units: string; alerted_percents: number[] }>(
    "SELECT units, alerted_percents FROM skunkscan.blockchair_usage",
  );
  const row = result.rows[0];
  return row
    ? { units: Number(row.units), alerted_percents: row.alerted_percents }
    : undefined;
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE SCHEMA skunkscan;
    CREATE TABLE skunkscan.blockchair_usage (
      day date PRIMARY KEY,
      units numeric(12,3) NOT NULL DEFAULT 0,
      alerted_percents integer[] NOT NULL DEFAULT '{}',
      updated_at timestamptz NOT NULL DEFAULT now()
    );`);
  db = {
    execute: async (query: { __sql?: string }) =>
      (await pg.query(query.__sql ?? "")).rows,
  } as unknown as RuntimeDb;
  resetBudgetStateForTests();
  sendMock.mockClear();
  process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET = "100";
});

afterEach(async () => {
  delete process.env.SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET;
  delete process.env.SKUNKSCAN_ALERT_EMAIL_TO;
  delete process.env.SKUNKSCAN_BUDGET_ALERT_PERCENTS;
  await pg.close();
});

describe("daily total in Postgres", () => {
  it("stores only the day and the number of units", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(3);
    await recordBlockchairUnits(2);

    const row = await usageRow();
    expect(row?.units).toBe(5);
    const columns = await pg.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'blockchair_usage'",
    );
    expect(columns.rows.map((r) => r.column_name).sort()).toEqual([
      "alerted_percents",
      "day",
      "units",
      "updated_at",
    ]);
  });

  it("survives a restart (loads today's total back)", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(40);

    resetBudgetStateForTests();
    configureBudgetDb(db);
    expect(getBudgetSnapshot().units).toBe(0);
    await ensureBudgetLoaded();
    expect(getBudgetSnapshot().units).toBe(40);
  });
});

describe("fractional request costs", () => {
  it("keeps the decimals Blockchair bills (not rounded down to whole units)", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(1.9);
    await recordBlockchairUnits(2.1);
    await recordBlockchairUnits(0.5);
    expect((await usageRow())?.units).toBe(4.5);

    resetBudgetStateForTests();
    configureBudgetDb(db);
    await ensureBudgetLoaded();
    expect(getBudgetSnapshot().units).toBe(4.5);
  });

  it("shows tidy numbers in the email", () => {
    const email = buildBudgetAlertEmail({
      percent: 25,
      units: 15.500000000000002,
      budget: 60,
      day: "2026-12-01",
    });
    expect(email.text).toContain("Used: 15.5 of 60 units.");
  });
});

describe("stopping at 100%", () => {
  it("refuses further Blockchair calls once the budget is used up", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(99);
    expect(isBudgetExhausted()).toBe(false);
    expect(() => assertBudgetAvailable()).not.toThrow();

    await recordBlockchairUnits(1);
    expect(isBudgetExhausted()).toBe(true);
    expect(() => assertBudgetAvailable()).toThrow(
      BlockchairBudgetExceededError,
    );
  });

  it("tells an investigation it was stopped by the budget", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(100);
    const outcome = await withInvestigationTally(
      { isXpub: false },
      async () => {
        try {
          assertBudgetAvailable();
        } catch {
          // an investigation would swallow this into a partial result
        }
        return "partial";
      },
    );
    expect(outcome.budgetStopped).toBe(true);
  });

  it("the budget resets at the next UTC day", () => {
    const seconds = secondsUntilBudgetReset(Date.UTC(2026, 11, 1, 22, 0, 0));
    expect(seconds).toBe(2 * 3600);
    expect(utcDay(Date.UTC(2026, 11, 1, 23, 59, 59))).toBe("2026-12-01");
    expect(utcDay(Date.UTC(2026, 11, 2, 0, 0, 0))).toBe("2026-12-02");
  });
});

describe("alerts at 25 / 50 / 75 / 100 percent", () => {
  it("emails once per threshold, never again that day, even after a restart", async () => {
    configureBudgetDb(db);

    await recordBlockchairUnits(24);
    await flush();
    expect(sendMock).not.toHaveBeenCalled();

    await recordBlockchairUnits(1); // 25
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(1);

    await recordBlockchairUnits(5); // still past 25, nothing new
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(1);

    await recordBlockchairUnits(45); // 75: crosses 50 and 75 together
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(3);
    expect((await usageRow())?.alerted_percents.sort((a, b) => a - b)).toEqual([
      25, 50, 75,
    ]);

    // Restart: the claimed thresholds come from the database, not memory.
    resetBudgetStateForTests();
    configureBudgetDb(db);
    await ensureBudgetLoaded();
    await recordBlockchairUnits(1);
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(3);

    await recordBlockchairUnits(30); // 100
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(4);
  });

  it("sends to support@skunkscan.net by default with no personal data", async () => {
    configureBudgetDb(db);
    await recordBlockchairUnits(50);
    await flush();

    const first = sendMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(first.to).toBe("support@skunkscan.net");
    expect(first.subject).toBe("[SkunkScan] Blockchair daily budget 25% used");
    expect(first.text).toContain("Used: 50 of 100 units.");
    expect(first.text).toContain(
      "resets at 00:00 UTC every day (02:00 in Cyprus in winter, 03:00 in summer)",
    );
    expect(first.text).toContain("no personal data");
  });

  it("honours the configured thresholds and recipient", async () => {
    process.env.SKUNKSCAN_BUDGET_ALERT_PERCENTS = "10,90";
    process.env.SKUNKSCAN_ALERT_EMAIL_TO = "alerts@example.test";
    configureBudgetDb(db);
    await recordBlockchairUnits(10);
    await flush();
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect((sendMock.mock.calls[0]?.[0] as { to: string }).to).toBe(
      "alerts@example.test",
    );
  });

  it("the 100% email says new checks are being refused", () => {
    const email = buildBudgetAlertEmail({
      percent: 100,
      units: 1500,
      budget: 1500,
      day: "2026-12-01",
    });
    expect(email.text).toContain("now being refused");
    const test = buildBudgetAlertEmail({
      percent: 25,
      units: 375,
      budget: 1500,
      day: "2026-12-01",
      subjectPrefix: "[TEST] ",
    });
    expect(test.subject).toBe(
      "[TEST] [SkunkScan] Blockchair daily budget 25% used",
    );
  });
});

describe("xpub minimum", () => {
  it("tops an xpub investigation up to 45 units", async () => {
    configureBudgetDb(db);
    const outcome = await withInvestigationTally({ isXpub: true }, async () => {
      await recordBlockchairUnits(4);
      return "ok";
    });
    expect(outcome.units).toBe(45);
    expect((await usageRow())?.units).toBe(45);
  });

  it("does not top up when it already used more, or for an ordinary address", async () => {
    configureBudgetDb(db);
    const big = await withInvestigationTally({ isXpub: true }, async () => {
      await recordBlockchairUnits(50);
    });
    expect(big.units).toBe(50);

    const single = await withInvestigationTally({ isXpub: false }, async () => {
      await recordBlockchairUnits(4);
    });
    expect(single.units).toBe(4);
    expect((await usageRow())?.units).toBe(54);
  });
});

describe("database down", () => {
  it("keeps counting in memory and does not throw", async () => {
    const brokenDb = {
      execute: async () => {
        throw new Error("connection refused");
      },
    } as unknown as RuntimeDb;
    configureBudgetDb(brokenDb);

    await expect(recordBlockchairUnits(60)).resolves.toBeUndefined();
    await expect(recordBlockchairUnits(40)).resolves.toBeUndefined();
    expect(getBudgetSnapshot().units).toBe(100);
    expect(isBudgetExhausted()).toBe(true);
  });
});
