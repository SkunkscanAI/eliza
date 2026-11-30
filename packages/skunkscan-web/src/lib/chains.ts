// Mirrors SUPPORTED_CHAINS in packages/agent/src/skunkscan/types.ts - kept as
// a plain local copy rather than a cross-package import since this site has
// no build-time dependency on @elizaos/agent (it only talks to it over HTTP).
// Ordered by real-world popularity/market-cap ranking, not alphabetically.
export const ALL_CHAINS = ["bitcoin", "ethereum", "bnb", "xrp", "solana", "base"] as const;
export type SupportedChain = (typeof ALL_CHAINS)[number];

export const CHAIN_LABEL: Record<SupportedChain, string> = {
  bitcoin: "Bitcoin",
  ethereum: "Ethereum",
  bnb: "BNB Chain",
  xrp: "XRP Ledger",
  solana: "Solana",
  base: "Base",
};

// The one switch for which chains the public site offers. The backend still
// supports every chain in ALL_CHAINS - this only controls what the website
// exposes. Product decision: Bitcoin only for now. With a single enabled chain
// the Trust Check widget hides its chain dropdown and fixes the chain; add
// more entries here and the dropdown returns, and /report/:chain/:address
// accepts those chains again. (Page copy that names chains - Home, How It
// Works, FAQ, Pricing, About, Terms, Privacy - is plain text and is not driven
// by this constant.)
export const ENABLED_CHAINS: readonly SupportedChain[] = ["bitcoin"];

export function isChainEnabled(chain: string): chain is SupportedChain {
  return (ENABLED_CHAINS as readonly string[]).includes(chain);
}

export function enabledChainsLabel(): string {
  return ENABLED_CHAINS.map((chain) => CHAIN_LABEL[chain]).join(", ");
}
