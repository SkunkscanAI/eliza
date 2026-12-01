import { isBitcoinXpub } from "../blockchair";
import type { SupportedChain } from "../types";

/**
 * Whether a finished check may be written to a user's saved search history.
 *
 * Bitcoin extended public keys (xpub/ypub/zpub) are never saved: one key reveals
 * every address in a wallet and its whole transaction history, far more than the
 * single address a history entry is meant to remember. The check itself is
 * unaffected - this only governs what is stored afterwards.
 */
export function shouldSaveToHistory(chain: SupportedChain, address: string): boolean {
  if (chain === "bitcoin" && isBitcoinXpub(address)) return false;
  return true;
}
