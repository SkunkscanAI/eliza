/**
 * The last step for a finished Bitcoin report: keep what is real and say it in
 * plain words. It changes only the report's text and evidence list - never the
 * scores, the verdict or the matches - and leaves other chains untouched.
 */
import {
  BITCOIN_TRANSACTION_DETAIL_LIMIT,
  BITCOIN_TRANSACTION_LIST_LIMIT,
} from "../limits";
import type {
  WalletEvidenceRecord,
  WalletInvestigationResult,
  WalletSanctionsFinding,
  WalletSanctionsScreeningBlock,
} from "../types";
import { NO_SCAM_LIST } from "./bitcoinWording";
import {
  checkedListsSentence,
  incompleteSummary,
  listCoverage,
  listedSenderNote,
  listPhrase,
  listsOf,
  matchHeadline,
  notCheckedSentence,
} from "./sanctionsListWording";
import { buildBitcoinReasons } from "./trustCheckReasons";

export const LISTED_SENDER_HEADLINE = "Received funds from a listed address";

export const BITCOIN_LIMITATIONS: readonly string[] = [
  `We read only the newest ${BITCOIN_TRANSACTION_DETAIL_LIMIT} transactions in detail. If the first transaction is older than those, we read it only to check who sent to it, and that sender usually does not appear in the Relationships list. Sanctions links in other transactions can be missed.`,
  "When a transaction has several senders, we record only the one that sent the most. A listed address that sent less would be missed.",
  "When money is sent out, we cannot always tell a payment from change going back to the owner.",
  "We check direct links only, not money that passed through other addresses first.",
  "We screen against the US Treasury's OFAC list and the UK Sanctions List only. EU and UN lists are not checked.",
  "The UK list writes Bitcoin addresses in free text, so one written in an unusual way could be missed.",
  NO_SCAM_LIST,
  "We do not check news reports or other adverse media.",
];

const NO_MATCH =
  "No US or UK sanctions match was found. We checked this address and, in the transactions we read in detail, the addresses it paid and the largest sender of each payment to it. We also checked the largest sender in its first transaction, if there was one.";
const NO_MATCH_PARTLY_READ =
  "No US or UK sanctions match was found in what we could check: this address and the transactions we could read in detail.";

// Evidence that rests on real on-chain data or the sanctions list. Everything
// else (token, DeFi, custody, whale, smart-money, trust and risk entries) is a
// score or a placeholder for Bitcoin.
const REAL_EVIDENCE_RECORDS = new Set([
  "activity-summary",
  "wallet-age",
  "wallet-dormancy",
  "funding-assessment",
  "exposure-summary",
  "relationship-summary",
  "compliance-screening",
]);
const REAL_EVIDENCE_CATEGORIES = new Set([
  "identity",
  "activity",
  "age",
  "dormancy",
  "funding",
  "exposure",
]);

function findingSentence(
  relationship: "self" | "funder" | "counterparty",
  direction: string | undefined,
  lists: string,
): string {
  const onList = `on ${lists}.`;
  if (relationship === "self") return `The address you checked is ${onList}`;
  if (relationship === "funder") {
    return `The address that first sent funds to it is ${onList}`;
  }
  if (direction === "outgoing") return `It sent funds to an address that is ${onList}`;
  if (direction === "incoming") {
    // The US sentence keeps its shorter wording.
    const name = lists === "the US OFAC sanctions list" ? "the US sanctions list" : lists;
    return `An address on ${name} sent funds to this address.`;
  }
  if (direction === "bidirectional") {
    return `It both sent funds to and received funds from an address that is ${onList}`;
  }
  return `It dealt with an address that is ${onList}`;
}

