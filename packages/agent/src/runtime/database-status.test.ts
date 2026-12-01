import { afterEach, describe, expect, it, vi } from "vitest";
import { detectAdapterProvider, evaluateReadiness, probeDatabase } from "./database-status";

vi.mock("drizzle-orm", () => ({
  sql: {
    raw: (text: string) => ({ __sql: text, queryChunks: [text] }),
  },
}));

// Stand-ins named like plugin-sql's real (unexported) adapter classes.
class PgDatabaseAdapter {
  db: unknown;
  getManager() {
    return {};
  }
  constructor(db?: unknown) {
    this.db = db;
  }
}
class PgliteDatabaseAdapter {
  db: unknown;
  constructor(db?: unknown) {
    this.db = db;
  }
}

const RAILWAY = { RAILWAY_ENVIRONMENT_ID: "env-123" };

afterEach(() => {
  vi.useRealTimers();
});

describe("detectAdapterProvider", () => {
  it("identifies the adapter actually in use", () => {
    expect(detectAdapterProvider(new PgDatabaseAdapter())).toBe("postgres");
    expect(detectAdapterProvider(new PgliteDatabaseAdapter())).toBe("pglite");
  });

  it("falls back to the Postgres-only getManager() method", () => {
    expect(detectAdapterProvider({ getManager: () => ({}) })).toBe("postgres");
  });

  it("returns unknown for anything it can't identify", () => {
    expect(detectAdapterProvider(undefined)).toBe("unknown");
    expect(detectAdapterProvider(null)).toBe("unknown");
    expect(detectAdapterProvider({})).toBe("unknown");
    expect(detectAdapterProvider("postgres")).toBe("unknown");
  });
});

describe("probeDatabase", () => {
  it("runs a real SELECT 1 and reports ok with the provider", async () => {
    const execute = vi.fn(async () => [{ "?column?": 1 }]);
    const runtime = { adapter: new PgDatabaseAdapter({ execute }) };

    await expect(probeDatabase(runtime)).resolves.toEqual({ status: "ok", provider: "postgres" });
    expect(execute).toHaveBeenCalledTimes(1);
    expect((execute.mock.calls[0] as unknown as [{ __sql: string }])[0].__sql).toBe("SELECT 1");
  });

  it("reports error when the query throws", async () => {
    const runtime = {
      adapter: new PgDatabaseAdapter({
        execute: async () => {
          throw new Error("connection refused");
        },
      }),
    };

    await expect(probeDatabase(runtime)).resolves.toEqual({ status: "error", provider: "postgres" });
  });

  it("reports error when the query hangs past the timeout", async () => {
    vi.useFakeTimers();
    const runtime = {
      adapter: new PgDatabaseAdapter({ execute: () => new Promise(() => undefined) }),
    };

    const probe = probeDatabase(runtime, 2000);
    await vi.advanceTimersByTimeAsync(2001);

    await expect(probe).resolves.toEqual({ status: "error", provider: "postgres" });
  });

  it("reports unknown with no runtime, or no database handle", async () => {
    await expect(probeDatabase(null)).resolves.toEqual({ status: "unknown", provider: "unknown" });
    await expect(probeDatabase({ adapter: new PgliteDatabaseAdapter() })).resolves.toEqual({
      status: "unknown",
      provider: "pglite",
    });
  });
});

describe("evaluateReadiness", () => {
  it("200 when the database answers and is postgres on Railway", () => {
    expect(evaluateReadiness({ status: "ok", provider: "postgres" }, RAILWAY)).toEqual({
      ready: true,
      httpStatus: 200,
    });
  });

  it("503 when the database check fails or isn't available yet", () => {
    const failed = evaluateReadiness({ status: "error", provider: "postgres" }, RAILWAY);
    expect(failed).toMatchObject({ ready: false, httpStatus: 503, reason: "database check failed" });

    const unknown = evaluateReadiness({ status: "unknown", provider: "unknown" }, RAILWAY);
    expect(unknown).toMatchObject({ ready: false, httpStatus: 503 });
  });

  it("503 on Railway when the provider is pglite - even though the database answers", () => {
    const decision = evaluateReadiness({ status: "ok", provider: "pglite" }, RAILWAY);
    expect(decision.httpStatus).toBe(503);
    expect(decision.reason).toContain("pglite");
  });

  it("503 on Railway when the provider can't be identified (fails closed)", () => {
    expect(evaluateReadiness({ status: "ok", provider: "unknown" }, RAILWAY).httpStatus).toBe(503);
  });

  it("200 on Railway with pglite only when the override is set", () => {
    expect(
      evaluateReadiness(
        { status: "ok", provider: "pglite" },
        { ...RAILWAY, ELIZA_ALLOW_EPHEMERAL_DATABASE: "1" },
      ).httpStatus,
    ).toBe(200);
  });

  it("200 off Railway with pglite (local development)", () => {
    expect(evaluateReadiness({ status: "ok", provider: "pglite" }, {}).httpStatus).toBe(200);
  });

  it("still 503 off Railway when the database doesn't answer", () => {
    expect(evaluateReadiness({ status: "error", provider: "pglite" }, {}).httpStatus).toBe(503);
  });
});
