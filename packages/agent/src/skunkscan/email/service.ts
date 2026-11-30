/**
 * SkunkScan's own transactional email service - Resend's HTTPS API, plain SMTP
 * via nodemailer, or SendGrid's HTTP API, driven entirely by env vars. The
 * SMTP and SendGrid paths use the same two libraries as @elizaos/cloud-
 * shared's EmailService, deliberately reimplemented small here rather than
 * importing that package wholesale - see auth/schema.ts's header comment and
 * this milestone's own PR 1 investigation for why (cloud-shared is built for
 * Cloudflare Workers + a completely different database, and importing it
 * would drag in ~245 unrelated service modules).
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
 *   1. Resend HTTPS API, when SKUNKSCAN_RESEND_API_KEY is set. Preferred
 *      because Railway's Hobby plan blocks outbound SMTP (ports 25/465/587) -
 *      SMTP sends there just time out (ETIMEDOUT, command CONN) - while an
 *      HTTPS call on 443 is allowed. No new dependency: plain fetch.
 *   2. SMTP, when SKUNKSCAN_SMTP_HOST, SKUNKSCAN_SMTP_PORT and
 *      SKUNKSCAN_SMTP_PASSWORD are all set. SKUNKSCAN_SMTP_USERNAME defaults
 *      to "apikey", which is SendGrid-specific - set it for any other
 *      provider (Resend's SMTP uses "resend").
 *   3. SendGrid's HTTP API, when SKUNKSCAN_SENDGRID_API_KEY is set.
 *   4. None: sending is disabled and logged.
 * Leftover variables for a lower-priority provider are harmless - the
 * higher-priority one simply wins.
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

const DEFAULT_RESEND_API_URL = "https://api.resend.com/emails";

// How long a Resend call may take. forgot-password awaits send(), so without
// a ceiling a slow/blackholed connection would hang that request.
const RESEND_REQUEST_TIMEOUT_MS = 10_000;

// SMTP over implicit TLS. Any other port (587, 2587, 25) starts plain and
// upgrades via STARTTLS, which nodemailer does itself when `secure` is false.
const SMTP_IMPLICIT_TLS_PORT = 465;

// Without these a bad host/firewall would hang the request that awaits send()
// (forgot-password) with nothing logged until the OS gives up.
const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 20_000;

const MAX_PROVIDER_BODY_LOG_CHARS = 500;

type EmailProvider = "resend" | "smtp" | "sendgrid";

// A non-2xx answer from Resend. Resend's error body looks like
// {"statusCode":403,"name":"validation_error","message":"..."}.
class ResendApiError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly providerErrorName: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "ResendApiError";
  }
}

// Secrets this service holds, read at call time so a failure log can never
// echo them even if a provider error message happens to include one.
function configuredSecrets(): string[] {
  return [
    process.env.SKUNKSCAN_RESEND_API_KEY,
    process.env.SKUNKSCAN_SMTP_PASSWORD,
    process.env.SKUNKSCAN_SENDGRID_API_KEY,
  ].filter((value): value is string => typeof value === "string" && value.length > 0);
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
  httpStatus?: number;
  providerError?: string;
  cause?: string;
};

// Pulls the fields that actually explain a failure out of each provider's
// error shape: nodemailer errors carry code/responseCode/command/response
// (e.g. EAUTH, or "550 ... domain is not verified"); @sendgrid/mail errors
// carry the HTTP status in `code` and the API's reasons in response.body;
// ResendApiError carries the HTTP status and Resend's error name/message; a
// failed fetch() carries the real reason (ECONNREFUSED, ...) on `cause`.
function describeSendError(error: unknown): SendErrorDetails {
  if (!(error instanceof Error)) {
    return { message: redactSecrets(String(error)) };
  }

  const fields = error as Error & {
    code?: string | number;
    responseCode?: number;
    command?: string;
    response?: unknown;
    cause?: unknown;
  };
  const details: SendErrorDetails = { message: redactSecrets(error.message) };

  if (error instanceof ResendApiError) {
    details.httpStatus = error.httpStatus;
    if (error.providerErrorName) details.providerError = error.providerErrorName;
  }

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

  if (fields.cause instanceof Error) {
    const causeCode = (fields.cause as Error & { code?: string }).code;
    details.cause = redactSecrets(
      causeCode ? `${causeCode}: ${fields.cause.message}` : fields.cause.message,
    );
  }

  return details;
}

// Sends one email through Resend's HTTPS API. Throws on any failure (timeout,
// network error, non-2xx) - send() below turns that into a logged `false`.
async function sendViaResend(
  apiKey: string,
  message: { from: string; replyTo: string; to: string; subject: string; text: string; html: string },
): Promise<string | undefined> {
  const url = process.env.SKUNKSCAN_RESEND_API_URL || DEFAULT_RESEND_API_URL;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "skunkscan-email/1.0",
      },
      body: JSON.stringify({
        from: message.from,
        to: [message.to],
        reply_to: message.replyTo,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: AbortSignal.timeout(RESEND_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(`Resend API request timed out after ${RESEND_REQUEST_TIMEOUT_MS}ms`, {
        cause: error,
      });
    }
    throw error;
  }

  const rawBody = await response.text();
  let parsed: { id?: unknown; name?: unknown; message?: unknown } = {};
  try {
    parsed = JSON.parse(rawBody) as typeof parsed;
  } catch {
    // Non-JSON body (e.g. an HTML error page from a proxy) - falls through to
    // the truncated raw text below.
  }

  if (!response.ok) {
    const providerMessage =
      typeof parsed.message === "string"
        ? parsed.message
        : rawBody.slice(0, MAX_PROVIDER_BODY_LOG_CHARS) || "no response body";
    throw new ResendApiError(
      response.status,
      typeof parsed.name === "string" ? parsed.name : undefined,
      `Resend API returned HTTP ${response.status}: ${providerMessage}`,
    );
  }

  return typeof parsed.id === "string" ? parsed.id : undefined;
}

class SkunkScanEmailService {
  private initialized = false;
  private provider: EmailProvider | null = null;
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

    if (process.env.SKUNKSCAN_RESEND_API_KEY) {
      this.provider = "resend";
      this.initialized = true;
      // Never includes the key.
      logger.info(
        { from: this.fromEmail, replyTo: this.replyTo },
        "[SkunkscanEmail] Initialized with Resend API",
      );
      return;
    }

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
      this.provider = "smtp";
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
        "[SkunkscanEmail] No email configuration found (SKUNKSCAN_RESEND_API_KEY, SKUNKSCAN_SMTP_HOST/PORT/PASSWORD, or SKUNKSCAN_SENDGRID_API_KEY) - verification/reset emails will not be sent.",
      );
      this.initialized = false;
      return;
    }

    sgMail.setApiKey(apiKey);
    this.provider = "sendgrid";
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

    if (!this.initialized || !this.provider) {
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
      let messageId: string | undefined;

      if (this.provider === "resend") {
        messageId = await sendViaResend(process.env.SKUNKSCAN_RESEND_API_KEY ?? "", message);
      } else if (this.provider === "smtp" && this.smtpTransporter) {
        await this.smtpTransporter.sendMail(message);
      } else {
        await sgMail.send(message);
      }

      logger.info(
        { to: options.to, subject: options.subject, provider: this.provider, messageId },
        "[SkunkscanEmail] Email sent",
      );
      return true;
    } catch (error) {
      logger.warn(
        {
          to: options.to,
          subject: options.subject,
          from: this.fromEmail,
          provider: this.provider,
          ...describeSendError(error),
        },
        "[SkunkscanEmail] Email send failed",
      );
      return false;
    }
  }
}

export const skunkscanEmailService = new SkunkScanEmailService();
