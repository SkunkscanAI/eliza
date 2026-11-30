/**
 * SkunkScan's own transactional email service - plain SMTP via nodemailer or
 * SendGrid's HTTP API, driven entirely by env vars. Same two libraries as
 * @elizaos/cloud-shared's EmailService, deliberately reimplemented small here
 * rather than importing that package wholesale - see auth/schema.ts's header
 * comment and this milestone's own PR 1 investigation for why (cloud-shared is
 * built for Cloudflare Workers + a completely different database, and
 * importing it would drag in ~245 unrelated service modules).
 *
 * Env vars are SkunkScan-prefixed (SKUNKSCAN_SENDGRID_API_KEY, not
 * SENDGRID_API_KEY) deliberately, not just to avoid a naming collision -
 * SkunkScan is a separate product/identity from ElizaOS Cloud, and reusing
 * the same env var names could silently point SkunkScan's real user-facing
 * emails at the cloud product's SendGrid account/from-address (cloud-
 * shared's own hardcoded fallback is "noreply@elizacloud.ai" - visibly
 * wrong for this product) if the two ever ran with a shared environment.
 *
 * Provider choice (first match wins):
 *   1. SMTP, when SKUNKSCAN_SMTP_HOST, SKUNKSCAN_SMTP_PORT and
 *      SKUNKSCAN_SMTP_PASSWORD are all set. SKUNKSCAN_SMTP_USERNAME defaults
 *      to "apikey", which is SendGrid-specific - set it for any other
 *      provider (Resend uses "resend").
 *   2. SendGrid's HTTP API, when SKUNKSCAN_SENDGRID_API_KEY is set.
 *   3. Neither: sending is disabled and logged.
 * So leaving a SendGrid key in the environment is harmless once SMTP is
 * configured - SMTP simply wins.
 *
 * Sender identity: SKUNKSCAN_EMAIL_FROM (then SKUNKSCAN_SENDGRID_FROM_EMAIL,
 * then SKUNKSCAN_SMTP_FROM) overrides DEFAULT_FROM_EMAIL, and
 * SKUNKSCAN_EMAIL_REPLY_TO overrides DEFAULT_REPLY_TO. The From address must
 * be on a domain verified with the provider or sends are rejected.
 */
import sgMail from "@sendgrid/mail";
import nodemailer, { type Transporter } from "nodemailer";
import { logger } from "@elizaos/core";

export type SendEmailOptions = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

// Must be on a domain verified with the email provider (Resend: the domain
// verified in its dashboard; SendGrid: a verified domain or single sender) -
// an unverified From is rejected by the provider, which is how every send
// failed with 403 Forbidden before the earlier sender-address fix.
const DEFAULT_FROM_EMAIL = "noreply@skunkscan.net";
const DEFAULT_REPLY_TO = "support@skunkscan.net";

// SMTP over implicit TLS. Any other port (587, 2587, 25) starts plain and
// upgrades via STARTTLS, which nodemailer does itself when `secure` is false.
const SMTP_IMPLICIT_TLS_PORT = 465;

// Without these a bad host/firewall would hang the request that awaits send()
// (forgot-password) with nothing logged until the OS gives up.
const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 20_000;

const MAX_PROVIDER_BODY_LOG_CHARS = 500;

// Secrets this service holds, read at call time so a failure log can never
// echo them even if a provider error message happens to include one.
function configuredSecrets(): string[] {
  return [process.env.SKUNKSCAN_SMTP_PASSWORD, process.env.SKUNKSCAN_SENDGRID_API_KEY].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
}

function redactSecrets(text: string): string {
  return configuredSecrets().reduce(
    (redacted, secret) => redacted.split(secret).join("[REDACTED]"),
    text,
  );
}

type SendErrorDetails = {
  message: string;
  code?: string | number;
  responseCode?: number;
  command?: string;
  response?: string;
  providerBody?: string;
};

