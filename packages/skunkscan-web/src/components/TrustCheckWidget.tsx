import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { ArrowRight, ChevronDown, ShieldCheck } from "./ui/icons";
import { cn } from "../lib/utils";
import { API_BASE_URL } from "../lib/api";
import { readLimitNotice, type LimitNotice } from "../lib/limitNotice";
import { transactionsSentence } from "../lib/transactionCounts";
import { LimitNoticeBox } from "./LimitNoticeBox";
import { CHAIN_LABEL, ENABLED_CHAINS, SupportedChain } from "../lib/chains";

// Mirrors the WalletTrustCheckCard shape in packages/agent/src/skunkscan/
// types.ts - kept as a plain local copy rather than a cross-package import
// since this page has no build-time dependency on @elizaos/agent (it only
// talks to it over HTTP). Which chains are offered is lib/chains.ts's
// ENABLED_CHAINS.

type TrustCheckTier = "green" | "yellow" | "red";

// Mirrors WalletPatternAlert in packages/agent/src/skunkscan/types.ts -
// deliberately its own type, not merged into TrustCheckCard's
// risk/trust/exposure fields, since a pattern alert is an independent
// behavioral observation, never a list match.
type TrustCheckPatternAlert = {
  patternId: "raise_and_drain";
  detectedAt: string;
  evidenceSummary: string;
  reviewStatus: "pending" | "accepted" | "rejected";
};

// Plain facts the backend already collected. Each is missing when unavailable.
type TrustCheckFacts = {
  balanceBtc?: string;
  balanceUsd?: number;
  firstSeenDate?: string;
  lastActivityDate?: string;
  transactionsLooked?: number;
  transactionReadLimit?: number;
};

type TrustCheckCard = {
  chain: SupportedChain;
  address: string;
  status: "supported" | "unsupported_chain" | "invalid_address" | "error";
  tier: TrustCheckTier | null;
  headline: string;
  facts?: TrustCheckFacts;
  // Set when some transactions could not be read.
  unreadNote?: string;
  // A listed address sent funds here (never on red). Also begins the headline.
  listedSenderNote?: string;
  reasons: string[];
  scopeDisclosure: string;
  // Optional: an older backend does not send it.
  sanctionsScreened?: boolean;
  patternAlerts: TrustCheckPatternAlert[];
  patternDetectionRan?: boolean;
  warnings: string[];
};

const PATTERN_ALERT_LABEL: Record<TrustCheckPatternAlert["patternId"], string> = {
  raise_and_drain: "raise-and-drain",
};

function formatPatternAlertDate(detectedAt: string): string {
  const parsed = new Date(detectedAt);
  return Number.isNaN(parsed.getTime())
    ? detectedAt
    : parsed.toISOString().slice(0, 10);
}

const TIER_STYLE: Record<TrustCheckTier, { label: string; border: string; bg: string; text: string }> = {
  green: {
    label: "No sanctions match",
    border: "border-signal-green",
    bg: "bg-signal-green/10",
    text: "text-signal-green",
  },
  yellow: {
    label: "Review recommended",
    border: "border-signal-yellow",
    bg: "bg-signal-yellow/10",
    text: "text-signal-yellow",
  },
  red: {
    label: "Sanctions match",
    border: "border-signal-red",
    bg: "bg-signal-red/10",
    text: "text-signal-red",
  },
};

function leadsWithFacts(card: TrustCheckCard): boolean {
  return card.tier !== "red" && card.facts !== undefined;
}

// The facts as the main content of a green or yellow box.
function LeadingFacts({ facts, someUnread }: { facts: TrustCheckFacts; someUnread: boolean }) {
  return (
    <div className="mt-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
        {facts.balanceBtc !== undefined && (
          <div>
            <dt className="text-sm text-ink-400">Balance</dt>
            <dd className="break-words text-xl font-semibold text-ink-50">{facts.balanceBtc} BTC</dd>
            {facts.balanceUsd !== undefined && (
              <dd className="text-sm text-ink-200">about ${facts.balanceUsd.toLocaleString("en-US")}</dd>
            )}
          </div>
        )}
        {facts.firstSeenDate && (
          <div>
            <dt className="text-sm text-ink-400">First seen</dt>
            <dd className="text-xl font-semibold text-ink-50">{facts.firstSeenDate}</dd>
          </div>
        )}
        {facts.lastActivityDate && (
          <div>
            <dt className="text-sm text-ink-400">Last activity</dt>
            <dd className="text-xl font-semibold text-ink-50">{facts.lastActivityDate}</dd>
          </div>
        )}
      </dl>
      {facts.transactionsLooked !== undefined && facts.transactionReadLimit !== undefined && (
        <p className="mt-3 text-sm text-ink-200">
          {transactionsSentence(facts.transactionsLooked, facts.transactionReadLimit, someUnread)}
        </p>
      )}
    </div>
  );
}

