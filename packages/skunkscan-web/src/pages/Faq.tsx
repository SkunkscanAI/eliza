import { Link } from "react-router-dom";

const FAQ_ITEMS = [
  {
    question: "Why does my clean Bitcoin address show a warning?",
    answer:
      "A warning isn't always about risk - most warnings are us disclosing a real limitation in what we could check, not a red flag about the address itself. For example, when an address sends money out, we can't always tell a real payment from \"change\" going back to the sender's own wallet, so we say so instead of guessing. Read the specific warning text - it will tell you exactly what couldn't be checked, not that something is wrong.",
  },
  {
    question: "Why do some parts of a Bitcoin report look limited?",
    answer:
      "Some of that is permanent, not a bug we're planning to fix. Bitcoin has no tokens, so the report has no token section. We can only recognize a few exchanges' main holding addresses, not the separate deposit address each customer gets, so many exchange-linked addresses show up unlabelled. And when an address sends money out, we can't always tell a payment from \"change\" returning to the sender, so we treat that part as unreliable. See How It Works for the full, honest breakdown.",
  },
  {
    question: "Does a green result mean the Bitcoin address is 100% safe?",
    answer:
      "No. A green result means no US or UK sanctions match was found - it's not a guarantee, and it doesn't cover assets or activity outside what's visible on-chain (funds on an exchange, a different wallet, etc.). Treat it as one real, evidence-based input, not a final verdict.",
  },
  {
    question: "What does a yellow result mean?",
    answer:
      "For a Bitcoin address, a yellow result has one of two causes, and the result box says which. The first: an address on the US or UK sanctions list sent funds to it. That is a link to a sanctioned address, not a finding that the address itself is listed. The second: we could not complete the screening, usually because one of the sanctions lists could not be loaded. The box then says \"Screening incomplete\" - try again a little later. Neither one is a guarantee of safety, and we do not have a list of Bitcoin scam addresses.",
  },
  {
    question: "Does checking a Bitcoin address cost anything?",
    answer:
      "The Trust Check (a green, yellow or red result with a short explanation, and the reasons for a red one) is free, with no account required (2 checks a day without an account, 5 with a free account). We never ask you to connect a wallet - you're only ever pasting a public address. The full report is free during the beta; paid plans are planned.",
  },
  {
    question: "Do you store the addresses I check?",
    answer:
      "Not if you're logged out - a free check is shown to you and not saved to any account or history. The result is only kept in the server's memory for up to 10 minutes, so the same address isn't looked up twice. It is kept by address only, not next to your IP address or any account. Our blockchain data provider does receive the address when we look it up (see the Privacy Policy). If you have an account, the Bitcoin addresses you open in a full report while logged in are saved to your account's history (your latest 100) so you can find them again, and deleting your account removes them all. We never save Bitcoin extended public keys (xpub/ypub/zpub).  See the Privacy Policy for the full list.",
  },
  {
    question: "Which blockchains do you support?",
    answer: "Bitcoin only for now.",
  },
  {
    question: "Do you check sanctions lists?",
    answer:
      "Yes, partially. We keep copies of the US Treasury's OFAC sanctions list and of the Bitcoin addresses on the UK Sanctions List on our own server and check Bitcoin addresses against them. If either list can't be loaded, a result with no match says \"Screening incomplete\" instead of \"No sanctions match.\" EU and UN sanctions lists are not checked - see How It Works for exactly why. A \"no match\" result means \"not found on the US and UK lists we checked,\" not \"cleared by every sanctions authority.\"",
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
