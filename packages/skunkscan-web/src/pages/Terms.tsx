import { LegalSection } from "../components/legal/LegalSection";

const LAST_UPDATED = "2 December 2026";

// An individual trading under the product name - not a registered company.
const OPERATOR = "Giorgos Christou, trading as SkunkScan, Aggaiou 3, 4154 Limassol, Cyprus";
const SUPPORT_EMAIL = "support@skunkscan.net";

export function Terms() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Terms of Service</h1>
      <p className="mt-2 text-sm text-ink-400">Last updated: {LAST_UPDATED}</p>

      <p className="mt-6 text-sm text-ink-200">
        SkunkScan is in beta and free to use. These pages will be updated when paid plans launch.
      </p>

      <div className="mt-8">
        <LegalSection title="1. Acceptance of these terms">
          <p>
            These terms are between you and {OPERATOR} ("SkunkScan", "we").
            By using SkunkScan (the website, the free Trust Check tool, an account, and any paid
            investigation features), you agree to them. If you don't agree, please don't use the
            service.
          </p>
        </LegalSection>

        <LegalSection title="2. What SkunkScan is">
          <p>
            SkunkScan is a wallet risk-check tool. You paste a public Bitcoin wallet address, and
            SkunkScan analyzes real on-chain data to return a risk summary - a free Trust Check
            (green/yellow/red plus reasons), and a more detailed full investigation report.
          </p>
          <p>
            You don't need an account, a connected wallet or any personal information to use the
            free Trust Check or the full report. An account is optional: it adds a saved history of the wallets whose full report you opened while logged in (see our Privacy Policy for exactly what
            is stored).
          </p>
        </LegalSection>

        <LegalSection title="3. Not financial or legal advice">
          <p>
            SkunkScan provides evidence-based analysis of public blockchain data. It is not
            financial advice, investment advice, or legal advice, and it does not establish the
            identity, intent, or legality of any wallet's owner or activity. A "low risk" result
            is not a guarantee of safety - it means no evidence of risk was found in what
            SkunkScan was able to check. Always use your own judgment before sending or receiving
            funds.
          </p>
          <p>
            SkunkScan's operator has also created a separate cryptocurrency token called SKSCAN. The
            token is not part of the SkunkScan service: it gives no access, discounts or other
            benefits here, and nothing on this site is a recommendation to buy, hold or sell it.
          </p>
        </LegalSection>

        <LegalSection title="4. Accuracy and limitations">
          <p>
            SkunkScan's analysis is only as complete as the data it can retrieve from third-party
            blockchain data providers at the time of the check, and coverage genuinely differs by
            feature - see{" "}
            <a href="/how-it-works" className="text-signal-green hover:text-signal-green-dark">
              How It Works
            </a>{" "}
            for the specific, real limitations of Bitcoin coverage. SkunkScan does not
            guarantee the completeness, accuracy, or timeliness of any result, and results can
            change as on-chain activity changes or as SkunkScan's data providers update their own
            information.
          </p>
        </LegalSection>

        <LegalSection title="5. Free and paid tiers">
          <p>
            The Trust Check (green/yellow/red verdict with reasons) is free, with no account
            required, and is intended to stay free, but we may change this. To control costs and abuse, wallet checks (Trust Checks and full reports together) are limited: at present 2 a day from your network without an account and 5 a day with a free account, with further per-minute and service-wide limits. When the service-wide daily limit is reached, new checks pause until the next day. We may change these limits.
          </p>
          <p>
            SkunkScan has published two paid tiers - a one-off full investigation (€4.99 per
            wallet) and a monthly subscription (€19.99/month) - describing what they will include.
            As of this update, <strong>live payment processing is not yet implemented</strong>;
            no payment is currently being collected for these tiers. This section will be updated
            with real terms (billing, refunds, cancellation) once payment goes live.
          </p>
        </LegalSection>

        <LegalSection title="6. Your account">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              You must be at least 18 to create an account, and the email
              address you give must be one you control.
            </li>
            <li>
              Keep your password to yourself. You are responsible for what happens under your
              account. Tell us at {SUPPORT_EMAIL} if you think someone else has access to it.
            </li>
            <li>
              The free account includes a saved history of the most recent 100 wallets whose full report you opened while logged in (extended public keys are never saved). It is not a backup service: please keep your own record of anything
              important.
            </li>
            <li>
              You can delete your account at any time from the Account page; that permanently
              deletes it and the data stored with it, as described in the Privacy Policy.
            </li>
            <li>
              We may suspend or close an account, without a notice period, if it breaks these terms or is used to abuse the service, or as the service changes.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="7. Acceptable use">
          <p>You agree not to:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>overwhelm, disrupt or reverse-engineer the service;</li>
            <li>
              get around or try to get around its rate limits, login protections or other security
              measures;
            </li>
            <li>
              run bulk or automated checks (scripts, scrapers) without our written permission;
            </li>
            <li>try to access another person's account or data;</li>
            <li>
              use the email features (verification, password reset) to send email to addresses that
              aren't yours;
            </li>
            <li>
              present a SkunkScan result as an official finding about a person or business, or use
              it to harass, defame or unlawfully discriminate against anyone;
            </li>
            <li>use SkunkScan for anything unlawful.</li>
          </ul>
          <p>
            We may restrict or suspend access, or close an account, for abuse - including
            automatically, for example by temporarily blocking too many requests.
          </p>
        </LegalSection>

        <LegalSection title="8. Third-party providers">
          <p>
            SkunkScan retrieves Bitcoin on-chain data and the BTC market price from a third-party
            blockchain data provider, Blockchair, to produce its results. Only the wallet address or extended key you submit, and the IDs of public transactions looked up for it, are sent to Blockchair, from SkunkScan's server - your browser never contacts
            it directly. If you create an account, SkunkScan also uses Resend, a third-party email
            delivery service, to send account emails (verification and password reset); Resend
            receives your account's email address and the content of those emails, never a wallet
            address. SkunkScan is hosted on Railway. The Privacy Policy lists every company that
            handles data and what each one receives. SkunkScan does not control these providers'
            own accuracy, uptime, or data practices.
          </p>
        </LegalSection>

        <LegalSection title="9. Intellectual property">
          <p>
            The SkunkScan name, branding, and the site's content (excluding the underlying public
            blockchain data itself, which SkunkScan doesn't own) belong to {OPERATOR}.
          </p>
        </LegalSection>

        <LegalSection title="10. Disclaimers and limitation of liability">
          <p>
            SkunkScan is provided "as is" and "as available," without warranties of any kind,
            express or implied. We do not promise that the service will always be available or
            error-free, or that accounts and saved searches will never be lost. To the fullest
            extent permitted by law, SkunkScan and its operator will not be liable for any indirect,
            incidental, or consequential damages, or for any loss of funds, arising from use of or
            reliance on the service.
          </p>
        </LegalSection>

        <LegalSection title="11. Governing law and disputes">
          <p>
            These terms are governed by the law of Cyprus. If you are a consumer living in the EU,
            you keep any mandatory consumer rights of the country where you live, including the
            right to bring a claim in its courts.
          </p>
        </LegalSection>

        <LegalSection title="12. Changes to these terms">
          <p>
            We may update these terms as the product changes (for example, when paid plans
            launch). We will change the "Last updated" date above, and for material changes tell
            registered users by email where practical.
          </p>
        </LegalSection>

        <LegalSection title="13. Contact">
          <p>
            {OPERATOR}. Questions about these terms:{" "}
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
