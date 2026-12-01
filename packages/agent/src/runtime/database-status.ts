/**
 * What database is the running agent ACTUALLY using, and does it answer?
 *
 * /api/health used to report `database: "ok"` whenever a runtime object existed,
 * without ever querying it - which is how a backend silently running on the
 * temporary embedded database looked healthy. This module detects the adapter
 * in use (not just the env vars that were supposed to select it), runs a real
 * `SELECT 1` with a short timeout, and turns the result into a readiness
 * decision for deploy gating.
 */
import { executeRawSql, type RuntimeDb } from "../skunkscan/candidates/sql.ts";
import {
  ephemeralDatabaseOverridden,
  persistentDatabaseRequired,
  type DatabaseProvider,
} from "./database-guard.ts";

type Env = Record<string, string | undefined>;

export type ActiveDatabaseProvider = DatabaseProvider | "unknown";

export type DatabaseProbe = {
  status: "ok" | "error" | "unknown";
  provider: ActiveDatabaseProvider;
};

// plugin-sql doesn't export its adapter classes, so identify them by name (its
// build keeps names - minify is off) and, as a fallback, by the one method only
// the Postgres adapter has (getManager). Anything unrecognised is "unknown".
export function detectAdapterProvider(adapter: unknown): ActiveDatabaseProvider {
  if (!adapter || typeof adapter !== "object") return "unknown";

  const candidate = adapter as { constructor?: { name?: string }; getManager?: unknown };
  const name = candidate.constructor?.name ?? "";

  if (/^pglite/i.test(name)) return "pglite";
  if (name === "PgDatabaseAdapter" || /^neon/i.test(name)) return "postgres";
  if (typeof candidate.getManager === "function") return "postgres";
  return "unknown";
}

const PROBE_TIMEOUT_MS = 2000;

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("database probe timed out")), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export async function probeDatabase(
  runtime: { adapter?: unknown } | null | undefined,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<DatabaseProbe> {
  if (!runtime) return { status: "unknown", provider: "unknown" };

  const provider = detectAdapterProvider(runtime.adapter);
  const db = (runtime.adapter as { db?: RuntimeDb } | undefined)?.db;
  if (!db) return { status: "unknown", provider };

  try {
    await withTimeout(executeRawSql(db, "SELECT 1"), timeoutMs);
    return { status: "ok", provider };
  } catch {
    return { status: "error", provider };
  }
}

export type ReadinessDecision = {
  ready: boolean;
  httpStatus: 200 | 503;
  reason?: string;
};

// 503 when the database doesn't answer, or when it isn't Postgres on a host that
// requires persistence (Railway, or ELIZA_REQUIRE_PERSISTENT_DATABASE) and the
// temporary database wasn't explicitly allowed. 200 otherwise.
export function evaluateReadiness(probe: DatabaseProbe, env: Env = process.env): ReadinessDecision {
  if (probe.status !== "ok") {
    return {
      ready: false,
      httpStatus: 503,
      reason: probe.status === "error" ? "database check failed" : "database not available yet",
    };
  }

  if (
    persistentDatabaseRequired(env) &&
    !ephemeralDatabaseOverridden(env) &&
    probe.provider !== "postgres"
  ) {
    return {
      ready: false,
      httpStatus: 503,
      reason: `database provider is "${probe.provider}", not postgres`,
    };
  }

  return { ready: true, httpStatus: 200 };
}
