/**
 * Which chains run behavioural scam-pattern detection (currently only
 * raise-and-drain). OFF for every chain unless listed in
 * SKUNKSCAN_PATTERN_ALERTS_CHAINS (comma-separated, e.g. "ethereum,bitcoin"):
 * the Bitcoin rule produced false positives on ordinary wallets.
 *
 * Off means off: nothing is detected, nothing is stored, and rows already in
 * skunkscan.scam_pattern_candidates are not read back or shown.
 */
import type { SupportedChain } from "../types";

export function isPatternDetectionEnabled(chain: SupportedChain): boolean {
  return (process.env.SKUNKSCAN_PATTERN_ALERTS_CHAINS ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .includes(chain);
}
