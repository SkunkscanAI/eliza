// The backend answers HTTP 429 (a visitor limit) and 503 (the service's daily
// data budget is used up) with a JSON body that is NOT a trust card or a
// report: { error, message, retryAfterSeconds, resetsAt, action? }. Every
// caller must look for that BEFORE treating the body as a card/report, or
// rendering the wrong shape blanks the page.

export type LimitNotice = {
  kind: "rate_limited" | "service_busy";
  message: string;
  retryAfterSeconds: number | null;
  resetsAt: string | null;
  action: { label: string; href: string } | null;
};

const FALLBACK_MESSAGE: Record<LimitNotice["kind"], string> = {
  rate_limited: "You've reached the limit for now. Please try again later.",
  service_busy: "SkunkScan is very busy right now. Please try again tomorrow.",
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

/** Returns a notice for a 429/503 response, or null for any other status. */
export async function readLimitNotice(
  response: Response,
): Promise<LimitNotice | null> {
  if (response.status !== 429 && response.status !== 503) return null;

  const kind: LimitNotice["kind"] =
    response.status === 429 ? "rate_limited" : "service_busy";

  let body: Record<string, unknown> = {};
  try {
    body = asRecord(await response.json());
  } catch {
    // A proxy error page or empty body: use the fallback message below.
  }

  const action = asRecord(body.action);
  return {
    kind,
    message:
      typeof body.message === "string" && body.message.trim()
        ? body.message
        : FALLBACK_MESSAGE[kind],
    retryAfterSeconds:
      typeof body.retryAfterSeconds === "number"
        ? body.retryAfterSeconds
        : null,
    resetsAt: typeof body.resetsAt === "string" ? body.resetsAt : null,
    action:
      typeof action.label === "string" && typeof action.href === "string"
        ? { label: action.label, href: action.href }
        : null,
  };
}
