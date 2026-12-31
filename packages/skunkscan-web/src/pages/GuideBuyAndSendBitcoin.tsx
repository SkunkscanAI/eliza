import { Link } from "react-router-dom";
import { RelatedGuides } from "../components/RelatedGuides";
import { LegalSection } from "../components/legal/LegalSection";

const LINK = "text-signal-green underline hover:text-signal-green-dark";

const SkunkScanLink = () => (
  <Link to="/check" className={LINK}>
    SkunkScan
  </Link>
);

export function GuideBuyAndSendBitcoin() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">
        How to buy and send Bitcoin safely: what to check
      </h1>
      <p className="mt-4 text-base text-ink-200 sm:text-lg">
        A plain-English checklist for people buying or sending Bitcoin for the first time. It is
        written for someone who has never used crypto.
      </p>

      <div className="mt-8">
        <LegalSection title="Before you buy: choose carefully where">
          <p>
            Most beginner losses happen before any Bitcoin is bought, on fake websites and fake
            apps.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Use a well-known service that is regulated in your country. Search for how it is
              licensed, and read what other users say outside its own website.
            </li>
            <li>
              Type the website address yourself, or use a bookmark you made earlier. Do not click
              links in ads, emails, messages or social media posts. Scammers copy real sites almost
              perfectly.
            </li>
            <li>
              Download apps only from the official app store, and check the publisher's name
              matches the real company.
            </li>
            <li>
              Ignore "support agents" who contact you first. Real services do not message you out
              of the blue asking you to move money.
            </li>
            <li>
              Be careful with guaranteed returns. Nobody can promise that Bitcoin will make you
              money. Offers to "double your Bitcoin" are scams.
            </li>
            <li>
              Only use money you can afford to lose. Bitcoin's price can fall a lot, and payments
              cannot be undone.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Protect your account and your recovery words">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Use a strong password that you use nowhere else. A password manager helps.</li>
            <li>
              Turn on two-factor login (a second code, usually sent to your phone or made by an
              app) before you put any money in.
            </li>
            <li>
              Never share your recovery words. Many wallets give you 12 or 24 "recovery words"
              (also called a seed phrase). Anyone who has them can take your Bitcoin. Real services
              never ask for them, for any reason.
            </li>
            <li>
              Write the recovery words on paper and keep them somewhere safe. Do not take a photo
              of them or keep them in a notes app or email.
            </li>
            <li>
              Keep your phone and computer up to date. Some harmful programs watch what you copy
              and paste.
            </li>
          </ol>
        </LegalSection>

        <LegalSection title="Sending Bitcoin: the checks that matter">
          <p>
            Bitcoin payments cannot be undone. There is no bank to call and no cancel button. A few
            minutes of checking before you send catches most problems.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Check where the address came from. Be careful with addresses sent by email, chat or
              text. Confirm it a second way, for example by calling the person on a number you
              already know.
            </li>
            <li>
              Check the whole address, not just the start and end. Scammers can send you a tiny
              payment from a look-alike address, hoping you copy it from your history by mistake.
              Some harmful programs also swap the address you paste. Compare it from start to end.
            </li>
            <li>
              Send a small test first if the amount is large. Wait for it to arrive, ask the other
              person to confirm, then send the rest.
            </li>
            <li>
              Run a <SkunkScanLink /> check on the address. Paste it into <SkunkScanLink />. It
              reads the address's public history on the Bitcoin network and screens it against US
              and UK sanctions lists. It is free to try, and you do not
              need to connect a wallet.
            </li>
          </ol>
          <p>Two things to keep in mind about step 4:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              A brand-new address is normal. Many wallets create a fresh address for every
              payment. New does not mean bad.
            </li>
            <li>
              A check shows what happened on the network, not who is behind it, and SkunkScan
              does not have a list of Bitcoin scam addresses. A green result means only "no US
              or UK sanctions match". It is not a guarantee, so use it together with the other steps,
              not instead of them.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Warning signs: stop and think if you see any of these">
          <ul className="list-disc space-y-2 pl-5">
            <li>Someone is rushing you ("pay in the next hour or lose out").</li>
            <li>You are asked to pay a fee to release your money or winnings.</li>
            <li>Someone you only just met online asks you to pay in Bitcoin.</li>
            <li>Returns that sound too good to be true.</li>
            <li>You are asked for your recovery words or private keys.</li>
            <li>The person will only accept Bitcoin and refuses any safer way to pay.</li>
          </ul>
        </LegalSection>

        <LegalSection title="If you already sent money to the wrong place">
          <ul className="list-disc space-y-2 pl-5">
            <li>Bitcoin payments cannot be reversed, so recovery is unlikely.</li>
            <li>
              If you sent it from or to an exchange, contact their support straight away. They are
              sometimes able to act.
            </li>
            <li>Report it to your local police or cybercrime unit.</li>
            <li>Beware of people who offer to "recover" your money for a fee. They are often scammers too.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Quick checklist">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Did I find the service by typing the address myself, not by clicking a link or an ad?</li>
            <li>Did I turn on two-factor login and use a password I use nowhere else?</li>
            <li>Did I keep my recovery words private and written on paper?</li>
            <li>Did I compare the whole address and confirm it a second way?</li>
            <li>For a large amount, did I send a small test first?</li>
            <li>Did I run a SkunkScan check and read the result as an estimate, not a promise?</li>
            <li>Is anyone rushing me, or asking for a fee or my recovery words? If yes, stop.</li>
          </ol>
        </LegalSection>

        <LegalSection title="Common questions">
          <p>
            <strong>Can a Bitcoin payment be reversed?</strong> No. Once it is confirmed on the
            network, it cannot be cancelled.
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

      <RelatedGuides current="/guides/buy-and-send-bitcoin-safely" />

      <div className="mt-8 space-y-2 text-sm italic text-ink-400">
        <p>
          This guide is for general information and education. It is not financial or legal
          advice, and it does not recommend any company or any purchase. SkunkScan gives
          evidence-based estimates, not guarantees.
        </p>
        <p>Last updated: 11 December 2026.</p>
      </div>
    </section>
  );
}
