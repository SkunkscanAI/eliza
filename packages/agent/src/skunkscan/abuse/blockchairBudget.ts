/**
 * Daily Blockchair spending guard.
 *
 * Every Blockchair call records its `request_cost` here. The day's total (UTC
 * day) is kept in Postgres - only the number, no personal data - so it
 * survives restarts and redeploys. At each configured percentage of the daily
 * budget a warning is logged and one alert email is sent (once per threshold
 * per day, enforced in the database). At 100% no further Blockchair calls are
 * made until the next UTC midnight.
 *
 * If the database is unavailable the guard keeps serving: it counts in memory
 * and logs a warning (the in-memory count is replaced by the database total as
 * soon as a write succeeds again).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { logger } from "@elizaos/core";
import {
  executeRawSql,
  type RuntimeDb,
  sqlText,
  toText,
} from "../candidates/sql";
import { skunkscanEmailService } from "../email/service";
import { getAbuseConfig } from "./config";

export class BlockchairBudgetExceededError extends Error {
  constructor() {
    super("Blockchair daily budget is used up");
    this.name = "BlockchairBudgetExceededError";
  }
}

type DayState = {
  day: string;
  units: number;
  alerted: Set<number>;
  loaded: boolean;
};

let budgetDb: RuntimeDb | undefined;
let state: DayState = { day: "", units: 0, alerted: new Set(), loaded: false };
let lastDbWarningAt = 0;
const DB_WARNING_INTERVAL_MS = 5 * 60 * 1000;

/** Per-investigation tally (units used, and whether the budget stopped it). */
type Tally = { units: number; budgetStopped: boolean };
const tallyStorage = new AsyncLocalStorage<Tally>();

// Blockchair bills fractional units; keep 3 decimals (the column's scale) and
// show 1 decimal to humans.
function roundUnits(units: number): number {
  return Math.round(units * 1000) / 1000;
}
export function formatUnits(units: number): string {
  return String(Math.round(units * 10) / 10);
}

export function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Called once from the request path (idempotent). */
export function configureBudgetDb(db: RuntimeDb | undefined): void {
  if (db) budgetDb = db;
}

function warnDbProblem(error: unknown): void {
  const now = Date.now();
  if (now - lastDbWarningAt < DB_WARNING_INTERVAL_MS) return;
  lastDbWarningAt = now;
  logger.warn(
    { error: error instanceof Error ? error.message : String(error) },
    "[BlockchairBudget] Database unavailable - counting Blockchair usage in memory only until it recovers",
  );
}

function rollDayIfNeeded(now = Date.now()): void {
  const today = utcDay(now);
  if (state.day !== today) {
    state = { day: today, units: 0, alerted: new Set(), loaded: false };
  }
}

async function loadFromDb(now = Date.now()): Promise<void> {
  rollDayIfNeeded(now);
  if (state.loaded || !budgetDb) return;
  const day = state.day;
  try {
    const rows = await executeRawSql(
      budgetDb,
      `SELECT units, alerted_percents FROM skunkscan.blockchair_usage WHERE day = ${sqlText(day)}`,
    );
    if (state.day !== day) return;
    if (rows[0]) {
      state.units = Math.max(
        state.units,
        Number(toText(rows[0].units, "0")) || 0,
      );
      state.alerted = new Set(parseIntArray(rows[0].alerted_percents));
    }
    state.loaded = true;
  } catch (error) {
    warnDbProblem(error);
  }
}

function parseIntArray(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number).filter(Number.isFinite);
  if (typeof value === "string") {
    return value
      .replace(/[{}]/g, "")
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "")
      .map(Number)
      .filter((n) => Number.isFinite(n));
  }
  return [];
}

export function getBudgetSnapshot(): {
  day: string;
  units: number;
  budget: number;
} {
  rollDayIfNeeded();
  return {
    day: state.day,
    units: state.units,
    budget: getAbuseConfig().blockchairDailyBudget,
  };
}

export function isBudgetExhausted(): boolean {
  rollDayIfNeeded();
  return state.units >= getAbuseConfig().blockchairDailyBudget;
}

/** Loads today's total from the database (once per day/process). */
export async function ensureBudgetLoaded(): Promise<void> {
  await loadFromDb();
}

/** Seconds until the next UTC midnight (when the budget resets). */
export function secondsUntilBudgetReset(now = Date.now()): number {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return Math.max(1, Math.ceil((next.getTime() - now) / 1000));
}

/** Throws BlockchairBudgetExceededError when no more calls are allowed. */
export function assertBudgetAvailable(): void {
  if (isBudgetExhausted()) {
    const tally = tallyStorage.getStore();
    if (tally) tally.budgetStopped = true;
    throw new BlockchairBudgetExceededError();
  }
}

/**
 * Runs `work` while tallying the Blockchair units it uses. For an xpub the
 * total is topped up to the configured minimum afterwards.
 */
