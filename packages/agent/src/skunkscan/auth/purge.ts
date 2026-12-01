/**
 * Scheduled purge of expired login sessions and expired verification/reset
 * tokens. Nothing else ever removes them: a session row is deleted on logout or
 * password reset, but one that simply expires, and every token after its 24h/1h
 * window, would otherwise stay in the database forever.
 *
 * Started lazily (idempotent) from the first SkunkScan request, the same way
 * the sanctions-list refresh is started, and repeats every PURGE_INTERVAL_MS.
 * The DELETEs are idempotent, so several backend replicas running it is harmless.
 */
import { logger } from "@elizaos/core";
import { executeRawSql, toText, type RuntimeDb } from "../candidates/sql";

const SESSIONS_TABLE = "skunkscan.sessions";
const VERIFICATION_TOKENS_TABLE = "skunkscan.verification_tokens";

const PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type PurgeResult = { sessions: number; tokens: number };

async function deleteExpired(db: RuntimeDb, table: string): Promise<number> {
  const rows = await executeRawSql(
    db,
    `WITH deleted AS (
       DELETE FROM ${table} WHERE expires_at < now() RETURNING 1
     )
     SELECT count(*)::int AS purged FROM deleted`,
  );
  return Number(toText(rows[0]?.purged, "0")) || 0;
}

export async function purgeExpiredAuthRows(db: RuntimeDb): Promise<PurgeResult> {
  return {
    sessions: await deleteExpired(db, SESSIONS_TABLE),
    tokens: await deleteExpired(db, VERIFICATION_TOKENS_TABLE),
  };
}

let purgeTimer: ReturnType<typeof setInterval> | undefined;

async function runPurge(db: RuntimeDb): Promise<void> {
  try {
    const result = await purgeExpiredAuthRows(db);
    // Logged on EVERY run, including zero, so "is it running?" can be answered
    // from the logs. Counts only - no row contents, ids or addresses.
    logger.info(result, "[SkunkscanAuth] purge run finished: expired sessions and tokens deleted");
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      "[SkunkscanAuth] expired sessions/tokens purge failed - will retry on the next cycle",
    );
  }
}

export function ensureAuthPurgeStarted(db: RuntimeDb): void {
  if (purgeTimer) return;

  logger.info(
    { everyHours: PURGE_INTERVAL_MS / (60 * 60 * 1000) },
    "[SkunkscanAuth] expired sessions/tokens purge job started",
  );
  void runPurge(db);
  purgeTimer = setInterval(() => void runPurge(db), PURGE_INTERVAL_MS);

  // Don't keep the process alive solely for this timer.
  purgeTimer.unref?.();
}
