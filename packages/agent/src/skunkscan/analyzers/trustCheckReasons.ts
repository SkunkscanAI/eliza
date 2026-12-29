import type { WalletInvestigationResult } from "../types";

// The reasons shown under "Why this result?" in the free Bitcoin box. Only
// real findings: what matched the US OFAC sanctions list, and a pattern alert
// when pattern detection is switched on. Score levels (risk, trust, exposure
// and the like) are never listed here. No addresses are written into the
// sentences; they stay in the structured result.
const ON_LIST = "is on the US OFAC sanctions list";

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

  if (matches.some((match) => match.relationship === "self")) {
    reasons.push(`The address you checked ${ON_LIST}.`);
  }
  if (matches.some((match) => match.relationship === "funder")) {
    reasons.push(`The address that first sent funds to it ${ON_LIST}.`);
  }

  const counterparties = matches.filter((match) => match.relationship === "counterparty");
  const sentTo = counterparties.filter((match) => match.direction === "outgoing").length;
  const exchanged = counterparties.filter((match) => match.direction === "bidirectional").length;
  const other = counterparties.length - sentTo - exchanged;
  if (sentTo > 0) {
    reasons.push(
      `It sent funds to ${plural(sentTo, "an address that", `${sentTo} addresses that`)} ${plural(sentTo, ON_LIST, "are on the US OFAC sanctions list")}.`,
    );
  }
  if (exchanged > 0) {
    reasons.push(
      `It both sent funds to and received funds from ${plural(exchanged, "an address that", `${exchanged} addresses that`)} ${plural(exchanged, ON_LIST, "are on the US OFAC sanctions list")}.`,
    );
  }
  if (other > 0) {
    reasons.push(
      `It dealt with ${plural(other, "an address that", `${other} addresses that`)} ${plural(other, ON_LIST, "are on the US OFAC sanctions list")}.`,
    );
  }

  if (result.patternDetectionRan === true && (result.patternAlerts?.length ?? 0) > 0) {
    reasons.push(
      "Its recent transactions matched the raise-and-drain pattern. This is a pattern in its behaviour, not a list match.",
    );
  }

  return reasons;
}
