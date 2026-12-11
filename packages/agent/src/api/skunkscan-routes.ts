import type http from "node:http";
import type { IAgentRuntime } from "@elizaos/core";
import { investigateWallet } from "../skunkscan/wallet";
import type { SupportedChain } from "../skunkscan/types";
import { getEnabledChains, isChainEnabled } from "../skunkscan/abuse/config";
import { runGuardedCheck, type LimitedReply } from "../skunkscan/abuse/checkGuard";
import { configureBudgetDb } from "../skunkscan/abuse/blockchairBudget";
import {
  ensureSanctionsRegistryStarted,
  getSanctionsStartupState,
} from "../skunkscan/exposure/sanctionsRegistry";
import { resolveClientAddress } from "../skunkscan/auth/client-address";
import { buildTrustCheckCard } from "../skunkscan/analyzers/trustCheckCard";
import type { RuntimeDb } from "../skunkscan/candidates/sql";
import { handleSkunkScanAuthRoute, resolveSessionUser } from "./skunkscan-auth-routes";
import { handleSkunkScanInvestigationsRoute } from "./skunkscan-investigations-routes";
import { evaluateReadiness, probeDatabase } from "../runtime/database-status";
import { ensureAuthPurgeStarted } from "../skunkscan/auth/purge";
import { InvestigationStore } from "../skunkscan/investigations/store";
import { buildInvestigationCaseFromWalletResult } from "../skunkscan/investigations/fromWalletResult";
import { shouldSaveToHistory } from "../skunkscan/investigations/historyPolicy";
import { logger } from "@elizaos/core";

// Same cast used by services/approval/sql.ts and
// services/knowledge-graph/sql.ts for the same purpose - `runtime.adapter.db`
// isn't typed as this narrow `{ execute }` shape at the @elizaos/core level,
// so every raw-SQL caller in this codebase narrows it the same way at the
// point of use. Returns undefined (not a throw) when no runtime/adapter is
// available - e.g. a standalone script - so pattern-alert detection can
// still run without persistence rather than fail the whole investigation.
function resolveRuntimeDb(runtime: IAgentRuntime | null | undefined): RuntimeDb | undefined {
  return (runtime?.adapter as { db?: RuntimeDb } | undefined)?.db;
}

type JsonHelper = (
  res: http.ServerResponse,
  data: unknown,
  status?: number,
) => void;

type ErrorHelper = (
  res: http.ServerResponse,
  message: string,
  status?: number,
) => void;

type ReadJsonBodyHelper = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
) => Promise<Record<string, unknown> | null>;

// Shared by both routes below - resolves and validates {chain, address} from
// the request body, or writes the appropriate error response itself and
// returns null so the caller just needs to check for that.
async function readWalletRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  helpers: {
    json: JsonHelper;
    readJsonBody: ReadJsonBodyHelper;
  },
): Promise<{ chain: SupportedChain; address: string } | null> {
  const body = await helpers.readJsonBody(req, res);
  if (!body) return null;

  const chain = typeof body.chain === "string" ? body.chain : getEnabledChains()[0];
  const address = typeof body.address === "string" ? body.address : "";

  if (!isChainEnabled(chain)) {
    helpers.json(
      res,
      {
        error: "Unsupported chain",
        supportedChains: getEnabledChains(),
      },
      400,
    );
    return null;
  }

  return { chain, address };
}

