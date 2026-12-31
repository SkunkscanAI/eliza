// How the sanctions lists are named in Bitcoin results. Every sentence that says
// which list something is on, or which list was not checked, is built here.
import {
  getSanctionsListStatus,
  sanctionsListsFor,
} from "../exposure/sanctionsRegistry";
import type {
  SanctionsListId,
  SupportedChain,
  WalletComplianceScreeningSource,
  WalletExposureSummary,
} from "../types";

type Match = WalletExposureSummary["matches"][number];

const PHRASE: Record<SanctionsListId, string> = {
  us: "the US OFAC sanctions list",
  uk: "the UK Sanctions List",
};
const ORDER: SanctionsListId[] = ["us", "uk"];

/** The lists a sanctions match is on; the US list if it does not say. */
export function listsOf(match: Match): SanctionsListId[] {
  return match.sanctionsLists ?? ["us"];
}

function allLists(matches: Match[]): SanctionsListId[] {
  return ORDER.filter((id) => matches.some((match) => listsOf(match).includes(id)));
}

// "and" only when every match is on every list named; otherwise "or".
function joinWord(matches: Match[]): "and" | "or" {
  const lists = allLists(matches);
  return matches.every((match) => lists.every((id) => listsOf(match).includes(id)))
    ? "and"
    : "or";
}

/** "the US OFAC sanctions list", "the UK Sanctions List", or both. */
export function listPhrase(matches: Match[]): string {
  return allLists(matches)
    .map((id) => PHRASE[id])
    .join(` ${joinWord(matches)} `);
}

export function listedSenderNote(matches: Match[]): string {
  const lists = allLists(matches);
  const name =
    lists.length > 1
      ? `the US ${joinWord(matches)} UK sanctions list${joinWord(matches) === "and" ? "s" : ""}`
      : lists[0] === "uk"
        ? PHRASE.uk
        : "the US sanctions list";
  return `An address on ${name} sent funds to this address. This is a link to a sanctioned address, not a finding that this address itself is listed.`;
}

export function matchHeadline(matches: Match[]): string {
  const lists = allLists(matches);
  if (lists.length > 1) {
    return `Sanctions match: this address, or one it dealt with, is on the US ${joinWord(matches)} UK sanctions list${joinWord(matches) === "and" ? "s" : ""}.`;
  }
  const [country, name] =
    lists[0] === "uk" ? ["UK", PHRASE.uk] : ["US", "the US sanctions list"];
  return `${country} sanctions match: this address, or one it dealt with, is on ${name}.`;
}

function idOfSource(source: WalletComplianceScreeningSource): SanctionsListId | null {
  return ORDER.find((id) => getSanctionsListStatus(id).name === source.name) ?? null;
}

/** Which of the lists a Bitcoin result claims were checked, and which not. */
export function listCoverage(
  sources: WalletComplianceScreeningSource[] | undefined,
): { checked: SanctionsListId[]; unchecked: SanctionsListId[] } {
  const connected = (sources ?? [])
    .filter((source) => source.category === "sanctions" && source.status === "connected")
    .map(idOfSource);
  const claimed = sanctionsListsFor("bitcoin");
  return {
    checked: claimed.filter((id) => connected.includes(id)),
    unchecked: claimed.filter((id) => !connected.includes(id)),
  };
}

/** True only when every list claimed for the chain was checked. */
export function allListsChecked(
  chain: SupportedChain,
  sources: WalletComplianceScreeningSource[] | undefined,
): boolean {
  const { checked } = listCoverage(sources);
  return sanctionsListsFor(chain).every((id) => checked.includes(id));
}

const named = (ids: SanctionsListId[]) =>
  ids.length > 0 ? ids.map((id) => PHRASE[id]).join(" and ") : "the sanctions lists";

export function notCheckedSentence(unchecked: SanctionsListId[]): string {
  return `Screening incomplete: we could not check ${named(unchecked)}.`;
}

/** Said when nothing matched but not every list could be checked. */
export function incompleteSummary(
  checked: SanctionsListId[],
  unchecked: SanctionsListId[],
): string {
  return checked.length > 0
    ? `${notCheckedSentence(unchecked)} No match was found on ${named(checked)}.`
    : notCheckedSentence(unchecked);
}

export function checkedListsSentence(checked: SanctionsListId[]): string {
  return `The address was screened against ${named(checked)}.`;
}