export async function withInvestigationTally<T>(
  options: { isXpub: boolean },
  work: () => Promise<T>,
): Promise<{ value: T; units: number; budgetStopped: boolean }> {
  const tally: Tally = { units: 0, budgetStopped: false };
  const value = await tallyStorage.run(tally, work);

  if (options.isXpub) {
    const minimum = getAbuseConfig().xpubMinUnits;
    if (tally.units < minimum) {
      const topUp = minimum - tally.units;
      tally.units += topUp;
      await recordBlockchairUnits(topUp, { skipTally: true });
    }
  }

  return { value, units: tally.units, budgetStopped: tally.budgetStopped };
}

function alertSubject(percent: number, prefix: string): string {
  return `${prefix}[SkunkScan] Blockchair daily budget ${percent}% used`;
}

export function buildBudgetAlertEmail(input: {
  percent: number;
  units: number;
  budget: number;
  day: string;
  subjectPrefix?: string;
}): { subject: string; text: string; html: string } {
  const { percent, units, budget, day } = input;
  const exhausted = percent >= 100;
  const lines = [
    `SkunkScan's Blockchair usage for ${day} (UTC) has reached ${percent}% of the daily budget.`,
    ``,
    `Used: ${formatUnits(units)} of ${budget} units.`,
    exhausted
      ? `New checks that need fresh Blockchair data are now being refused ("busy, try again tomorrow") until the budget resets. Results already cached are still served.`
      : `Nothing has been stopped yet.`,
    ``,
    `The budget resets at 00:00 UTC every day (02:00 in Cyprus in winter, 03:00 in summer).`,
    ``,
    `This is an automatic message. It contains no personal data.`,
  ];
  const text = lines.join("\n");
  const html = `<p>${lines
    .filter((line) => line !== "")
    .map((line) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;"))
    .join("</p><p>")}</p>`;
  return {
    subject: alertSubject(percent, input.subjectPrefix ?? ""),
    text,
    html,
  };
}

async function sendAlert(
  percent: number,
  units: number,
  budget: number,
  day: string,
): Promise<void> {
  const email = buildBudgetAlertEmail({ percent, units, budget, day });
  const sent = await skunkscanEmailService.send({
    to: getAbuseConfig().alertEmailTo,
    subject: email.subject,
    html: email.html,
    text: email.text,
  });
  if (!sent) {
    logger.warn(
      { percent, units, budget },
      "[BlockchairBudget] Budget alert email was not sent (email not configured or the send failed)",
    );
  }
}

async function handleThresholds(
  previousUnits: number,
  units: number,
): Promise<void> {
  const config = getAbuseConfig();
  const budget = config.blockchairDailyBudget;
  const day = state.day;

  for (const percent of config.alertPercents) {
    const thresholdUnits = Math.ceil((budget * percent) / 100);
    if (units < thresholdUnits) continue;

    // Claim the threshold. With a database this is atomic and survives
    // restarts/replicas; without one it falls back to this process's memory.
    let claimed = false;
    if (budgetDb) {
      try {
        const rows = await executeRawSql(
          budgetDb,
          `UPDATE skunkscan.blockchair_usage
             SET alerted_percents = array_append(alerted_percents, ${percent})
           WHERE day = ${sqlText(day)} AND NOT (${percent} = ANY(alerted_percents))
           RETURNING 1 AS claimed`,
        );
        claimed = rows.length > 0;
      } catch (error) {
        warnDbProblem(error);
        claimed = !state.alerted.has(percent);
      }
    } else {
      claimed = !state.alerted.has(percent);
    }
    state.alerted.add(percent);
    if (!claimed) continue;

    logger.warn(
      {
        percent,
        units: roundUnits(units),
        budget,
        day,
        previousUnits: roundUnits(previousUnits),
      },
      `[BlockchairBudget] Blockchair daily budget reached ${percent}% (${formatUnits(units)}/${budget} units)`,
    );
    void sendAlert(percent, units, budget, day);
  }
}

/**
 * Records Blockchair units against today's total. Never throws: a database
 * problem falls back to the in-memory count.
 */
export async function recordBlockchairUnits(
  units: number,
  options: { skipTally?: boolean } = {},
): Promise<void> {
  if (!Number.isFinite(units) || units <= 0) return;
  rollDayIfNeeded();

  if (!options.skipTally) {
    const tally = tallyStorage.getStore();
    if (tally) tally.units += units;
  }

  const previousUnits = state.units;
  const day = state.day;
  state.units += units;

  if (budgetDb) {
    try {
      const rows = await executeRawSql(
        budgetDb,
        `INSERT INTO skunkscan.blockchair_usage (day, units, alerted_percents)
         VALUES (${sqlText(day)}, ${roundUnits(units)}, '{}')
         ON CONFLICT (day) DO UPDATE
           SET units = skunkscan.blockchair_usage.units + EXCLUDED.units, updated_at = now()
         RETURNING units`,
      );
      const total = Number(toText(rows[0]?.units, ""));
      if (state.day === day && Number.isFinite(total)) {
        state.units = Math.max(state.units, total);
        state.loaded = true;
      }
    } catch (error) {
      warnDbProblem(error);
    }
  }

  await handleThresholds(previousUnits, state.units);
}

/** Test helper. */
export function resetBudgetStateForTests(): void {
  budgetDb = undefined;
  state = { day: "", units: 0, alerted: new Set(), loaded: false };
  lastDbWarningAt = 0;
}
