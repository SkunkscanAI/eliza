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
  it("runs once immediately, is idempotent, and repeats every 6 hours", async () => {
    vi.useFakeTimers();
    const { db } = fakeDb([0]);

    ensureAuthPurgeStarted(db);
    ensureAuthPurgeStarted(db);
    await vi.advanceTimersByTimeAsync(1);
    expect(db.execute).toHaveBeenCalledTimes(2); // one purge run = sessions + tokens

    await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000);
    expect(db.execute).toHaveBeenCalledTimes(4);
  });
});
