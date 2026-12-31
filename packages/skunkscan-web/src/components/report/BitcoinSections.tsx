import { ReportSection } from "./ReportSection";
import { StatGrid } from "./StatGrid";
import { LIST_LIMIT, transactionsSentence } from "../../lib/transactionCounts";

// Bitcoin-only parts of the report. Other chains never render these.
// Display only: every value comes from the report.

type Finding = {
  matched: "checked_address" | "first_sender" | "counterparty";
  address: string;
  sentence: string;
  lists?: Array<"us" | "uk">;
};

export type SanctionsScreeningData = {
  status: "match" | "listed_sender" | "no_match" | "unavailable";
  summary: string;
  matches: Finding[];
  scamListNote: string;
};

const MATCHED_LABEL: Record<Finding["matched"], string> = {
  checked_address: "The address you checked",
  first_sender: "The first sender",
  counterparty: "A counterparty (an address it dealt with)",
};

function day(unixSeconds: unknown): string {
  return typeof unixSeconds === "number"
    ? new Date(unixSeconds * 1000).toISOString().slice(0, 10)
    : "Unknown";
}

export function BitcoinOverviewStats({
  balance,
  usdValue,
  firstTransactionAt,
  lastTransactionAt,
  daysSinceLastActivity,
  transactionCount,
  unreadNote,
}: {
  balance?: { nativeAmount?: number; nativeSymbol?: string } | null;
  usdValue?: number | null;
  firstTransactionAt?: number | null;
  lastTransactionAt?: number | null;
  daysSinceLastActivity?: number | null;
  transactionCount?: number | null;
  unreadNote?: string;
}) {
  return (
    <StatGrid
      stats={[
        {
          label: "Balance",
          // Eight decimals, so a small balance is not rounded to 0.
          value: `${balance?.nativeAmount?.toLocaleString("en-US", { maximumFractionDigits: 8 }) ?? "-"} ${balance?.nativeSymbol ?? ""}`,
        },
        {
          label: "Estimated USD value",
          value:
            usdValue != null
              ? `$${usdValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
              : "Unavailable",
        },
        { label: "First transaction", value: day(firstTransactionAt) },
        {
          label: "Last transaction",
          value: day(lastTransactionAt),
          note:
            typeof daysSinceLastActivity === "number"
              ? `${daysSinceLastActivity} day(s) ago`
              : undefined,
        },
        {
          label: "Transactions listed",
          value: transactionCount?.toLocaleString("en-US") ?? "Unknown",
          note:
            typeof transactionCount === "number"
              ? [
                  transactionsSentence(transactionCount, LIST_LIMIT, Boolean(unreadNote)),
                  unreadNote,
                ]
                  .filter(Boolean)
                  .join(" ")
              : `We list at most your latest ${LIST_LIMIT.toLocaleString("en-US")} transactions.`,
        },
      ]}
    />
  );
}

// The lists the matched addresses are on, named for "look it up yourself".
function matchedListNames(screening?: SanctionsScreeningData | null): string {
  const lists = screening?.matches.flatMap((match) => match.lists ?? ["us"]) ?? [];
  return [
    lists.includes("us") ? "the US Treasury's OFAC sanctions list" : "",
    lists.includes("uk") ? "the UK Sanctions List" : "",
  ]
    .filter(Boolean)
    .join(" or ");
}

export function SanctionsScreeningSection({
  screening,
  listName,
}: {
  screening?: SanctionsScreeningData | null;
  listName?: string;
}) {
  const status = screening?.status;

  return (
    <ReportSection id="sanctions" title="Sanctions screening">
      <div className="space-y-4 text-sm text-ink-200">
        {!screening && (
          <p>Sanctions screening details are not available for this report.</p>
        )}

        {screening && status !== "match" && <p>{screening.summary}</p>}

        {screening?.matches.map((finding) => (
          <div
            key={`${finding.matched}-${finding.address}`}
            className="rounded-lg border border-ink-800 p-4"
          >
            {status === "match" && (
              <p className="mb-3 text-ink-50">{finding.sentence}</p>
            )}
            <dl className="space-y-3">
              <div>
                <dt className="text-xs uppercase tracking-wide text-ink-400">
                  What matched
                </dt>
                <dd className="mt-1">{MATCHED_LABEL[finding.matched]}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-ink-400">
                  Matched address
                </dt>
                <dd className="mt-1">
                  <code className="select-all break-all text-ink-50">
                    {finding.address}
                  </code>
                </dd>
              </div>
            </dl>
          </div>
        ))}

        {status === "match" && (
          <p>
            Before you send money here, you can look up the matched address on{" "}
            {matchedListNames(screening)} yourself.
          </p>
        )}

        {listName && status && status !== "unavailable" && (
          <p className="text-ink-400">Checked: {listName}</p>
        )}

        <p>
          {screening?.scamListNote ??
            "We do not have a list of Bitcoin scam addresses."}{" "}
          This is not a guarantee that the address is safe.
        </p>

        <a
          href="#limitations"
          className="inline-block font-medium text-signal-green hover:text-signal-green-dark"
        >
          See what this check does not cover
        </a>
      </div>
    </ReportSection>
  );
}
