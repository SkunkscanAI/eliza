/**
 * The plain-words notes shown under the Relationships heading.
 */
import { describe, expect, it } from "vitest";

import type { ParsedWalletTransaction } from "../parsers/transaction";
import type { SupportedChain, WalletFundingSummary } from "../types";
import { analyzeWalletRelationships } from "./relationships";

// Published Binance and Bitfinex addresses, as listed in the label registry.
const BITCOIN_EXCHANGES = [
  "34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo",
  "bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97",
];
const ETHEREUM_EXCHANGE = "0x28C6c06298d514Db089934071355E5743bf21d60";
const FUNDING = {} as WalletFundingSummary;

function notes(chain: SupportedChain, senders: string[]): string[] {
  const transactions = senders.map(
    (from, index): ParsedWalletTransaction => ({
      signature: `tx${index}`,
      timestamp: index,
      nativeTransfers: [{ from, to: "checked", amountNative: 1 }],
      tokenTransfers: [],
      programOrContractIds: [],
    }),
  );
  return analyzeWalletRelationships(FUNDING, "checked", transactions, chain)
    .notes;
}

describe("relationship notes", () => {
  it("uses plain Bitcoin wording, singular and plural", () => {
    expect(notes("bitcoin", ["stranger", BITCOIN_EXCHANGES[0]])).toEqual([
      "Connections are based on the Bitcoin payments we found going into and out of this wallet.",
      "We read up to 100 of the newest transactions in detail, so this may not be the whole history. If the first transaction is older than those, we read it only to check who sent to it, and that sender usually does not appear in the Relationships list.",
      "1 of the connections shown is a recognised exchange address. It is shown for context but not counted, because many unrelated wallets use it.",
    ]);
    expect(notes("bitcoin", ["stranger", ...BITCOIN_EXCHANGES]).at(-1)).toBe(
      "2 of the connections shown are recognised exchange addresses. They are shown for context but not counted, because many unrelated wallets use them.",
    );
  });

  it("says service on other chains", () => {
    expect(notes("ethereum", ["stranger", ETHEREUM_EXCHANGE]).at(-1)).toBe(
      "1 of the connections shown is a recognised service. It is shown for context but not counted, because many unrelated wallets use it.",
    );
  });
});
