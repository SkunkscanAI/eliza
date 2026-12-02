/**
 * How a KNOWN BUT UNLABELLED Bitcoin sender is treated.
 *
 * Knowing the address that sent a wallet its first coins is a fact worth
 * showing, but on its own it says nothing about trustworthiness: it must not
 * raise or lower any score. So every scoring analyzer is given exactly the
 * "unknown funding" summary it would have received without that fact.
 *
 * The exception is exposure matching, which receives the real sender address
 * so that a flagged or sanctioned funder still lowers the verdict (see
 * walletPipeline.ts).
 *
 * A sender recognised as an exchange, bridge or program is unchanged. Other
 * chains are unchanged.
 */
import type { ParsedWalletTransaction } from "../parsers/transaction";
import type {
  SupportedChain,
  WalletEvidenceRecord,
  WalletFundingSummary,
} from "../types";
import { analyzeWalletFunding } from "./funding";

const NO_TRANSACTION: ParsedWalletTransaction = {
  signature: null,
  timestamp: null,
  nativeTransfers: [],
  tokenTransfers: [],
  programOrContractIds: [],
};

export function isUnlabelledBitcoinSender(
  chain: SupportedChain,
  funding: WalletFundingSummary,
): boolean {
  return (
    chain === "bitcoin" &&
    Boolean(funding.fundingWallet) &&
    funding.fundingSourceType === "wallet"
  );
}

export function fundingForScoring(
  chain: SupportedChain,
  walletAddress: string | readonly string[],
  funding: WalletFundingSummary,
  nativeSymbol: string,
): WalletFundingSummary {
  return isUnlabelledBitcoinSender(chain, funding)
    ? analyzeWalletFunding(chain, walletAddress, NO_TRANSACTION, nativeSymbol)
    : funding;
}

/**
 * The evidence record is built from the scoring summary (so its confidence and
 * type stay neutral); this restores the plain facts in its text for display.
 */
export function describeBitcoinFundingRecord(
  chain: SupportedChain,
  funding: WalletFundingSummary,
  records: WalletEvidenceRecord[],
): WalletEvidenceRecord[] {
  if (chain !== "bitcoin" || !funding.fundingWallet) return records;

  const senders = funding.fundingSenderCount ?? 1;
  const label = funding.fundingSourceLabel?.label;
  const who = label ? `${label}` : "not a labelled service";
  const count =
    senders > 1 ? ` That transaction had ${senders} distinct senders.` : "";

  return records.map((record) =>
    record.id !== "funding-assessment"
      ? record
      : {
          ...record,
          fact: `A sender in this wallet's first transaction was identified (${who}).${count}`,
          relatedAddresses: [
            ...new Set([
              ...record.relatedAddresses,
              funding.fundingWallet as string,
            ]),
          ],
          limitations: label
            ? record.limitations
            : [
                "The sender is not a labelled service, so the funding source type is unknown and is not counted for or against.",
              ],
        },
  );
}

const UNLABELLED_WORDING =
  "A sender in this wallet's first transaction is known but is not a labelled service, so it is not counted for or against.";

// The scoring analyzers were given "unknown funding", so their sentences say
// the source could not be identified - untrue once the sender is shown. These
// are the exact sentences they produce for that case.
const UNIDENTIFIED_SENTENCES: ReadonlyArray<readonly [string, string]> = [
  [
    "The sender is not a labelled service, so the funding source type is unknown and is not counted for or against.",
    UNLABELLED_WORDING,
  ],
  [
    "The wallet's original funding source could not be confidently identified from the available blockchain evidence.",
    UNLABELLED_WORDING,
  ],
  [
    "The wallet's original funding source could not be confidently identified.",
    UNLABELLED_WORDING,
  ],
  [
    "The wallet's original funding route could not be confidently identified.",
    UNLABELLED_WORDING,
  ],
  [
    "The original funding source could not be confidently identified.",
    UNLABELLED_WORDING,
  ],
  ["The original funding source could not be identified.", UNLABELLED_WORDING],
  [
    "The initial funding source could not be confidently identified.",
    UNLABELLED_WORDING,
  ],
  ["Funding source could not be confidently identified.", UNLABELLED_WORDING],
  ["Funding source type is unknown.", UNLABELLED_WORDING],
  ["Funding source is unknown.", UNLABELLED_WORDING],
  ["Funding Source Could Not Be Confirmed", "Funding Sender Not Labelled"],
];

function rewordValue(value: unknown): unknown {
  if (typeof value === "string") {
    return UNIDENTIFIED_SENTENCES.reduce(
      (text, [from, to]) => text.split(from).join(to),
      value,
    );
  }
  if (Array.isArray(value)) return value.map(rewordValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, rewordValue(entry)]),
    );
  }
  return value;
}

/**
 * TEXT ONLY, applied after every score has been computed: for a known but
 * unlabelled Bitcoin sender, replaces "could not be identified" sentences.
 * Numbers, levels, verdicts and ids are untouched.
 */
export function rewordForUnlabelledSender<
  T extends { funding: WalletFundingSummary },
>(chain: SupportedChain, output: T): T {
  if (!isUnlabelledBitcoinSender(chain, output.funding)) return output;
  const { funding, ...rest } = output;
  return { ...(rewordValue(rest) as Omit<T, "funding">), funding } as T;
}
