import { LegalDisclaimerBanner } from "../components/legal/LegalDisclaimerBanner";
import { LegalSection } from "../components/legal/LegalSection";

const LAST_UPDATED = "1 December 2026";

// Fill these in before publishing - they appear in the text as written.
const COMPANY_NAME = "[COMPANY NAME]";
const COMPANY_ADDRESS = "[REGISTERED ADDRESS]";
const SUPPORT_EMAIL = "support@skunkscan.net";

export function Privacy() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Privacy Policy</h1>
      <p className="mt-2 text-sm text-ink-400">Last updated: {LAST_UPDATED}</p>

      <div className="mt-6">
        <LegalDisclaimerBanner />
      </div>

      <div className="mt-8">
        <LegalSection title="1. Who we are" needsReview>
          <p>
            SkunkScan is run by {COMPANY_NAME}, {COMPANY_ADDRESS} ("we", "us"). We decide how
            your personal data is used, which makes us the "controller" of it. You can reach us
            at{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-signal-green hover:text-signal-green-dark"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </LegalSection>

        <LegalSection title="2. What we collect, and when">
          <p>
            <strong>If you just check a wallet (no account).</strong> You paste a public Bitcoin
            address (or an extended public key). We send it to our blockchain data provider to
            get the public data, work out the result, and show it to you. We do not save your
            check or link it to you. Your network (IP) address is used only to deliver the
            response and to limit abuse - the abuse counters (which
            include your IP address) live in the server's memory for up to 24 hours and disappear
            when the server restarts. The result of a recent check may also be kept in the server's
            memory for up to 10 minutes so the same wallet isn't looked up twice; that cache is
            keyed only on the wallet address and is not linked to you. Your IP address may also
            appear in our host's technical logs (see section 9). There is one exception, in
            "Flagged wallets" below.
          </p>

          <p>
            <strong>If you create an account.</strong> We store:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>your email address (lower-cased), and whether you have verified it;</li>
            <li>
              your password, only as a one-way hash - we cannot read it or send it back to you;
            </li>
            <li>when the account was created and last changed;</li>
            <li>
              your login session: a random token in your browser, of which we keep only a hash;
            </li>
            <li>
              the one-time tokens in verification and password-reset emails, again only as
              hashes, with their expiry time.
            </li>
          </ul>

          <p>
            <strong>Saved searches (accounts only).</strong> When you are logged in and open a
            full report, we save the chain (Bitcoin), the wallet address, a coloured risk level, a
            one-line summary and the time, so you can find it again under "Recent searches". We
            keep your latest 100; checking the same wallet again updates its entry. Bitcoin
            extended public keys (xpub/ypub/zpub) are checked as normal but never saved. The free
            Trust Check on the home page does not save anything to your account or search history, even when you are logged in.
          </p>
          <p>
            <strong>
              Because saved searches belong to your account, the wallet addresses you check while
              logged in are linked to your email address in our database.
            </strong>{" "}
            A wallet address is public blockchain data, but once it sits next to your email it can
            show what you looked at. If you don't want that, don't log in when you check, or
            delete the account (section 6).
          </p>

          <p>
            <strong>Emails.</strong> We send you a verification email when you register and a
            reset email if you ask for one. To do that, our email provider receives your email
            address and the content of those emails.
          </p>

          <p>
            <strong>Messages to us.</strong> If you write to {SUPPORT_EMAIL}, the message is
            forwarded to our team inbox (a Gmail account) and we keep it as long as we need to
            answer you and keep a record.
          </p>

          <p>
            <strong>Flagged wallets.</strong> If a wallet's public transaction history matches a
            known scam behaviour pattern, we may record that wallet address and the public
            on-chain evidence so a person can review it. This is not linked to you, your account
            or your IP address, and it can happen when anyone, logged in or not, checks that
            wallet.
          </p>
        </LegalSection>

        <LegalSection title="3. Cookies and tracking">
          <p>
            We use <strong>one cookie</strong>, and only if you log in or register: a login
            cookie called <code>skunkscan_session</code>.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>It is set by our API at api.skunkscan.net and is needed to keep you logged in.</li>
            <li>
              It is <strong>HttpOnly</strong> (scripts on the page cannot read it),{" "}
              <strong>Secure</strong> (only sent over HTTPS) and <strong>SameSite=Lax</strong>{" "}
              (not sent with most requests that other websites start).
            </li>
            <li>
              It lasts up to 30 days and is renewed if you are still using the site as it nears
              its end. It is removed when you log out, reset your password or delete your account.
            </li>
          </ul>
          <p>
            We do not use analytics, advertising or tracking cookies or scripts, and the website
            does not store anything else in your browser. Because the login cookie is strictly
            necessary for the login you ask for, we do not show a cookie banner.
          </p>
        </LegalSection>

        <LegalSection title="4. Who else handles your data">
          <p>We use these companies to run SkunkScan. We do not sell your personal data.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Railway</strong> - hosts the website, the API and the database. The database
              and the API run in Railway's EU West region (Amsterdam). Railway may also keep
              technical request logs (such as IP address, time and page).
            </li>
            <li>
              <strong>Cloudflare</strong> - holds our domain name (DNS) and forwards email sent to{" "}
              {SUPPORT_EMAIL}. Website and API traffic does not pass through Cloudflare.
            </li>
            <li>
              <strong>Resend</strong> - sends our account emails. It receives your email address
              and the email content (which includes the verification or reset link).
            </li>
            <li>
              <strong>Blockchair</strong> - supplies Bitcoin blockchain data and the Bitcoin
              price. It receives the wallet address or extended key you check and our server's
              network address - never your email address or any account detail.
            </li>
            <li>
              <strong>Google (Gmail)</strong> - receives the messages you send to {SUPPORT_EMAIL},
              because they are forwarded to our Gmail inbox.
            </li>
          </ul>
          <p>
            Separately, our server downloads the public US OFAC sanctions list from GitHub every
            12 hours. No personal data is sent in that request. These companies have their own
            privacy practices, which we don't control.
          </p>
        </LegalSection>

        <LegalSection title="5. How long we keep it" needsReview>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Account data</strong> (email, password hash): until you delete your
              account.
            </li>
            <li>
              <strong>Saved searches:</strong> until you delete your account. They can't be
              removed one by one yet; deleting the account removes all of them.
            </li>
            <li>
              <strong>Login sessions:</strong> valid for up to 30 days (renewed while you keep
              using the site); ended at logout, password reset or account deletion.
            </li>
            <li>
              <strong>Email-link tokens:</strong> a verification link works for 24 hours and a
              reset link for 1 hour; all of them are deleted with your account.
            </li>
            <li>
              <strong>Abuse-limit counters</strong> (including your IP address): in memory for up
              to 24 hours for the daily wallet-check limits (up to 15 minutes for the login and
              sign-up limits).
            </li>
            <li>
              <strong>Recent check results:</strong> cached in memory for up to 10 minutes, keyed
              only on the wallet address and not linked to you.
            </li>
            <li>
              <strong>Flagged wallets:</strong> [LEGAL REVIEW: retention period to be decided].
            </li>
            <li>
              <strong>Messages to {SUPPORT_EMAIL}:</strong> as long as needed to respond and keep
              a record [LEGAL REVIEW: period to be decided].
            </li>
          </ul>
          <p>
            Expired login sessions and expired email links (verification and password-reset) are
            deleted automatically by a clean-up that runs about every 6 hours while our server is
            running.
          </p>
          <p>When you delete your account we remove it from our live database straight away.</p>
        </LegalSection>

        <LegalSection title="6. Deleting your account and your rights" needsReview>
          <p>
            <strong>Delete it yourself.</strong> Log in, open <em>Account</em>, choose{" "}
            <em>Delete account</em> and confirm with your password. This permanently deletes your
            account, your login sessions, any pending email links and your saved searches, and
            logs you out. It cannot be undone. Deleting your account does not reach records held
            outside our database - email delivery logs at our email provider, our own server's
            email logs, and messages you sent to {SUPPORT_EMAIL} - which follow their own
            retention.
          </p>
          <p>
            <strong>Everything else.</strong> You can ask us for a copy of your data, to correct
            it (for example to change your email address, which you can't do yourself yet), to
            restrict or object to how we use it, or to move it elsewhere. Email {SUPPORT_EMAIL} -
            we will answer within the time the law requires [LEGAL REVIEW]. You can also complain
            to your data protection authority [LEGAL REVIEW: name the authority].
          </p>
        </LegalSection>

        <LegalSection title="7. Where your data is processed" needsReview>
          <p>
            Our database and API run in the EU (Amsterdam). Some of the companies in section 4
            may process data outside the EU/EEA. Where they do, we rely on [LEGAL REVIEW:
            transfer mechanism, for example standard contractual clauses].
          </p>
        </LegalSection>

        <LegalSection title="8. Why we may use your data (legal bases)" needsReview>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Running your account and sending its emails: to provide the service you asked for.
            </li>
            <li>
              Checking a wallet, limiting abuse, keeping the service secure and reviewing flagged
              wallets: our legitimate interest in running a safe service.
            </li>
            <li>
              Keeping records and answering your messages: our legitimate interest and legal
              duties.
            </li>
          </ul>
          <p className="text-ink-400">[LEGAL REVIEW: confirm the legal basis for each purpose.]</p>
        </LegalSection>

        <LegalSection title="9. Server and hosting logs" needsReview>
          <p className="text-ink-400">
            Our own server logs the recipient address and subject line of the account emails it
            sends, and any errors. Railway, our host, may record technical request data such as IP
            address and timestamp as part of normal operation. How long those logs are kept is set
            by Railway's plan and hasn't been confirmed yet [LEGAL REVIEW: confirm and state the
            period]. Deleting your account does not remove these logs, nor the email delivery
            logs at our email provider or messages you sent to {SUPPORT_EMAIL}; they follow their
            own retention.
          </p>
        </LegalSection>

        <LegalSection title="10. Security">
          <p>
            Passwords are stored only as one-way hashes. Login and email-link tokens are stored
            only as hashes. The site and API use HTTPS, and the login cookie is HttpOnly. No system
            is perfectly secure, and we cannot promise it will never be breached.
          </p>
        </LegalSection>

        <LegalSection title="11. Children's privacy">
          <p>
            SkunkScan is not directed at children, and doesn't knowingly collect data from
            children.
          </p>
        </LegalSection>

        <LegalSection title="12. Changes to this policy">
          <p>
            We will update this policy when the product changes - for example when paid plans
            launch. We will change the "Last updated" date above, and for material changes tell
            registered users by email where practical.
          </p>
        </LegalSection>

        <LegalSection title="13. Contact">
          <p>
            {COMPANY_NAME}, {COMPANY_ADDRESS}. Questions about this policy:{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-signal-green hover:text-signal-green-dark"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </LegalSection>
      </div>
    </section>
  );
}
