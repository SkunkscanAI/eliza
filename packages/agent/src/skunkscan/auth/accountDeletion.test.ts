import { describe, expect, it, vi } from "vitest";
import { deleteAccount } from "./accountDeletion";
import type { RuntimeDb } from "../candidates/sql";

vi.mock("drizzle-orm", () => ({
  sql: {
    raw: (text: string) => ({ __sql: text, queryChunks: [text] }),
  },
}));

function fakeDb(rows: Array<Record<string, unknown>>) {
  const statements: string[] = [];
  const db = {
    execute: vi.fn(async (query: { __sql?: string }) => {
      statements.push(query.__sql ?? "");
      return rows;
    }),
  } as unknown as RuntimeDb;
  return { db, statements };
}

describe("deleteAccount", () => {
  it("removes sessions, tokens, saved searches and the user in ONE statement", async () => {
    const { db, statements } = fakeDb([{ id: "user-1" }]);

    await expect(deleteAccount(db, "user-1")).resolves.toBe(true);

    expect(statements).toHaveLength(1);
    const statement = statements[0].replace(/\s+/g, " ");
    expect(statement).toContain("DELETE FROM skunkscan.sessions WHERE user_id = 'user-1'");
    expect(statement).toContain(
      "DELETE FROM skunkscan.verification_tokens WHERE user_id = 'user-1'",
    );
    expect(statement).toContain("DELETE FROM skunkscan.investigations WHERE owner_id = 'user-1'");
    expect(statement).toContain("DELETE FROM skunkscan.users WHERE id = 'user-1' RETURNING id");
  });

  it("returns false when there was no such user", async () => {
    const { db } = fakeDb([]);
    await expect(deleteAccount(db, "ghost")).resolves.toBe(false);
  });

  it("quotes the user id so it can't break out of the statement", async () => {
    const { db, statements } = fakeDb([]);

    await deleteAccount(db, "x'; DROP TABLE skunkscan.users; --");

    expect(statements[0]).toContain("'x''; DROP TABLE skunkscan.users; --'");
    expect(statements[0]).not.toContain("'x'; DROP");
  });
});
