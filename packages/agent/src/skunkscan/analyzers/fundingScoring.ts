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
