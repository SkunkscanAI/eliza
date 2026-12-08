/**
 * SkunkScan-only mode: the public backend serves SkunkScan and nothing else.
 *
 * When SKUNKSCAN_ONLY_API is on, every HTTP path not listed below answers 404
 * and every WebSocket upgrade is refused - before authentication, so a valid
 * ELIZA_API_TOKEN opens nothing more. The listed paths then go through the
 * normal pipeline unchanged (Host check, CORS, token gate, route handlers).
 *
 * The backend image turns it on (packages/agent/Dockerfile). Setting the
 * variable to 0 turns it off. Unset means off, so local development and the
 * dashboard are unaffected.
 */

export const SKUNKSCAN_ONLY_ENV = "SKUNKSCAN_ONLY_API";

/**
 * Exact paths, not a prefix. A new SkunkScan route must be added here (a test
 * fails until it is) as well as being checked against the token gate.
 */
export const SKUNKSCAN_ONLY_PATHS: ReadonlySet<string> = new Set([
  "/api/health",
  "/api/skunkscan/ready",
  "/api/skunkscan/plugins",
  "/api/skunkscan/trust-check",
  "/api/skunkscan/wallet",
  "/api/skunkscan/investigations",
  "/api/skunkscan/auth/register",
  "/api/skunkscan/auth/login",
  "/api/skunkscan/auth/logout",
  "/api/skunkscan/auth/me",
  "/api/skunkscan/auth/verify-email",
  "/api/skunkscan/auth/forgot-password",
  "/api/skunkscan/auth/reset-password",
  "/api/skunkscan/auth/delete-account",
]);

/**
 * Unset, empty, 0, false and off mean off. Anything else means on, so a typo in
 * a deployment variable cannot silently open the full API.
 */
export function isSkunkScanOnlyMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const value = env[SKUNKSCAN_ONLY_ENV]?.trim().toLowerCase() ?? "";
  return !["", "0", "false", "off"].includes(value);
}

/**
 * Compares the path exactly as the client sent it (minus the query), not a
 * normalised one: spellings with dot segments or encoded characters are
 * refused, so no handler further down can read a request differently from this
 * check.
 */
export function isSkunkScanOnlyPathAllowed(
  rawUrl: string | undefined,
): boolean {
  const path = (rawUrl ?? "").split("?", 1)[0];
  return SKUNKSCAN_ONLY_PATHS.has(path);
}
