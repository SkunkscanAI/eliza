/**
 * Sends EXACTLY ONE test Blockchair-budget alert email, with "[TEST]" in the
 * subject, to SKUNKSCAN_ALERT_EMAIL_TO (default support@skunkscan.net), using
 * the same email service and template as the real alerts. It does not touch
 * the database or the budget counters.
 *
 * It needs the production email settings (SKUNKSCAN_RESEND_API_KEY), so run it
 * where those exist, e.g. from the Railway service shell:
 *
 *   bun run scripts/send-test-budget-alert.ts --confirm
 *
 * Without --confirm it only prints what it would send.
 */
import {
  buildBudgetAlertEmail,
  utcDay,
} from "../src/skunkscan/abuse/blockchairBudget";
import { getAbuseConfig } from "../src/skunkscan/abuse/config";
import { skunkscanEmailService } from "../src/skunkscan/email/service";

const config = getAbuseConfig();
const email = buildBudgetAlertEmail({
  percent: 25,
  units: Math.round(config.blockchairDailyBudget * 0.25 * 10) / 10,
  budget: config.blockchairDailyBudget,
  day: utcDay(),
  subjectPrefix: "[TEST] ",
});

console.log(
  `To: ${config.alertEmailTo}\nSubject: ${email.subject}\n\n${email.text}\n`,
);

if (!process.argv.includes("--confirm")) {
  console.log("Dry run only. Add --confirm to send this one email.");
  process.exit(0);
}

const sent = await skunkscanEmailService.send({
  to: config.alertEmailTo,
  subject: email.subject,
  html: email.html,
  text: email.text,
});
console.log(
  sent
    ? "Sent."
    : "NOT sent - check the email settings and the log output above.",
);
process.exit(sent ? 0 : 1);
