/**
 * Boot guard: never silently run on the temporary embedded database.
 *
 * PGlite (the fallback when no Postgres is configured) keeps its files on the
 * container's own disk, which is wiped on every redeploy - accounts, sessions
 * and saved searches vanish. On Railway that is always a misconfiguration, so
 * the process refuses to start when the RESOLVED provider is pglite (not merely
 * when POSTGRES_URL is missing: the same outcome also happens when an explicit
 * `database.provider: "pglite"` in the agent config overrides a set POSTGRES_URL).
 *
 * Railway is detected from RAILWAY_ENVIRONMENT_ID, which the platform sets in
 * every service. ELIZA_ALLOW_EPHEMERAL_DATABASE=1 overrides the refusal (it still
 * logs an error); ELIZA_REQUIRE_PERSISTENT_DATABASE=1 turns the guard on for any
 * other host. Local development is unaffected.
 */
import { logger } from "@elizaos/core";

export type DatabaseProvider = "postgres" | "pglite";
type Env = Record<string, string | undefined>;

function flagEnabled(env: Env, key: string): boolean {
  const value = env[key]?.trim().toLowerCase();
  return value === "1" || value === "true";
}

export function isRailwayEnvironment(env: Env = process.env): boolean {
  return Boolean(env.RAILWAY_ENVIRONMENT_ID?.trim());
}

export function ephemeralDatabaseOverridden(env: Env = process.env): boolean {
  return flagEnabled(env, "ELIZA_ALLOW_EPHEMERAL_DATABASE");
}

export function persistentDatabaseRequired(env: Env = process.env): boolean {
  return isRailwayEnvironment(env) || flagEnabled(env, "ELIZA_REQUIRE_PERSISTENT_DATABASE");
}

export type DatabaseGuardDecision =
  | { action: "allow" }
  | { action: "warn"; message: string }
  | { action: "refuse"; message: string };

const REFUSAL_MESSAGE =
  "[eliza] Refusing to start: the database provider resolved to PGlite (embedded, stored on " +
  "the container's temporary disk), so every account, session and saved search would be lost " +
  "at the next restart. Set POSTGRES_URL to your Postgres service (on Railway: a reference " +
  "variable such as ${{<postgres service name>.DATABASE_URL}}) and make sure the agent config " +
  'has no explicit database.provider "pglite". To run on the temporary database anyway ' +
  "(not recommended), set ELIZA_ALLOW_EPHEMERAL_DATABASE=1.";

const OVERRIDE_MESSAGE =
  "[eliza] WARNING: running on the temporary embedded PGlite database (ELIZA_ALLOW_EPHEMERAL_DATABASE " +
  "is set). All data stored in it is lost at the next restart or redeploy.";

export function evaluateDatabaseGuard(
  provider: DatabaseProvider,
  env: Env = process.env,
): DatabaseGuardDecision {
  if (provider === "postgres") return { action: "allow" };
  if (!persistentDatabaseRequired(env)) return { action: "allow" };
  if (ephemeralDatabaseOverridden(env)) return { action: "warn", message: OVERRIDE_MESSAGE };
  return { action: "refuse", message: REFUSAL_MESSAGE };
}

export class EphemeralDatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EphemeralDatabaseError";
  }
}

export function enforceDatabaseGuard(provider: DatabaseProvider, env: Env = process.env): void {
  const decision = evaluateDatabaseGuard(provider, env);
  if (decision.action === "allow") return;

  logger.error(decision.message);
  if (decision.action === "refuse") {
    throw new EphemeralDatabaseError(decision.message);
  }
}
