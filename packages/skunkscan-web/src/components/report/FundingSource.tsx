import { useState } from "react";
import { StatGrid } from "./StatGrid";

// Display only: every value comes from the report. The sender address sits on
// its own labelled line (never inside a sentence) so it can be copied and
// checked on a block explorer.
export function FundingSource({
  funding,
  nativeSymbol,
}: {
  funding?: {
    fundingWallet?: string | null;
    fundingSourceLabel?: { label?: string } | null;
    fundingSenderCount?: number | null;
    fundingAmountNative?: number | null;
  } | null;
  nativeSymbol: string;
}) {
  const [copied, setCopied] = useState(false);
  const sender = funding?.fundingWallet;

  if (!sender) {
    return (
      <p className="mb-6 text-sm text-ink-400">
        Funding source could not be determined.
      </p>
    );
  }

  const label = funding?.fundingSourceLabel?.label;
  const senders = funding?.fundingSenderCount ?? 1;

  async function copy() {
    try {
      await navigator.clipboard.writeText(sender as string);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the address is selectable text anyway.
    }
  }

  const stats = [
    ...(label ? [{ label: "Known as", value: label }] : []),
    ...(senders > 1
      ? [{ label: "Distinct senders", value: String(senders) }]
      : []),
    {
      label: "Amount",
      value:
        funding?.fundingAmountNative != null
          ? `${funding.fundingAmountNative} ${nativeSymbol}`
          : "-",
    },
  ];

  return (
    <div className="mb-6 rounded-lg border border-ink-800 p-4">
      <h3 className="text-sm font-semibold text-ink-50">Funding source</h3>
      <p className="mt-1 text-sm text-ink-400">
        A sender in this Bitcoin address's first transaction
      </p>

      <div className="mt-3">
        <p className="text-xs uppercase tracking-wide text-ink-400">
          Sender address
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <code className="select-all break-all text-sm text-ink-50">
            {sender}
          </code>
          <button
            type="button"
            onClick={copy}
            className="rounded border border-ink-600 px-2 py-0.5 text-xs text-ink-200 hover:border-ink-400"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div className="mt-4">
        <StatGrid stats={stats} />
      </div>
    </div>
  );
}