export function buildSanctionsScreening(
  result: WalletInvestigationResult,
): WalletSanctionsScreeningBlock {
  const { checked, unchecked } = listCoverage(
    result.complianceScreening?.sourcesChecked,
  );
  const listed = (result.exposure?.matches ?? []).filter(
    (match) => match.category === "sanctioned",
  );
  const matches: WalletSanctionsFinding[] = listed.map((match) => ({
    matched:
      match.relationship === "self"
        ? "checked_address"
        : match.relationship === "funder"
          ? "first_sender"
          : "counterparty",
    address: match.address,
    direction: match.direction,
    lists: listsOf(match),
    sentence: findingSentence(match.relationship, match.direction, listPhrase([match])),
  }));

  const listedSenderOnly =
    listed.length > 0 &&
    listed.every((match) => !match.contributesToScore && match.direction === "incoming");
  // A match stands whether or not every other list could be checked.
  const status: WalletSanctionsScreeningBlock["status"] =
    listed.length > 0
      ? listedSenderOnly
        ? "listed_sender"
        : "match"
      : checked.length > 0 && unchecked.length === 0
        ? "no_match"
        : "unavailable";

  const [headline, summary] =
    status === "match"
      ? [
          matchHeadline(listed.filter((match) => match.contributesToScore)),
          matches.map((m) => m.sentence).join(" "),
        ]
      : status === "listed_sender"
        ? [LISTED_SENDER_HEADLINE, listedSenderNote(listed)]
        : status === "no_match"
          ? [
              "No US or UK sanctions match found",
              result.unreadNote
                ? `${NO_MATCH_PARTLY_READ} ${result.unreadNote}`
                : NO_MATCH,
            ]
          : [
              "Screening incomplete",
              [incompleteSummary(checked, unchecked), result.unreadNote]
                .filter(Boolean)
                .join(" "),
            ];

  return {
    status,
    headline,
    summary,
    matches,
    uncheckedLists: unchecked,
    scamListNote: NO_SCAM_LIST,
  };
}

export function unreadTransactionsNote(unread: number, planned: number): string {
  const noun = planned === 1 ? "transaction" : "transactions";
  return `We could not read ${unread} of the ${planned} ${noun} we meant to read in detail, so this result may have missed connections or a listed address.`;
}

function transactionsFact(listed: number, unreadNote?: string): string {
  if (listed === 0) return "We found no transactions to list.";
  const count = listed.toLocaleString("en-US");
  const which = listed >= BITCOIN_TRANSACTION_LIST_LIMIT ? `the latest ${count}` : count;
  const noun = listed === 1 ? "transaction" : "transactions";
  if (unreadNote) return `We listed ${which} ${noun}. ${unreadNote}`;
  if (listed === 1) return "We listed 1 transaction and read it in detail.";
  return listed <= BITCOIN_TRANSACTION_DETAIL_LIMIT
    ? `We listed ${which} transactions and read all of them in detail.`
    : `We listed ${which} transactions and read the newest ${BITCOIN_TRANSACTION_DETAIL_LIMIT} in detail.`;
}

function realEvidenceRecords(
  result: WalletInvestigationResult,
  screening: WalletSanctionsScreeningBlock,
): WalletEvidenceRecord[] {
  const day = (unixSeconds: number | null | undefined) =>
    typeof unixSeconds === "number"
      ? new Date(unixSeconds * 1000).toISOString().slice(0, 10)
      : null;
  const firstDay = day(result.age?.firstKnownTransactionAt);
  const lastDay = day(result.activity?.lastActiveAt);

  const facts: Record<string, string> = {
    "activity-summary": transactionsFact(
      result.activity?.recentTransactionCount ?? 0,
      result.unreadNote,
    ),
    "wallet-age": firstDay
      ? `The first known transaction was on ${firstDay}.`
      : "The first transaction could not be determined.",
    "wallet-dormancy": lastDay
      ? `The last transaction was on ${lastDay}.`
      : "The last transaction could not be determined.",
    "funding-assessment": result.funding?.fundingWallet
      ? "A sender in the first transaction was identified."
      : result.firstTransactionUnread
        ? "We could not read the first transaction, so its sender is not known."
        : "No incoming transfer was identified in the first transaction.",
    "exposure-summary": screening.summary,
    "relationship-summary": `${result.relationships?.relationshipCount ?? 0} direct connection(s) were found in the transactions analyzed.`,
    "compliance-screening":
      screening.uncheckedLists.length > 0
        ? incompleteSummary(
            listCoverage(result.complianceScreening?.sourcesChecked).checked,
            screening.uncheckedLists,
          )
        : checkedListsSentence(
            listCoverage(result.complianceScreening?.sourcesChecked).checked,
          ),
  };

  return (result.evidenceRecords ?? [])
    .filter((record) => REAL_EVIDENCE_RECORDS.has(record.id))
    .map((record) => ({
      ...record,
      fact: facts[record.id],
      // The first-sender notes are plain caveats; the rest describe scores.
      limitations: record.id === "funding-assessment" ? record.limitations : [],
    }));
}

