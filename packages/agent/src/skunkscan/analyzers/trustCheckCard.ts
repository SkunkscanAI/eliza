import type {
  WalletInvestigationResult,
  WalletTrustCheckCard,
  WalletTrustCheckTier,
} from "../types";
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

// Pure response-shaping over an already-computed WalletInvestigationResult -
// no new pipeline stage, no new external calls. investigateWallet() already
// computes executiveVerdict for every successful investigation; this just
// decides how much of it a non-paying caller gets to see.
export function buildTrustCheckCard(
  result: WalletInvestigationResult,
): WalletTrustCheckCard {
  const verdict = result.executiveVerdict;
  const tier = tierForResult(result);

  return {
    chain: result.chain,
    address: result.address,
    status: result.status,
    tier,
    headline: verdict?.headline ?? result.summary,
    reasons: tier === "red" ? (verdict?.why ?? []) : [],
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
