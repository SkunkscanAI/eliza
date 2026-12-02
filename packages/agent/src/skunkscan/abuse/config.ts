/**
 * Abuse-protection settings for the public SkunkScan checks. Every number is
 * an environment variable with a default, read at call time (not import time)
 * so tests and a redeploy with new values behave predictably.
 */
import { logger } from "@elizaos/core";
import { SUPPORTED_CHAINS, type SupportedChain } from "../types";

function readPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    logger.warn(
      { name, value: raw, fallback },
      "[SkunkscanAbuse] Ignoring invalid setting - using the default",
    );
    return fallback;
  }
  return value;
}

export type AbuseConfig = {
  checksPerDayAnonymous: number;
  checksPerDayUser: number;
  checksPerDayUserPerIp: number;
  checksPerMinute: number;
  blockchairDailyBudget: number;
  xpubMinUnits: number;
  alertPercents: number[];
  alertEmailTo: string;
  resultCacheTtlMs: number;
  priceCacheTtlMs: number;
};

const DEFAULT_ALERT_PERCENTS = [25, 50, 75, 100];

function readAlertPercents(): number[] {
  const raw = process.env.SKUNKSCAN_BUDGET_ALERT_PERCENTS?.trim();
  if (!raw) return DEFAULT_ALERT_PERCENTS;
  const parsed = raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value > 0 && value <= 100);
  if (parsed.length === 0) {
    logger.warn(
      { value: raw },
      "[SkunkscanAbuse] Ignoring invalid SKUNKSCAN_BUDGET_ALERT_PERCENTS - using 25,50,75,100",
    );
    return DEFAULT_ALERT_PERCENTS;
  }
  return Array.from(new Set(parsed)).sort((a, b) => a - b);
}

export function getAbuseConfig(): AbuseConfig {
  return {
    checksPerDayAnonymous: readPositiveInt("SKUNKSCAN_CHECKS_PER_DAY_ANON", 2),
    checksPerDayUser: readPositiveInt("SKUNKSCAN_CHECKS_PER_DAY_USER", 5),
    checksPerDayUserPerIp: readPositiveInt(
      "SKUNKSCAN_CHECKS_PER_DAY_USER_PER_IP",
      20,
    ),
    checksPerMinute: readPositiveInt("SKUNKSCAN_CHECKS_PER_MINUTE", 5),
    blockchairDailyBudget: readPositiveInt(
      "SKUNKSCAN_BLOCKCHAIR_DAILY_BUDGET",
      1500,
    ),
    xpubMinUnits: readPositiveInt("SKUNKSCAN_XPUB_MIN_UNITS", 45),
    alertPercents: readAlertPercents(),
    alertEmailTo:
      process.env.SKUNKSCAN_ALERT_EMAIL_TO?.trim() || "support@skunkscan.net",
    resultCacheTtlMs:
      readPositiveInt("SKUNKSCAN_RESULT_CACHE_TTL_SECONDS", 600) * 1000,
    priceCacheTtlMs:
      readPositiveInt("SKUNKSCAN_PRICE_CACHE_TTL_SECONDS", 60) * 1000,
  };
}

/**
 * Chains the PUBLIC API accepts. Bitcoin only by default; set
 * SKUNKSCAN_ENABLED_CHAINS (comma-separated, e.g. "bitcoin,ethereum") to
 * re-enable others. Unknown names are ignored.
 */
export function getEnabledChains(): SupportedChain[] {
  const raw = process.env.SKUNKSCAN_ENABLED_CHAINS?.trim();
  if (!raw) return ["bitcoin"];
  const requested = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const enabled = SUPPORTED_CHAINS.filter((chain) => requested.includes(chain));
  if (enabled.length === 0) {
    logger.warn(
      { value: raw },
      "[SkunkscanAbuse] SKUNKSCAN_ENABLED_CHAINS names no known chain - using bitcoin only",
    );
    return ["bitcoin"];
  }
  return enabled;
}

export function isChainEnabled(chain: string): chain is SupportedChain {
  return (getEnabledChains() as string[]).includes(chain);
}
