import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Check } from "../components/ui/icons";

// No prices are shown: there is no payment and no paid plan in the code, and
// anyone can open a full report. The limits below mirror the defaults in the
// backend's skunkscan/abuse/config.ts.
const INCLUDED = [
  "Result colour (green / yellow / red) with a short explanation",
  "Public history: balance, first and last transaction",
  "US and UK sanctions screen",
  "Full report: first sender, direct connections, recent transactions and what was not checked",
  "Optional free account with saved search history",
];

const LIMITS = [
  "2 checks a day from your network without an account.",
  "5 checks a day with a free account (at most 20 a day from one network for signed-in accounts).",
  "5 checks a minute.",
  "There is also a daily limit for the whole service. When it is reached, new checks pause until the next day.",
  "Opening the full report within 10 minutes of the free check normally does not use another check.",
];

export function Pricing() {
  return (
    <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Simple, honest pricing</h1>
        <p className="mt-3 text-base font-medium text-ink-50">
          During the beta, the full report is free. Anyone can open it, with or without an account,
          within the daily limits below.
        </p>
        <p className="mt-2 text-base text-ink-200">Paid plans are not on sale.</p>
      </div>

      <div className="mt-10 rounded-2xl border border-ink-800 bg-ink-900/40 p-6">
        <h2 className="text-lg font-semibold text-ink-50">Free during the beta</h2>
        <ul className="mt-4 space-y-2.5">
          {INCLUDED.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-sm text-ink-100">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-signal-green" />
              {feature}
            </li>
          ))}
        </ul>

        <h2 className="mt-6 text-lg font-semibold text-ink-50">Limits</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-200">
          {LIMITS.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>

        <Button asChild className="mt-6 w-full">
          <Link to="/check">Check a wallet</Link>
        </Button>
      </div>
    </section>
  );
}