export async function handleSkunkScanRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
  method: string,
  helpers: {
    json: JsonHelper;
    error: ErrorHelper;
    readJsonBody: ReadJsonBodyHelper;
    // Optional so callers without a booted runtime (e.g. a future
    // standalone smoke test of this route module) still compile - pattern
    // alert detection degrades to non-persisted when this is absent, same
    // as investigateWallet()'s own `options.db` fallback.
    runtime?: IAgentRuntime | null;
  },
): Promise<boolean> {
  const db = resolveRuntimeDb(helpers.runtime);

  // Idempotent - starts the scheduled purge of expired sessions/tokens once.
  if (db) ensureAuthPurgeStarted(db);
  configureBudgetDb(db);

  // Deploy-gating readiness for Railway's healthcheck: 503 unless the database
  // answers and (on Railway) is real Postgres. Deliberately separate from
  // /api/health, which stays 200 on errors. No secrets in the body.
  if (pathname === "/api/skunkscan/ready") {
    if (method !== "GET") {
      helpers.error(res, "Method not allowed", 405);
      return true;
    }

    ensureSanctionsRegistryStarted();
    const probe = await probeDatabase(helpers.runtime);
    const database = evaluateReadiness(probe);
    // Wait for the sanctions list, but only up to its startup limit: a broken
    // download must never block a deploy.
    const sanctionsList = getSanctionsStartupState();
    const waiting = database.ready && sanctionsList === "loading";
    const decision = waiting
      ? { ready: false, httpStatus: 503, reason: "sanctions list not loaded yet" }
      : database;
    res.setHeader("Cache-Control", "no-store");
    helpers.json(
      res,
      {
        ready: decision.ready,
        database: probe.status,
        databaseProvider: probe.provider,
        sanctionsList,
        ...(decision.ready && sanctionsList !== "loaded"
          ? { warning: "sanctions list not loaded yet" }
          : {}),
        ...(decision.reason ? { reason: decision.reason } : {}),
      },
      decision.httpStatus,
    );
    return true;
  }

  // Which plugins are loaded, for the operator: names only. NOT exempt from
  // server.ts's token gate. It replaces /api/runtime, which SkunkScan-only mode
  // switches off.
  if (pathname === "/api/skunkscan/plugins") {
    if (method !== "GET") {
      helpers.error(res, "Method not allowed", 405);
      return true;
    }

    const plugins = (helpers.runtime?.plugins ?? []).map((plugin) => plugin.name);
    res.setHeader("Cache-Control", "no-store");
    helpers.json(res, { count: plugins.length, plugins });
    return true;
  }

  if (pathname.startsWith("/api/skunkscan/auth/")) {
    return handleSkunkScanAuthRoute(req, res, pathname, method, db, helpers);
  }

  if (pathname === "/api/skunkscan/investigations") {
    return handleSkunkScanInvestigationsRoute(req, res, pathname, method, db, helpers);
  }

  if (pathname === "/api/skunkscan/trust-check") {
    if (method !== "POST") {
      helpers.error(res, "Method not allowed", 405);
      return true;
    }

    const parsed = await readWalletRequest(req, res, helpers);
    if (!parsed) return true;

    const outcome = await guardedInvestigation(req, res, db, parsed);
    if (outcome.limited) {
      sendLimited(res, outcome, helpers);
      return true;
    }

    const card = buildTrustCheckCard(outcome.result);

    helpers.json(res, card, outcome.result.status === "supported" ? 200 : 400);
    return true;
  }

  if (pathname !== "/api/skunkscan/wallet") {
    return false;
  }

  if (method !== "POST") {
    helpers.error(res, "Method not allowed", 405);
    return true;
  }

  const parsed = await readWalletRequest(req, res, helpers);
  if (!parsed) return true;

  const outcome = await guardedInvestigation(req, res, db, parsed);
  if (outcome.limited) {
    sendLimited(res, outcome, helpers);
    return true;
  }
  const result = outcome.result;

  // Auto-save to the logged-in user's search history - deliberately only
  // here, not on /trust-check above (the homepage widget is explicitly
  // marketed "Free, no account needed"; silently building history from an
  // accountless tool would contradict its own copy). Never lets a save
  // failure change the response - a broken history write is never a
  // reason to fail a real investigation the user is actively waiting on.
  // Bitcoin extended public keys are checked as normal but never saved (see
  // shouldSaveToHistory). Runs for cached results too - a cache hit is still
  // a check the logged-in user made.
  if (
    db &&
    result.status === "supported" &&
    shouldSaveToHistory(parsed.chain, parsed.address)
  ) {
    const user = outcome.user;
    if (user) {
      try {
        const investigation = buildInvestigationCaseFromWalletResult(
          user.id,
          parsed.chain,
          parsed.address,
          result,
        );
        await new InvestigationStore(db).save({ ownerId: user.id, investigation });
      } catch (error) {
        logger.warn(
          { error: error instanceof Error ? error.message : String(error) },
          "[SkunkscanInvestigations] failed to save search history",
        );
      }
    }
  }

  helpers.json(res, result, result.status === "supported" ? 200 : 400);
  return true;
}

type StoredUserLike = NonNullable<Awaited<ReturnType<typeof resolveSessionUser>>>;

// Resolves who is asking (logged-in account, renewing the session cookie as a
// side effect exactly like the history save always did, or just the client
// address) and runs the check through the abuse guard.
async function guardedInvestigation(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  db: RuntimeDb | undefined,
  parsed: { chain: SupportedChain; address: string },
): Promise<
  | (LimitedReply & { user?: undefined })
  | {
      limited: false;
      result: Awaited<ReturnType<typeof investigateWallet>>;
      cached: boolean;
      user: StoredUserLike | null;
    }
> {
  const user = await resolveSessionUser(req, res, db);
  const outcome = await runGuardedCheck({
    visitor: { ip: resolveClientAddress(req), userId: user?.id ?? null },
    chain: parsed.chain,
    address: parsed.address,
    investigate: () => investigateWallet(parsed.chain, parsed.address, { db }),
  });
  return outcome.limited ? outcome : { ...outcome, user };
}

function sendLimited(
  res: http.ServerResponse,
  reply: LimitedReply,
  helpers: { json: JsonHelper },
): void {
  res.setHeader("Retry-After", String(reply.retryAfterSeconds));
  res.setHeader("Cache-Control", "no-store");
  helpers.json(res, reply.body, reply.status);
}
