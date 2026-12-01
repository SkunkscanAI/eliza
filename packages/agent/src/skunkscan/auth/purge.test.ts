import { logger } from "@elizaos/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureAuthPurgeStarted, purgeExpiredAuthRows } from "./purge";
import type { RuntimeDb } from "../candidates/sql";

vi.mock("drizzle-orm", () => ({
  sql: {
    raw: (text: string) => ({ __sql: text, queryChunks: [text] }),
  },
}));

function fakeDb(counts: number[]) {
  const statements: string[] = [];
  let call = 0;
  const db = {
    execute: vi.fn(async (query: { __sql?: string }) => {
      statements.push(query.__sql ?? "");
      return [{ purged: counts[call++ % counts.length] }];
    }),
  } as unknown as RuntimeDb;
  return { db, statements };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("purgeExpiredAuthRows", () => {
  it("deletes only EXPIRED sessions and tokens and reports how many", async () => {
    const { db, statements } = fakeDb([3, 5]);

    await expect(purgeExpiredAuthRows(db)).resolves.toEqual({ sessions: 3, tokens: 5 });

    expect(statements).toHaveLength(2);
    expect(statements[0].replace(/\s+/g, " ")).toContain(
      "DELETE FROM skunkscan.sessions WHERE expires_at < now()",
    );
    expect(statements[1].replace(/\s+/g, " ")).toContain(
      "DELETE FROM skunkscan.verification_tokens WHERE expires_at < now()",
    );
  });
});

describe("ensureAuthPurgeStarted", () => {
  it("runs once immediately, is idempotent, repeats every 6 hours, and logs start + every run", async () => {
    vi.useFakeTimers();
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const { db } = fakeDb([0]);

    ensureAuthPurgeStarted(db);
    ensureAuthPurgeStarted(db);
    await vi.advanceTimersByTimeAsync(1);
    expect(db.execute).toHaveBeenCalledTimes(2); // one purge run = sessions + tokens

    await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000);
    expect(db.execute).toHaveBeenCalledTimes(4);

    const lines = info.mock.calls.map((call) => String(call[1]));
    // exactly one "started" line (second ensure call is a no-op)...
    expect(lines.filter((line) => line.includes("purge job started"))).toHaveLength(1);
    // ...and one summary line per run, even though nothing was deleted (0/0).
    const runs = info.mock.calls.filter((call) => String(call[1]).includes("purge run finished"));
    expect(runs).toHaveLength(2);
    for (const call of runs) {
      expect(call[0]).toEqual({ sessions: 0, tokens: 0 });
    }

    info.mockRestore();
  });

  it("logs only counts - never row data (no ids, emails or addresses)", async () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    // Re-use the module's already-started timer by calling the purge path directly.
    const { db } = fakeDb([2, 3]);
    await purgeExpiredAuthRows(db);
    // purgeExpiredAuthRows itself doesn't log; the per-run line (counts only) is
    // asserted above. Nothing in this module logs a row.
    expect(info).not.toHaveBeenCalled();
    info.mockRestore();
  });
});