// Removes lines from text lists, and rewrites single text fields, that would
// contradict the sanctions finding.
function scrub(
  value: unknown,
  rewrite: (text: string) => string | null,
  fallback: string,
): unknown {
  if (typeof value === "string") return rewrite(value) ?? fallback;
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item !== "string") return [scrub(item, rewrite, fallback)];
      const text = rewrite(item);
      return text === null ? [] : [text];
    });
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, scrub(item, rewrite, fallback)]),
    );
  }
  return value;
}

export function finishBitcoinReport(
  result: WalletInvestigationResult,
): WalletInvestigationResult {
  if (result.chain !== "bitcoin" || result.status !== "supported") return result;

  const screening = buildSanctionsScreening(result);
  const listedSender =
    screening.status === "listed_sender" &&
    result.executiveVerdict?.verdict !== "high_risk";

  const rewrite = (text: string): string | null => {
    if (/exposure level/i.test(text)) return null;
    // Score notes written without the sender in view claim there is no match.
    if (
      screening.status !== "no_match" &&
      /no known exposure|no us (or uk )?sanctions match/i.test(text)
    ) {
      return null;
    }
    if (listedSender) {
      if (text === "Manual review recommended") return LISTED_SENDER_HEADLINE;
      if (text === "Perform manual review before proceeding.") return NO_SCAM_LIST;
    }
    return text.replace(/\s*Adverse media status: no_match_in_connected_sources\./g, "");
  };
  const cleaned = scrub(result, rewrite, screening.summary) as WalletInvestigationResult;

  const verdict = cleaned.executiveVerdict;
  const reasons = buildBitcoinReasons(result);

  return {
    ...cleaned,
    sanctionsScreening: screening,
    warnings: [
      ...(screening.uncheckedLists.length > 0
        ? [notCheckedSentence(screening.uncheckedLists)]
        : []),
      ...(result.unreadNote ? [result.unreadNote] : []),
      ...BITCOIN_LIMITATIONS,
      ...(cleaned.warnings ?? []),
    ],
    evidenceRecords: realEvidenceRecords(result, screening),
    ...(cleaned.evidence
      ? {
          evidence: cleaned.evidence.filter((item) =>
            REAL_EVIDENCE_CATEGORIES.has(item.category),
          ),
        }
      : {}),
    ...(cleaned.complianceScreening
      ? {
          complianceScreening: {
            ...cleaned.complianceScreening,
            adverseMediaStatus: "not_screened",
          },
        }
      : {}),
    ...(verdict
      ? {
          executiveVerdict: {
            ...verdict,
            headline: listedSender ? LISTED_SENDER_HEADLINE : verdict.headline,
            why: listedSender
              ? [screening.summary]
              : [...reasons, ...(screening.status === "match" ? [] : [screening.summary])],
            suggestedAction: listedSender ? NO_SCAM_LIST : verdict.suggestedAction,
            // No score next to a finding it would contradict.
            exposureDisplay:
              listedSender || screening.status === "unavailable"
                ? ""
                : verdict.exposureDisplay,
          },
        }
      : {}),
  };
}