// Pulls the fields that actually explain a failure out of the two providers'
// error shapes: nodemailer errors carry code/responseCode/command/response
// (e.g. EAUTH, or "550 ... domain is not verified"); @sendgrid/mail errors
// carry the HTTP status in `code` and the API's reasons in response.body.
function describeSendError(error: unknown): SendErrorDetails {
  if (!(error instanceof Error)) {
    return { message: redactSecrets(String(error)) };
  }

  const fields = error as Error & {
    code?: string | number;
    responseCode?: number;
    command?: string;
    response?: unknown;
  };
  const details: SendErrorDetails = { message: redactSecrets(error.message) };

  if (fields.code !== undefined) details.code = fields.code;
  if (typeof fields.responseCode === "number") details.responseCode = fields.responseCode;
  if (typeof fields.command === "string") details.command = fields.command;

  if (typeof fields.response === "string") {
    details.response = redactSecrets(fields.response);
  } else if (fields.response && typeof fields.response === "object") {
    const body = (fields.response as { body?: unknown }).body;
    if (body !== undefined) {
      const serialized = typeof body === "string" ? body : JSON.stringify(body);
      details.providerBody = redactSecrets(serialized).slice(0, MAX_PROVIDER_BODY_LOG_CHARS);
    }
  }

  return details;
}

class SkunkScanEmailService {
  private initialized = false;
  private useSmtp = false;
  private fromEmail = DEFAULT_FROM_EMAIL;
  private replyTo = DEFAULT_REPLY_TO;
  private smtpTransporter: Transporter | null = null;

  private initialize(): void {
    if (this.initialized) return;

    this.fromEmail =
      process.env.SKUNKSCAN_EMAIL_FROM ||
      process.env.SKUNKSCAN_SENDGRID_FROM_EMAIL ||
      process.env.SKUNKSCAN_SMTP_FROM ||
      DEFAULT_FROM_EMAIL;
    this.replyTo = process.env.SKUNKSCAN_EMAIL_REPLY_TO || DEFAULT_REPLY_TO;

    if (
      process.env.SKUNKSCAN_SMTP_HOST &&
      process.env.SKUNKSCAN_SMTP_PORT &&
      process.env.SKUNKSCAN_SMTP_PASSWORD
    ) {
      const host = process.env.SKUNKSCAN_SMTP_HOST;
      const port = parseInt(process.env.SKUNKSCAN_SMTP_PORT, 10);
      const secure = port === SMTP_IMPLICIT_TLS_PORT;
      const user = process.env.SKUNKSCAN_SMTP_USERNAME || "apikey";

      this.smtpTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
        greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
        socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
        auth: {
          user,
          pass: process.env.SKUNKSCAN_SMTP_PASSWORD,
        },
      });
      this.useSmtp = true;
      this.initialized = true;
      // Never includes the password - host/port/user/addresses only.
      logger.info(
        { host, port, secure, user, from: this.fromEmail, replyTo: this.replyTo },
        "[SkunkscanEmail] Initialized with SMTP",
      );
      return;
    }

    const apiKey = process.env.SKUNKSCAN_SENDGRID_API_KEY;
    if (!apiKey) {
      logger.warn(
        "[SkunkscanEmail] No email configuration found (SKUNKSCAN_SMTP_HOST/PORT/PASSWORD or SKUNKSCAN_SENDGRID_API_KEY) - verification/reset emails will not be sent.",
      );
      this.initialized = false;
      return;
    }

    sgMail.setApiKey(apiKey);
    this.initialized = true;
    logger.info(
      { from: this.fromEmail, replyTo: this.replyTo },
      "[SkunkscanEmail] Initialized with SendGrid API",
    );
  }

  /**
   * Sends an email. Returns false (never throws) when no provider is
   * configured, or when the send itself fails - the caller decides how to
   * react (see auth-routes.ts's own doc comments on why register/forgot-
   * password never let this failure change what's returned to the client).
   */
  async send(options: SendEmailOptions): Promise<boolean> {
    this.initialize();

    if (!this.initialized) {
      return false;
    }

    const message = {
      from: this.fromEmail,
      replyTo: this.replyTo,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    };

    try {
      if (this.useSmtp && this.smtpTransporter) {
        await this.smtpTransporter.sendMail(message);
      } else {
        await sgMail.send(message);
      }

      logger.info(
        { to: options.to, subject: options.subject },
        "[SkunkscanEmail] Email sent",
      );
      return true;
    } catch (error) {
      logger.warn(
        {
          to: options.to,
          subject: options.subject,
          from: this.fromEmail,
          provider: this.useSmtp ? "smtp" : "sendgrid",
          ...describeSendError(error),
        },
        "[SkunkscanEmail] Email send failed",
      );
      return false;
    }
  }
}

export const skunkscanEmailService = new SkunkScanEmailService();
