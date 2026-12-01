import { logger } from "@elizaos/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enforceDatabaseGuard,
  EphemeralDatabaseError,
  evaluateDatabaseGuard,
  isRailwayEnvironment,
} from "./database-guard";

const RAILWAY = { RAILWAY_ENVIRONMENT_ID: "env-123" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("evaluateDatabaseGuard", () => {
  it("refuses the embedded provider on Railway", () => {
    const decision = evaluateDatabaseGuard("pglite", RAILWAY);
    expect(decision.action).toBe("refuse");
    expect((decision as { message: string }).message).toContain("POSTGRES_URL");
    expect((decision as { message: string }).message).toContain("ELIZA_ALLOW_EPHEMERAL_DATABASE");
  });

  it("checks the resolved provider: postgres on Railway is allowed", () => {
    expect(evaluateDatabaseGuard("postgres", RAILWAY).action).toBe("allow");
  });

  it("the override lets pglite run on Railway, but still warns", () => {
    for (const value of ["1", "true", "TRUE"]) {
      const decision = evaluateDatabaseGuard("pglite", {
        ...RAILWAY,
        ELIZA_ALLOW_EPHEMERAL_DATABASE: value,
      });
      expect(decision.action).toBe("warn");
    }
  });

  it("any other override value does NOT override", () => {
    for (const value of ["0", "false", "yes", ""]) {
      expect(
        evaluateDatabaseGuard("pglite", { ...RAILWAY, ELIZA_ALLOW_EPHEMERAL_DATABASE: value })
          .action,
      ).toBe("refuse");
    }
  });

  it("does nothing off Railway (local development keeps its PGlite fallback)", () => {
    expect(evaluateDatabaseGuard("pglite", {}).action).toBe("allow");
    expect(evaluateDatabaseGuard("pglite", { NODE_ENV: "production" }).action).toBe("allow");
  });

  it("ELIZA_REQUIRE_PERSISTENT_DATABASE turns the guard on for other hosts", () => {
    expect(
      evaluateDatabaseGuard("pglite", { ELIZA_REQUIRE_PERSISTENT_DATABASE: "1" }).action,
    ).toBe("refuse");
    expect(
      evaluateDatabaseGuard("pglite", {
        ELIZA_REQUIRE_PERSISTENT_DATABASE: "1",
        ELIZA_ALLOW_EPHEMERAL_DATABASE: "1",
      }).action,
    ).toBe("warn");
  });

  it("an empty RAILWAY_ENVIRONMENT_ID doesn't count as Railway", () => {
    expect(isRailwayEnvironment({ RAILWAY_ENVIRONMENT_ID: "  " })).toBe(false);
    expect(isRailwayEnvironment(RAILWAY)).toBe(true);
  });
});

describe("enforceDatabaseGuard", () => {
  it("throws an EphemeralDatabaseError and logs an error when refusing", () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    expect(() => enforceDatabaseGuard("pglite", RAILWAY)).toThrow(EphemeralDatabaseError);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("logs a loud error but does not throw when overridden", () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    expect(() =>
      enforceDatabaseGuard("pglite", { ...RAILWAY, ELIZA_ALLOW_EPHEMERAL_DATABASE: "1" }),
    ).not.toThrow();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("is silent when postgres is in use", () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    expect(() => enforceDatabaseGuard("postgres", RAILWAY)).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });
});
