import { Link } from "react-router-dom";
import { RelatedGuides } from "../components/RelatedGuides";
import { LegalSection } from "../components/legal/LegalSection";

const LINK = "text-signal-green underline hover:text-signal-green-dark";

export function GuideCheckBitcoinAddress() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">
        How to check a Bitcoin address before you send
      </h1>

      <div className="mt-8">
        <LegalSection title="Why this matters">
          <p>
            Bitcoin payments cannot be undone. Once you press send, there is no bank to call and
            no "cancel" button. If the money goes to the wrong place, it is almost always gone for
            good.
          </p>
          <p>
            The good news: a few minutes of checking before you send catches most problems. This
            guide walks you through it, step by step, with no technical knowledge needed.
          </p>
        </LegalSection>

        <LegalSection title="First, what is a Bitcoin address?">
          <p>
            A Bitcoin address is like an account number for receiving Bitcoin. It is a long line
            of letters and numbers, and it usually starts with a 1, a 3, or bc1. Anyone can have
            as many as they like, and they are free to create. An address does not contain a name,
            so you cannot tell who owns it just by looking at it.
          </p>
        </LegalSection>

        <LegalSection title="Step 1: Check where the address came from">
          <p>Most losses start here, before any technical check.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Be careful with addresses sent by email, chat or text. Messages can be faked or hacked.</li>
            <li>
              Confirm the address a second way. For example, call the person on a number you
              already know, or type the website address yourself instead of clicking a link.
            </li>
            <li>
              Be extra careful if someone you only just met online is asking you to pay in
              Bitcoin. That is a common pattern in scams.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Step 2: Check the whole address, not just the start">
          <p>There are two tricks to know about:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Look-alike addresses ("address poisoning"). A scammer sends you a tiny payment from
              an address that starts and ends with the same characters as one you use. Later, you
              copy it from your history by mistake. Always check the middle of the address too.
            </li>
            <li>
              Copy-and-paste malware. Some harmful programs swap the address on your clipboard for
              the scammer's. After you paste, compare the address on your screen with the one you
              meant to use, from start to end.
            </li>
          </ul>
          <p>If you use a hardware wallet, check the address on its own small screen too.</p>
        </LegalSection>

        <LegalSection title="Step 3: Send a small test first">
          <p>
            If the amount is large, send a small amount first. Wait until it arrives, and ask the
            other person to confirm they got it. Then send the rest. You pay the network fee
            twice, but that is cheap compared with a mistake.
          </p>
        </LegalSection>

        <LegalSection title="Step 4: Run a SkunkScan check">
          <p>
            Paste the address into{" "}
            <Link to="/check" className={LINK}>
              SkunkScan
            </Link>
            . It reads the address's public history on the Bitcoin network and screens it
            against US and UK sanctions lists. It is free to try, and you do not need to connect a
            wallet. SkunkScan does not have a list of Bitcoin scam addresses, so it cannot tell
            you whether an address has been reported in a scam. 2 free checks a day, 5 with a free
            account.
          </p>
          <p>Two things to keep in mind:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              A brand-new address is normal. Many wallets create a fresh address for every
              payment, to protect privacy. New does not mean bad.
            </li>
            <li>
              A check shows what happened on the network, not who is behind it. It cannot tell you
              whether someone is honest.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Step 5: Understand the result">
          <p>
            A SkunkScan result is an estimate based on public information. It is a quick extra
            safety step, not a verdict.
          </p>
          <p>It is important to be clear about what it can and cannot do:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              It can show you an address's public history and tell you whether it matches a US
              or UK sanctions list.
            </li>
            <li>
              It cannot tell you whether an address has been reported in a scam, prove who owns
              an address, or promise that an address is safe. A green "No sanctions match"
              result means only that: no match.
            </li>
          </ul>
          <p>Use it together with the other steps, not instead of them.</p>
        </LegalSection>

        <LegalSection title="Warning signs: stop and think if you see any of these">
          <ul className="list-disc space-y-2 pl-5">
            <li>Someone is rushing you ("pay in the next hour or lose out").</li>
            <li>You are asked to pay a fee to release your money or winnings.</li>
            <li>A "support agent" contacted you first and asks for a payment.</li>
            <li>Returns that sound too good to be true.</li>
            <li>
              You are asked for your seed phrase (the 12 or 24 recovery words) or your private
              keys. Never share these with anyone, for any reason. Real services do not need them.
            </li>
            <li>The person will only accept Bitcoin and refuses any safer way to pay.</li>
          </ul>
        </LegalSection>

        <LegalSection title="If you already sent money to the wrong place">
          <ul className="list-disc space-y-2 pl-5">
            <li>Bitcoin payments cannot be reversed, so be realistic: recovery is unlikely.</li>
            <li>
              If you sent it from or to an exchange, contact their support straight away. They are
              sometimes able to act.
            </li>
            <li>Report it to your local police or the cybercrime unit in your country.</li>
            <li>Beware of people who offer to "recover" your money for a fee. They are often scammers too.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Quick checklist">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Did the address come from a source I trust and confirmed a second way?</li>
            <li>Did I compare the whole address, start, middle and end?</li>
            <li>For a large amount, did I send a small test first?</li>
            <li>Did I run a SkunkScan check on the address?</li>
            <li>Did I read the result as an estimate, not a promise?</li>
            <li>Is anyone rushing me or asking for a fee or my seed phrase? If yes, stop.</li>
          </ol>
        </LegalSection>

        <LegalSection title="Common questions">
          <p>
            <strong>Can I find out who owns a Bitcoin address?</strong> Not from the address
            itself. Addresses do not contain names.
          </p>
          <p>
            <strong>Is a new address suspicious?</strong> Not by itself. Many people use a new
            address for each payment.
          </p>
          <p>
            <strong>If the result is green, can I relax?</strong> No. Green only means the
            address did not match a US or UK sanctions list. Keep following the steps above, especially
            for large amounts.
          </p>
        </LegalSection>
      </div>

      <p className="mt-8">
        <Link to="/check" className={LINK}>
          Check a wallet
        </Link>
      </p>

      <RelatedGuides current="/guides/check-bitcoin-address-before-sending" />

      <div className="mt-8 space-y-2 text-sm italic text-ink-400">
        <p>
          This guide is for general information and education. It is not financial or legal
          advice. SkunkScan gives evidence-based estimates, not guarantees.
        </p>
        <p>Last updated: 11 December 2026.</p>
      </div>
    </section>
  );
}
