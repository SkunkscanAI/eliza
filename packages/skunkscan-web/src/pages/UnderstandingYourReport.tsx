import { Link } from "react-router-dom";

// One short entry per part of a Bitcoin report (see Report.tsx).
const PARTS = [
  {
    name: "Result colour",
    body: "Green: no US or UK sanctions match was found in what we checked. Yellow: an address on the US or UK sanctions list sent funds to this address, or we could not complete the screening. Red: the address itself, its first sender or an address it sent funds to is on the US or UK sanctions list.",
  },
  {
    name: "Sanctions screening",
    body: "We check these against the US Treasury's OFAC list and the UK Sanctions List: the address; in the transactions we read in detail, the addresses it paid and the largest sender of each payment to it; and the largest sender in its first transaction. When something matches, the report says what matched and shows the matched address.",
  },
  {
    name: "First sender",
    body: "An address that sent funds in the first transaction, shown as Funding source. When there are several senders, we record only the one that sent the most.",
  },
  {
    name: "Connections",
    body: "Addresses that sent funds to this address or received funds from it, shown as Relationships. These are direct links only.",
  },
  {
    name: "Transactions",
    body: "The dates of the first and last transaction, how many transactions we listed (at most the latest 1,000) and the 25 newest. We read the newest 100 in detail, or all of them if there are 100 or fewer.",
  },
  {
    name: "Limits",
    body: "We read only the newest 100 transactions in detail. If the first transaction is older than those, we read it only to check who sent to it, and that sender usually does not appear in the Relationships list. When money is sent out, we cannot always tell a payment from change. We screen against the US OFAC list and the UK Sanctions List only, we have no list of Bitcoin scam addresses and we do not check news reports. Each report lists these under Limitations.",
  },
];

export function UnderstandingYourReport() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Understanding Your Report</h1>
      <p className="mt-4 text-base text-ink-200 sm:text-lg">
        What each part of a Bitcoin report shows, in plain language.
      </p>

      <div className="mt-6 rounded-lg border border-signal-yellow/40 bg-signal-yellow/10 p-4 text-sm sm:p-5">
        <p className="font-semibold text-signal-yellow">A report is not a guarantee.</p>
        <p className="mt-1 text-ink-200">
          It does not cover activity outside what is visible on the blockchain.
        </p>
      </div>

      <div className="mt-10 space-y-8">
        {PARTS.map((part) => (
          <div key={part.name} className="border-b border-ink-800 pb-8 last:border-b-0">
            <h2 className="text-lg font-semibold text-ink-50">{part.name}</h2>
            <p className="mt-2 text-sm text-ink-200 sm:text-base">{part.body}</p>
          </div>
        ))}
      </div>

      <p className="mt-10 text-sm text-ink-400">
        Want more detail on what we check?{" "}
        <Link to="/how-it-works" className="text-signal-green hover:text-signal-green-dark">
          Read How It Works
        </Link>
        .
      </p>
    </section>
  );
}
