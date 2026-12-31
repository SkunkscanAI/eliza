import type { WalletExposureSummary, WalletInvestigationResult } from "../types";
import { listPhrase } from "./sanctionsListWording";

// The reasons shown under "Why this result?" in the free Bitcoin box. Only
// real findings: what matched the US OFAC or UK sanctions list, and a pattern alert
// when pattern detection is switched on. Score levels (risk, trust, exposure
// and the like) are never listed here. No addresses are written into the
// sentences; they stay in the structured result.
function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export function buildBitcoinReasons(result: WalletInvestigationResult): string[] {
  const reasons: string[] = [];

  // Only matches that counted toward the result. A list address that only
  // sent funds in does not.
  const matches = (result.exposure?.matches ?? []).filter(
    (match) => match.category === "sanctioned" && match.contributesToScore,
  );

  const self = matches.filter((match) => match.relationship === "self");
  if (self.length > 0) {
    reasons.push(`The address you checked is on ${listPhrase(self)}.`);
  }
  const funder = matches.filter((match) => match.relationship === "funder");
  if (funder.length > 0) {
    reasons.push(`The address that first sent funds to it is on ${listPhrase(funder)}.`);
  }

  const counterparties = matches.filter((match) => match.relationship === "counterparty");
  type Match = WalletExposureSummary["matches"][number];
  const sentTo = counterparties.filter((match) => match.direction === "outgoing");
  const exchanged = counterparties.filter((match) => match.direction === "bidirectional");
  const other = counterparties.filter(
    (match) => !sentTo.includes(match) && !exchanged.includes(match),
  );
  const say = (found: Match[], lead: string) => {
    if (found.length === 0) return;
    const who = plural(found.length, "an address that", `${found.length} addresses that`);
    const is = plural(found.length, "is", "are");
    reasons.push(`${lead} ${who} ${is} on ${listPhrase(found)}.`);
  };
  say(sentTo, "It sent funds to");
  say(exchanged, "It both sent funds to and received funds from");
  say(other, "It dealt with");

  if (result.patternDetectionRan === true && (result.patternAlerts?.length ?? 0) > 0) {
    reasons.push(
      "Its recent transactions matched the raise-and-drain pattern. This is a pattern in its behaviour, not a list match.",
    );
  }

  return reasons;
}
