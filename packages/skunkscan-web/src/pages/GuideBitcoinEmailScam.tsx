import { Link } from "react-router-dom";
import { RelatedGuides } from "../components/RelatedGuides";
import { LegalSection } from "../components/legal/LegalSection";

const LINK = "text-signal-green underline hover:text-signal-green-dark";

const SkunkScanLink = () => (
  <Link to="/check" className={LINK}>
    SkunkScan
  </Link>
);

export function GuideBitcoinEmailScam() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">
        Got an email demanding Bitcoin? What to do
      </h1>
      <p className="mt-4 text-base text-ink-200 sm:text-lg">
        A plain-English guide for people who received a threatening email that demands payment in
        Bitcoin. It is written for someone who has never used crypto.
      </p>

      <div className="mt-8">
        <LegalSection title="What this scam is">
          <p>
            It is a mass-mailed bluff: scammers send the same threatening email to thousands of
            people and hope a few will pay.
          </p>
          <p>
            The email usually says that someone hacked your computer or webcam, recorded you, and
            will send the recording to your contacts unless you pay in Bitcoin within hours or
            days. It gives a Bitcoin address to pay to.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              It often shows a real password of yours. That password almost always comes from old
              data leaks at other websites. It does not mean your computer was hacked.
            </li>
            <li>
              It can look like it came from your own email address. Faking the sender is easy and
              does not mean anyone entered your account.
            </li>
            <li>
              The same Bitcoin address is often sent to many people. The scammer is not writing to
              you personally.
            </li>
            <li>They ask for Bitcoin because it cannot be reversed. Once paid, the money is gone.</li>
          </ul>
          <p>
            In almost all cases, nobody has any video of you. The email is designed to scare you
            into paying before you think.
          </p>
        </LegalSection>

        <LegalSection title="Why does the email look like it came from my own address?">
          <p>
            Because the "From" line of an email can be faked, and scammers fake it on purpose. It
            is called spoofing. Anyone can type any address in that line, so seeing your own
            address there does not mean someone entered your account.
          </p>
          <p>To be sure, check three things:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Look in your Sent folder. If the email is not there, it was not sent from your
              account.
            </li>
            <li>
              Check your account's recent sign-ins. Most email services show a list of recent
              devices and places. If you see one you do not know, change your password straight
              away.
            </li>
            <li>
              Turn on two-factor login (a second code, usually sent to your phone), so a stolen
              password alone is not enough.
            </li>
          </ol>
          <p>
            If your Sent folder is clean and you see no unknown sign-ins, the email is almost
            certainly a mass-mailed fake.
          </p>
        </LegalSection>

        <LegalSection title="What to do right now">
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Do not pay and do not reply. A reply only tells the scammer that your email address
              is real and read.
            </li>
            <li>Slow down. Scammers rush you on purpose. A deadline of a few hours is a warning sign.</li>
            <li>
              Change the password if the email shows one you use. Change it on that website, and
              on any other website where you used the same password. Use a different password for
              each site. A password manager makes that easy.
            </li>
            <li>
              Turn on two-factor login (a second code, usually sent to your phone) for your email
              and your main accounts.
            </li>
            <li>
              Mark the email as spam or phishing, then delete it. Keep a screenshot first if you
              want to report it.
            </li>
            <li>
              Report it if you wish. Your local police or cybercrime unit, or a
              consumer-protection agency in your country, can take a report. It is not needed to
              keep you safe.
            </li>
          </ol>
        </LegalSection>

        <LegalSection title="How to stop these emails">
          <p>
            You cannot stop them completely, because scammers send them to huge lists. You can make
            them rarer:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Mark each one as spam or phishing</strong> in your email app. This teaches
              your spam filter.
            </li>
            <li>
              <strong>Do not click links, open attachments, or reply.</strong> Even clicking
              "unsubscribe" can confirm that your address is real.
            </li>
            <li>
              <strong>Check your spam settings.</strong> Most email services have a stronger filter
              that you can switch on.
            </li>
            <li>
              <strong>Use a different password on every site,</strong> and change any password that
              appears in the email. Old leaks are why scammers know it.
            </li>
            <li>
              <strong>Be patient.</strong> These emails often arrive in waves and then stop.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Run a SkunkScan check on the address">
          <p>
            Paste the Bitcoin address from the email into <SkunkScanLink />. It reads the
            address's public history on the Bitcoin network and screens it against US and
            UK sanctions lists. It is free to try, and you do not need to connect
            a wallet.
          </p>
          <p>Two things to keep in mind:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              A check shows what happened on the network, not who is behind it. It cannot tell you
              whether the email's claims are true.
            </li>
            <li>
              Do not pay, whatever the result. Green only means the address did not match a US
              or UK sanctions list. SkunkScan does not have a list of Bitcoin scam addresses, so an
              address from a scam email can easily come back green.
            </li>
          </ul>
          <p>
            <SkunkScanLink /> results are estimates based on public information. Use them as one
            extra piece of information, not as a verdict.
          </p>
        </LegalSection>

        <LegalSection title="Warning signs: stop and think if you see any of these">
          <ul className="list-disc space-y-2 pl-5">
            <li>A threat to send a video or photos to your contacts.</li>
            <li>A deadline of hours or a few days.</li>
            <li>Payment only in Bitcoin, to an address they give you.</li>
            <li>
              No real proof: only an old password, a generic greeting, or a sender that looks like
              your own address.
            </li>
            <li>Wording that is the same as in emails other people report receiving.</li>
          </ul>
        </LegalSection>

        <LegalSection title="When to get real help">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              The email has private details that only someone who really knows you would know, not
              just an old password.
            </li>
            <li>
              You are threatened with violence, or the situation involves a child or someone under
              18. Contact your local police straight away.
            </li>
            <li>
              You already paid: Bitcoin payments cannot be reversed, so recovery is unlikely. If
              you paid from an exchange, contact their support. Beware of anyone who offers to
              "recover" your money for a fee. They are often scammers too.
            </li>
            <li>
              You feel scared or ashamed: this happens to many people, and talking to someone you
              trust helps.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Quick checklist">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Did I avoid replying and avoid paying?</li>
            <li>Did I change the password the email showed, and any other site where I reused it?</li>
            <li>Did I turn on two-factor login for my email?</li>
            <li>Did I run a SkunkScan check and read the result as an estimate, not a promise?</li>
            <li>Did I mark the email as spam, or report it?</li>
          </ol>
        </LegalSection>

        <LegalSection title="Common questions">
          <p>
            <strong>Does the scammer really have a video of me?</strong> Almost certainly not. The
            same message is sent to thousands of people.
          </p>
          <p>
            <strong>Why does the email show my password?</strong> It usually comes from an old leak
            at another website, not from your computer.
          </p>
          <p>
            <strong>Can SkunkScan tell me whether the email is real?</strong> No. It looks at the
            address's public history on the Bitcoin network, not at the email or who sent it.
          </p>
          <p>
            <strong>If a check says green, can I relax?</strong> No. Green only means the
            address is not on a US or UK sanctions list. It does not mean the email is genuine. Do not
            pay either way.
          </p>
        </LegalSection>
      </div>

      <RelatedGuides current="/guides/bitcoin-email-scam-what-to-do" />

      <div className="mt-8 space-y-2 text-sm italic text-ink-400">
        <p>
          This guide is for general information and education. It is not financial or legal
          advice. SkunkScan gives evidence-based estimates, not guarantees.
        </p>
        <p>Last updated: 28 December 2026.</p>
      </div>
    </section>
  );
}