export function TrustCheckWidget({ compact = false }: { compact?: boolean }) {
  const [chain, setChain] = useState<SupportedChain>(ENABLED_CHAINS[0]);
  // With exactly one enabled chain there's nothing to choose - the dropdown
  // is hidden and the chain stays fixed. See lib/chains.ts's ENABLED_CHAINS.
  const showChainPicker = ENABLED_CHAINS.length > 1;
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<LimitNotice | null>(null);
  const [card, setCard] = useState<TrustCheckCard | null>(null);
  const [showWhy, setShowWhy] = useState(true);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = address.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    setNotice(null);
    setCard(null);
    setShowWhy(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/skunkscan/trust-check`, {
        method: "POST",
        // Sends the login cookie (if any), so a signed-in visitor gets their
        // account's allowance instead of the anonymous one.
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chain, address: trimmed }),
      });

      // 429 / 503 carry a message body, not a card - handle before parsing.
      const limitNotice = await readLimitNotice(response);
      if (limitNotice) {
        setNotice(limitNotice);
        return;
      }

      const body = (await response.json()) as TrustCheckCard;

      if (!response.ok && body.status !== "supported") {
        setError(body.headline || "Could not check this Bitcoin address.");
        setCard(body);
        return;
      }

      setCard(body);
    } catch {
      setError("Something went wrong reaching SkunkScan. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-3 sm:flex-row sm:items-stretch"
      >
        {showChainPicker && (
          <Select value={chain} onValueChange={(value) => setChain(value as SupportedChain)}>
            <SelectTrigger className="sm:w-40" aria-label="Chain">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ENABLED_CHAINS.map((chainOption) => (
                <SelectItem key={chainOption} value={chainOption}>
                  {CHAIN_LABEL[chainOption]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Input
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          placeholder={
            showChainPicker ? "Paste a wallet address" : `Paste a ${CHAIN_LABEL[chain]} address`
          }
          aria-label={`${CHAIN_LABEL[chain]} address`}
          className="h-12 sm:h-11 sm:flex-1"
          inputMode="text"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <Button
          type="submit"
          disabled={loading || !address.trim()}
          size={compact ? "default" : "lg"}
          className="w-full sm:w-auto"
        >
          {loading ? "Checking…" : "Check for free"}
        </Button>
      </form>

      {!compact && (
        <>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-400">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Free, no account needed (2 checks a day without an account, 5 with a free account). We never ask you to connect a wallet.
          </p>
          <p className="mt-1 pl-5 text-xs text-ink-400">
            Read-only analysis · We never request your seed phrase.
          </p>
        </>
      )}

      {notice && <LimitNoticeBox notice={notice} />}

      {error && (
        <p className="mt-4 text-sm text-signal-red" role="alert">
          {error}
        </p>
      )}

      {card && card.tier && (
        <section
          className={`mt-6 rounded-xl border-2 p-5 sm:p-6 ${TIER_STYLE[card.tier].border} ${TIER_STYLE[card.tier].bg}`}
        >
          <p className={`text-sm font-semibold ${TIER_STYLE[card.tier].text}`}>
            {card.tier === "red" && card.patternAlerts.length > 0
              ? "Warning pattern found"
              : card.tier !== "red" && card.sanctionsScreened === false
                ? "Screening unavailable"
                : card.tier === "yellow" && card.listedSenderNote
                  ? "Received funds from a listed address"
                  : TIER_STYLE[card.tier].label}
          </p>
          {/* Red leads with the headline. Green and yellow lead with the facts
              (what was looked at), and say the sanctions result in one line
              below them - unless there are no facts to lead with. */}
          {!leadsWithFacts(card) && (
            <>
              <h3 className="mt-1 text-lg font-semibold text-ink-50 sm:text-xl">{card.headline}</h3>

              {/* Shown on every tier, not just red - a green/yellow result is
                  only ever "clean against what we checked," never a broader
                  guarantee, and that has to be said in the same breath as the
                  headline above, not buried in a separate limitations section. */}
              {card.scopeDisclosure && (
                <p className="mt-1 text-xs text-ink-400">{card.scopeDisclosure}</p>
              )}
              {card.unreadNote && <p className="mt-2 text-sm text-ink-50">{card.unreadNote}</p>}
            </>
          )}

          {/* Deliberately NOT styled with the green/yellow/red tier colors
              above - a pattern alert is an independent behavioral
              observation about this wallet's own transaction history, not
              a list match, and must never read as a 4th tier or be
              confused with the risk/trust/exposure verdict. Shown on the
              free card (not gated behind the full report) since the whole
              point is catching brand-new scams no list contains, at the
              moment it can actually stop a payment. */}
          {card.patternDetectionRan === true && card.patternAlerts.length > 0 && (
            <div className="mt-4 space-y-2">
              {card.patternAlerts.map((alert) => (
                <div
                  key={`${alert.patternId}-${alert.detectedAt}`}
                  className="rounded-lg border border-dashed border-ink-600 bg-ink-900/60 p-3"
                >
                  <p className="text-sm font-semibold text-ink-50">
                    Pattern Alert: {PATTERN_ALERT_LABEL[alert.patternId]}
                  </p>
                  <p className="mt-1 text-sm text-ink-200">
                    Its recent transactions matched a raise-and-drain pattern. This is a pattern in its
                    behaviour, not a list match. Recorded on{" "}
                    {formatPatternAlertDate(alert.detectedAt)}: {alert.evidenceSummary}
                  </p>
                  <p className="mt-1 text-xs text-ink-400">
                    This is an observation about behaviour only - and it only
                    covers the raise-and-drain pattern (a wallet-to-wallet BTC transfer shape) in
                    the recently analyzed transaction history, not any other pattern.
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Evidence-gated: this only renders at all when there's real
              evidence behind it (reasons is only ever populated for red-tier
              results - see the reasons field's comment in agent's types.ts).
              A clean green/yellow result has nothing to show here, so no
              "Why?" affordance appears for it at all - never a freeform
              explanation standing in for evidence that doesn't exist. */}
          {card.tier === "red" && card.reasons.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowWhy((current) => !current)}
                className="flex items-center gap-1.5 text-sm font-semibold text-ink-100 hover:text-ink-50"
                aria-expanded={showWhy}
              >
                Why this result?
                <ChevronDown
                  className={cn("h-4 w-4 transition-transform", showWhy && "rotate-180")}
                />
              </button>
              {showWhy && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-100">
                  {card.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {card.facts && leadsWithFacts(card) && (
            <>
              {card.listedSenderNote && (
                <p className="mt-2 text-base text-ink-50">{card.listedSenderNote}</p>
              )}
              <LeadingFacts facts={card.facts} someUnread={Boolean(card.unreadNote)} />
              {/* The sanctions result and its limits, in the same words as
                  before: never a guarantee, no scam-address list, and plainly
                  "not screened" when the list could not be used. */}
              <p className="mt-4 border-t border-ink-700 pt-3 text-sm text-ink-200">
                {/* The note is already shown above, so it is not said twice. */}
                {card.listedSenderNote
                  ? card.headline.replace(card.listedSenderNote, "").trim()
                  : card.headline}{" "}
                {card.scopeDisclosure}
              </p>
              {card.unreadNote && <p className="mt-2 text-sm text-ink-50">{card.unreadNote}</p>}
            </>
          )}

          {card.facts && !leadsWithFacts(card) && (
            <div className="mt-4 text-sm text-ink-200">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-3">
                {card.facts.balanceBtc !== undefined && (
                  <div className="flex justify-between gap-4 sm:block">
                    <dt className="text-ink-400">Balance</dt>
                    <dd>
                      {card.facts.balanceBtc} BTC
                      {card.facts.balanceUsd !== undefined &&
                        ` (about $${card.facts.balanceUsd.toLocaleString("en-US")})`}
                    </dd>
                  </div>
                )}
                {card.facts.firstSeenDate && (
                  <div className="flex justify-between gap-4 sm:block">
                    <dt className="text-ink-400">First seen</dt>
                    <dd>{card.facts.firstSeenDate}</dd>
                  </div>
                )}
                {card.facts.lastActivityDate && (
                  <div className="flex justify-between gap-4 sm:block">
                    <dt className="text-ink-400">Last activity</dt>
                    <dd>{card.facts.lastActivityDate}</dd>
                  </div>
                )}
              </dl>
              {card.facts.transactionsLooked !== undefined &&
                card.facts.transactionReadLimit !== undefined && (
                  <p className="mt-2 text-xs text-ink-400">
                    {transactionsSentence(
                      card.facts.transactionsLooked,
                      card.facts.transactionReadLimit,
                      Boolean(card.unreadNote),
                    )}
                  </p>
                )}
            </div>
          )}

          {/* Genuinely unlocked right now (no accounts/entitlements exist
              yet - see Milestone 4), so this link is always shown rather
              than hidden behind a paywall that doesn't exist. Once real
              gating lands, this link's destination/language may need to
              change (e.g. to a paywall/signup prompt), but that's a
              follow-up, not something to half-build now. */}
          <Link
            to={`/report/${card.chain}/${encodeURIComponent(card.address)}`}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-signal-green hover:text-signal-green-dark"
          >
            See the full investigation
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      )}
    </div>
  );
}
