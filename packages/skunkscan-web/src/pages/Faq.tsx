import { Link } from "react-router-dom";

const FAQ_ITEMS = [
  {
    question: "Why does my clean wallet show a warning?",
    answer:
      "A warning isn't always about risk - most warnings are us disclosing a real limitation in what we could check, not a red flag about the wallet itself. For example, if a wallet's full token history couldn't be retrieved in time, we say so explicitly rather than silently treating it as \"holds nothing else.\" Read the specific warning text - it will tell you exactly what couldn't be checked, not that something is wrong.",
  },
  {
    question: "Why do some parts of a Bitcoin report look limited?",
    answer:
      "Some of that is permanent, not a bug we're planning to fix. Bitcoin has no native fungible-token standard, so \"token diversity\" isn't a real signal there. Bitcoin's known-infrastructure detection is also narrower by necessity - exchanges publish their own reserve addresses, but never their per-user deposit addresses, so we can only ever recognize the reserve wallets, not every exchange-linked address. See How It Works for the full, honest breakdown.",
  },
  {
    question: "Does a green result mean the wallet is 100% safe?",
    answer:
      "No. A green result means we didn't find evidence of risk in what we were able to check - it's not a guarantee, and it doesn't cover assets or activity outside what's visible on-chain (funds on an exchange, a different wallet, etc.). Treat it as one real, evidence-based input, not a final verdict.",
  },
  {
    question: "Does checking a wallet cost anything?",
    answer:
      "The Trust Check (green/yellow/red plus the reasons why) is free, with no account required. We never ask you to connect a wallet - you're only ever pasting a public address. Deeper investigation tiers are paid; see Pricing.",
  },
  {
    question: "Do you store the addresses I check?",
    answer:
      "Not if you're logged out - a free check is shown to you and not saved. If you have an account, the wallets you open in a full report while logged in are saved to your account's history (your latest 100) so you can find them again, and deleting your account removes them all. We never save Bitcoin extended public keys (xpub/ypub/zpub). One exception: if a wallet's public history matches a known scam pattern, we may record that wallet's address and the on-chain evidence for review - this isn't linked to you or any account. See the Privacy Policy for the full list.",
  },
  {
    question: "Which blockchains do you support?",
    answer: "Bitcoin only for now.",
  },
  {
    question: "Do you check sanctions lists?",
    answer:
      "Yes, partially. We self-host the US Treasury's OFAC sanctions list and check every investigated Bitcoin wallet against it. EU, UK, and UN sanctions lists aren't connected yet - see How It Works for exactly why. A \"no match\" result means \"not found on the OFAC list we checked,\" not \"cleared by every sanctions authority.\"",
  },
];

export function Faq() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Frequently asked questions</h1>

      <div className="mt-10 space-y-8">
        {FAQ_ITEMS.map((item) => (
          <div key={item.question} className="border-b border-ink-800 pb-8 last:border-b-0">
            <h2 className="text-lg font-semibold text-ink-50">{item.question}</h2>
            <p className="mt-2 text-sm text-ink-200 sm:text-base">{item.answer}</p>
          </div>
        ))}
      </div>

      <p className="mt-10 text-sm text-ink-400">
        Question not answered here?{" "}
        <Link to="/contact" className="text-signal-green hover:text-signal-green-dark">
          Contact us
        </Link>
        .
      </p>
    </section>
  );
}
