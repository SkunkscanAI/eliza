import type {
  WalletInvestigationResult,
  WalletTrustCheckCard,
  WalletTrustCheckFacts,
  WalletTrustCheckTier,
} from "../types";
import { BITCOIN_TRANSACTION_LIST_LIMIT } from "../limits";
import { LISTED_SENDER_NOTE, NO_SCAM_LIST } from "./bitcoinWording";
import { buildBitcoinReasons } from "./trustCheckReasons";
import { buildScopeDisclosure } from "./sourceDisclosure";

// Maps the existing 4-value executiveVerdict.verdict onto the 3-tier
// green/yellow/red Trust Check card. "review" and "investigate" collapse
// into yellow - both mean "not clean, not confirmed dangerous," which is
// the distinction the free card needs to communicate, not the finer-grained
// recommendation the paid report gives.
export function tierForVerdict(
  verdict: WalletInvestigationResult["executiveVerdict"],
): WalletTrustCheckTier | null {
  if (!verdict) return null;

  switch (verdict.verdict) {
    case "low_risk":
      return "green";
    case "review":
    case "investigate":
      return "yellow";
    case "high_risk":
      return "red";
    default:
      return null;
  }
}

// False when the US sanctions list was not loaded for this result.
function wasSanctionsScreened(result: WalletInvestigationResult): boolean {
  return (result.complianceScreening?.sourcesChecked ?? []).some(
    (source) =>
      source.category === "sanctions" && source.status === "connected",
  );
}

// The colour of a result, for the Trust Check card and saved history alike. A
// Bitcoin result that could not be screened must never be green.
export function tierForResult(
  result: WalletInvestigationResult,
): WalletTrustCheckTier | null {
  const tier = tierForVerdict(result.executiveVerdict);
  return tier === "green" &&
    result.chain === "bitcoin" &&
    !wasSanctionsScreened(result)
    ? "yellow"
    : tier;
}

function isoDate(unixSeconds: number | null | undefined): string | undefined {
  if (typeof unixSeconds !== "number" || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return undefined;
  }
  const date = new Date(unixSeconds * 1000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
}

// The facts for the free box, taken from what the check already collected.
// Anything missing is left out.
export function buildTrustCheckFacts(
  result: WalletInvestigationResult,
): WalletTrustCheckFacts | undefined {
  if (result.chain !== "bitcoin" || result.status !== "supported") return undefined;

  const facts: WalletTrustCheckFacts = {};

  const balance = result.balance?.nativeAmount;
  if (typeof balance === "number" && Number.isFinite(balance) && balance >= 0) {
    facts.balanceBtc = balance.toFixed(8).replace(/\.?0+$/, "") || "0";
    const usd = result.portfolio?.estimatedTotalUsdValue;
    if (typeof usd === "number" && Number.isFinite(usd) && usd >= 0) {
      facts.balanceUsd = Math.round(usd);
    }
  }

  const firstSeenDate = isoDate(result.age?.firstKnownTransactionAt);
  if (firstSeenDate) facts.firstSeenDate = firstSeenDate;

  const lastActivityDate = isoDate(result.activity?.lastActiveAt);
  if (lastActivityDate) facts.lastActivityDate = lastActivityDate;

  const looked = result.transactionCountSample;
  if (typeof looked === "number" && Number.isInteger(looked) && looked > 0) {
    facts.transactionsLooked = looked;
    facts.transactionReadLimit = BITCOIN_TRANSACTION_LIST_LIMIT;
  }

  return Object.keys(facts).length > 0 ? facts : undefined;
}

// True when a listed address sent funds to this one and nothing made the
// result red.
function hasListedSender(
  result: WalletInvestigationResult,
  tier: WalletTrustCheckTier | null,
): boolean {
  return (
    result.chain === "bitcoin" &&
    tier !== "red" &&
    (result.exposure?.matches ?? []).some(
      (match) =>
        match.category === "sanctioned" &&
        !match.contributesToScore &&
        match.direction === "incoming",
    )
  );
}

// A yellow Bitcoin box names what was found where there is something to name,
// and always says that there is no scam-address list. The full report keeps the
// verdict's own headline.
function cardHeadline(
  result: WalletInvestigationResult,
  tier: WalletTrustCheckTier | null,
  listedSender: boolean,
): string {
  const headline = result.executiveVerdict?.headline ?? result.summary;
  if (result.chain !== "bitcoin" || tier !== "yellow") return headline;
  if (listedSender) return `${LISTED_SENDER_NOTE} ${NO_SCAM_LIST}`;
  return headline.includes(NO_SCAM_LIST)
    ? headline
    : `${headline.replace(/\.$/, "")}. ${NO_SCAM_LIST}`;
}

// Pure response-shaping over an already-computed WalletInvestigationResult -
// no new pipeline stage, no new external calls. investigateWallet() already
// computes executiveVerdict for every successful investigation; this just
// decides how much of it a non-paying caller gets to see.
export function buildTrustCheckCard(
  result: WalletInvestigationResult,
): WalletTrustCheckCard {
  const verdict = result.executiveVerdict;
  const tier = tierForResult(result);
  const listedSender = hasListedSender(result, tier);

  return {
    chain: result.chain,
    address: result.address,
    status: result.status,
    tier,
    headline: cardHeadline(result, tier, listedSender),
    facts: buildTrustCheckFacts(result),
    ...(result.unreadNote ? { unreadNote: result.unreadNote } : {}),
    ...(listedSender ? { listedSenderNote: LISTED_SENDER_NOTE } : {}),
    // Bitcoin lists only real findings (see trustCheckReasons.ts); the formula
    // lines in `verdict.why` stay for the other chains and the full report.
    reasons:
      tier !== "red"
        ? []
        : result.chain === "bitcoin"
          ? buildBitcoinReasons(result)
          : (verdict?.why ?? []),
    riskDisplay: verdict?.riskDisplay,
    trustDisplay: verdict?.trustDisplay,
    exposureDisplay: verdict?.exposureDisplay,
    scopeDisclosure: buildScopeDisclosure(
      result.complianceScreening?.sourcesChecked,
    ),
    // False when the US sanctions list was not loaded: the website must then
    // not label the result "No sanctions match".
    sanctionsScreened: wasSanctionsScreened(result),
    // Surfaced on every tier, independent of tier/verdict - a behavioral
    // pattern alert is not a list match and must never be silently folded
    // into the risk/trust/exposure verdict this card otherwise carries.
    patternAlerts: result.patternDetectionRan
      ? (result.patternAlerts ?? [])
      : [],
    patternDetectionRan: result.patternDetectionRan === true,
    warnings: result.warnings,
  };
}
