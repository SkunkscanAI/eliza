/**
 * Per-visitor limits for the public checks, kept ONLY in memory - no IP
 * address or account id is ever written to the database. Counters disappear
 * on restart/redeploy and after their window, which is a deliberate trade-off.
 *
 * Two kinds of limit:
 *  - burst: N checks per minute per visitor, counted for every request
 *    (including ones answered from the result cache);
 *  - daily: a 24h window from the visitor's first counted check, counted only
 *    when a check actually has to do a fresh investigation (a cache hit costs
 *    nothing, so it never uses the daily quota).
 *
 * A "visitor" is the account id when logged in, otherwise the client address.
 * A logged-in visitor additionally counts against a per-network ceiling, so
 * many accounts behind one address can't multiply the allowance.
 */
import { getAbuseConfig } from "./config";

type Entry = { count: number; resetAt: number };

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_THRESHOLD = 5_000;
// Hard ceiling on tracked visitors so a flood of distinct addresses can't
// grow memory without bound; beyond it new keys are tracked after a sweep.
const MAX_TRACKED_KEYS = 100_000;

export class WindowCounter {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly windowMs: number) {}

  private sweep(now: number): void {
    if (this.entries.size <= SWEEP_THRESHOLD) return;
    for (const [key, entry] of this.entries) {
      if (now > entry.resetAt) this.entries.delete(key);
    }
    if (this.entries.size > MAX_TRACKED_KEYS) {
      // Still too big after dropping expired ones: drop the oldest windows.
      const sorted = [...this.entries.entries()].sort(
        (a, b) => a[1].resetAt - b[1].resetAt,
      );
      for (const [key] of sorted.slice(
        0,
        this.entries.size - MAX_TRACKED_KEYS,
      )) {
        this.entries.delete(key);
      }
    }
  }

  /** Whether one more would be allowed, and when the window ends. Does not count. */
  peek(
    key: string,
    limit: number,
    now = Date.now(),
  ): { allowed: boolean; resetAt: number } {
    const entry = this.entries.get(key);
    if (!entry || now > entry.resetAt)
      return { allowed: true, resetAt: now + this.windowMs };
    return { allowed: entry.count < limit, resetAt: entry.resetAt };
  }

  /** Counts one. Call only after peek() said allowed. */
  commit(key: string, now = Date.now()): void {
    this.sweep(now);
    const entry = this.entries.get(key);
    if (!entry || now > entry.resetAt) {
      this.entries.set(key, { count: 1, resetAt: now + this.windowMs });
    } else {
      entry.count += 1;
    }
  }

  reset(): void {
    this.entries.clear();
  }
}

const burstCounter = new WindowCounter(MINUTE_MS);
const anonymousDailyCounter = new WindowCounter(DAY_MS);
const accountDailyCounter = new WindowCounter(DAY_MS);
const accountPerIpDailyCounter = new WindowCounter(DAY_MS);

export type Visitor = {
  /** Client address (always known). */
  ip: string;
  /** Account id when logged in. */
  userId: string | null;
};

export type LimitKind =
  | "burst"
  | "anonymous-daily"
  | "account-daily"
  | "network-daily";

export type LimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      kind: LimitKind;
      limit: number;
      retryAfterSeconds: number;
      resetsAt: string;
      message: string;
      /** Set for anonymous visitors: a free account would raise the limit. */
      action?: { label: string; href: string };
    };

export function describeWait(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.ceil(seconds))} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 90) return `about ${minutes} minutes`;
  return `about ${Math.round(seconds / 3600)} hours`;
}

function formatUtcClock(timestampMs: number): string {
  const date = new Date(timestampMs);
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

function denied(
  kind: LimitKind,
  limit: number,
  resetAt: number,
  now: number,
  message: (reset: string) => string,
  action?: { label: string; href: string },
): LimitDecision {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
  const reset = `They reset in ${describeWait(retryAfterSeconds)} (at ${formatUtcClock(resetAt)}).`;
  return {
    allowed: false,
    kind,
    limit,
    retryAfterSeconds,
    resetsAt: new Date(resetAt).toISOString(),
    message: message(reset),
    ...(action ? { action } : {}),
  };
}

/** Burst check. Counts the request when allowed. Applies to every request. */
export function checkBurst(visitor: Visitor, now = Date.now()): LimitDecision {
  const config = getAbuseConfig();
  const key = visitor.userId ? `u:${visitor.userId}` : `ip:${visitor.ip}`;
  const state = burstCounter.peek(key, config.checksPerMinute, now);
  if (!state.allowed) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((state.resetAt - now) / 1000),
    );
    return {
      allowed: false,
      kind: "burst",
      limit: config.checksPerMinute,
      retryAfterSeconds,
      resetsAt: new Date(state.resetAt).toISOString(),
      message: `That's a lot of checks in a minute (${config.checksPerMinute} per minute). Please try again in ${describeWait(retryAfterSeconds)}.`,
    };
  }
  burstCounter.commit(key, now);
  return { allowed: true };
}

/**
 * Daily check, used only for a fresh (non-cached) investigation. Counts the
 * request when allowed; when denied nothing is counted.
 */
export function checkDaily(visitor: Visitor, now = Date.now()): LimitDecision {
  const config = getAbuseConfig();

  if (!visitor.userId) {
    const key = `ip:${visitor.ip}`;
    const state = anonymousDailyCounter.peek(
      key,
      config.checksPerDayAnonymous,
      now,
    );
    if (!state.allowed) {
      return denied(
        "anonymous-daily",
        config.checksPerDayAnonymous,
        state.resetAt,
        now,
        (reset) =>
          `The free checks from your network are used up for today (${config.checksPerDayAnonymous} per day). Create a free account to get ${config.checksPerDayUser} checks a day. ${reset}`,
        { label: "Create a free account", href: "/register" },
      );
    }
    anonymousDailyCounter.commit(key, now);
    return { allowed: true };
  }

  const accountKey = `u:${visitor.userId}`;
  const networkKey = `ip:${visitor.ip}`;
  const account = accountDailyCounter.peek(
    accountKey,
    config.checksPerDayUser,
    now,
  );
  if (!account.allowed) {
    return denied(
      "account-daily",
      config.checksPerDayUser,
      account.resetAt,
      now,
      (reset) =>
        `You've used your ${config.checksPerDayUser} checks for today (${config.checksPerDayUser} per day). ${reset}`,
    );
  }
  const network = accountPerIpDailyCounter.peek(
    networkKey,
    config.checksPerDayUserPerIp,
    now,
  );
  if (!network.allowed) {
    return denied(
      "network-daily",
      config.checksPerDayUserPerIp,
      network.resetAt,
      now,
      (reset) =>
        `Too many checks have come from your network today (${config.checksPerDayUserPerIp} per day for signed-in accounts). ${reset}`,
    );
  }
  accountDailyCounter.commit(accountKey, now);
  accountPerIpDailyCounter.commit(networkKey, now);
  return { allowed: true };
}

/** Test helper. */
export function resetVisitorLimits(): void {
  burstCounter.reset();
  anonymousDailyCounter.reset();
  accountDailyCounter.reset();
  accountPerIpDailyCounter.reset();
}
