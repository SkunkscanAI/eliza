/**
 * Orchestrates the abuse protections around one public check (used by both
 * /api/skunkscan/trust-check and /api/skunkscan/wallet, which share one pool):
 *
 *   burst limit -> result cache / coalescing -> (fresh only) address format
 *   check -> Blockchair budget -> daily limit -> investigation, tallied.
 *
 * A cache hit uses no daily quota (it costs nothing) but still counts toward
 * the burst limit. Address-format failures never use quota or budget.
 */
import { logger } from "@elizaos/core";
import { isBitcoinXpub } from "../blockchair";
import { requireBlockchainConnector } from "../chains/registry";
import {
  getSanctionsListStatus,
  sanctionsListsFor,
} from "../exposure/sanctionsRegistry";
import type { SupportedChain } from "../types";
import {
  ensureBudgetLoaded,
  isBudgetExhausted,
  secondsUntilBudgetReset,
  withInvestigationTally,
} from "./blockchairBudget";
import { buildCacheKey, InvestigationCache } from "./investigationCache";
import { checkBurst, checkDaily, type Visitor } from "./visitorLimits";

export const BUSY_MESSAGE =
  "SkunkScan is very busy right now. Please try again tomorrow.";

export type LimitedReply = {
  limited: true;
  status: 429 | 503;
  retryAfterSeconds: number;
  body: {
    error: "rate_limited" | "service_busy";
    message: string;
    retryAfterSeconds: number;
    resetsAt: string;
    action?: { label: string; href: string };
  };
};

export type GuardedOutcome<R> =
  | { limited: false; result: R; cached: boolean }
  | LimitedReply;

type Outcome<R> = { result: R; budgetStopped: boolean };

const cache = new InvestigationCache<Outcome<unknown>>();

function busyReply(): LimitedReply {
  const retryAfterSeconds = secondsUntilBudgetReset();
  return {
    limited: true,
    status: 503,
    retryAfterSeconds,
    body: {
      error: "service_busy",
      message: BUSY_MESSAGE,
      retryAfterSeconds,
      resetsAt: new Date(Date.now() + retryAfterSeconds * 1000).toISOString(),
    },
  };
}

async function addressIsWellFormed(
  chain: SupportedChain,
  address: string,
): Promise<boolean> {
  try {
    const validation =
      await requireBlockchainConnector(chain).validateAddress(address);
    // Only a definite "invalid" skips the accounting; anything unexpected is
    // treated as well-formed so protections stay on.
    return !(
      validation.status !== "error" && validation.data?.isValid === false
    );
  } catch {
    return true;
  }
}

export async function runGuardedCheck<R extends { status?: string }>(input: {
  visitor: Visitor;
  chain: SupportedChain;
  address: string;
  investigate: () => Promise<R>;
}): Promise<GuardedOutcome<R>> {
  const { visitor, chain, address, investigate } = input;

  const burst = checkBurst(visitor);
  if (!burst.allowed) {
    return {
      limited: true,
      status: 429,
      retryAfterSeconds: burst.retryAfterSeconds,
      body: {
        error: "rate_limited",
        message: burst.message,
        retryAfterSeconds: burst.retryAfterSeconds,
        resetsAt: burst.resetsAt,
      },
    };
  }

  // A result made while a sanctions list was missing must not be served from
  // the cache once it is back, and the other way round.
  const missing = sanctionsListsFor(chain).filter(
    (id) => !getSanctionsListStatus(id).connected,
  );
  const unscreened = missing.length > 0 ? `|unscreened:${missing.join(",")}` : "";
  const key = `${buildCacheKey(chain, address)}${unscreened}`;
  const lookup = cache.lookup(key);

  if (lookup.kind === "hit") {
    return { limited: false, result: lookup.value.result as R, cached: true };
  }

  if (lookup.kind === "inflight") {
    const shared = (await lookup.promise) as Outcome<R>;
    return shared.budgetStopped
      ? busyReply()
      : { limited: false, result: shared.result, cached: true };
  }

  // Fresh investigation from here on.
  if (!(await addressIsWellFormed(chain, address))) {
    // The investigation itself rejects it locally, with no provider calls.
    return { limited: false, result: await investigate(), cached: false };
  }

  await ensureBudgetLoaded();
  if (isBudgetExhausted()) {
    logger.info(
      { chain },
      "[AbuseGuard] Check refused - Blockchair daily budget is used up",
    );
    return busyReply();
  }

  const daily = checkDaily(visitor);
  if (!daily.allowed) {
    return {
      limited: true,
      status: 429,
      retryAfterSeconds: daily.retryAfterSeconds,
      body: {
        error: "rate_limited",
        message: daily.message,
        retryAfterSeconds: daily.retryAfterSeconds,
        resetsAt: daily.resetsAt,
        ...(daily.action ? { action: daily.action } : {}),
      },
    };
  }

  const outcome = (await cache.run(
    key,
    async () => {
      const tallied = await withInvestigationTally(
        { isXpub: chain === "bitcoin" && isBitcoinXpub(address) },
        investigate,
      );
      // No address or visitor data in this line - only how much a fresh check
      // cost, so the real per-check price is visible in the logs.
      logger.info(
        {
          chain,
          units: Math.round(tallied.units * 10) / 10,
          budgetStopped: tallied.budgetStopped,
        },
        "[AbuseGuard] Fresh check finished",
      );
      return {
        result: tallied.value,
        budgetStopped: tallied.budgetStopped,
      } as Outcome<unknown>;
    },
    (value) =>
      !value.budgetStopped &&
      (value.result as { status?: string }).status === "supported",
  )) as Outcome<R>;

  if (outcome.budgetStopped) return busyReply();
  return { limited: false, result: outcome.result, cached: false };
}

/** Test helper. */
export function clearCheckCacheForTests(): void {
  cache.clear();
}
