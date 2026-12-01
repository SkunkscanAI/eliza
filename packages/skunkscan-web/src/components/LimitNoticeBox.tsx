import { Link } from "react-router-dom";
import type { LimitNotice } from "../lib/limitNotice";
import { Button } from "./ui/button";

// Display-only: the wording and the reset time come from the server. The only
// thing formatted here is the reset moment, in the visitor's own time zone,
// and only when it is far enough away to be worth showing.
function localResetLine(notice: LimitNotice): string | null {
  if (!notice.resetsAt || (notice.retryAfterSeconds ?? 0) < 120) return null;
  const date = new Date(notice.resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  return `That is ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} in your time zone.`;
}

export function LimitNoticeBox({ notice }: { notice: LimitNotice }) {
  const localLine = localResetLine(notice);

  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border-2 border-signal-yellow/60 bg-signal-yellow/10 p-4 text-left sm:p-5"
    >
      <p className="text-base font-semibold text-ink-50">
        {notice.kind === "service_busy"
          ? "SkunkScan is busy"
          : "Check limit reached"}
      </p>
      <p className="mt-1 text-sm text-ink-100">{notice.message}</p>
      {localLine && <p className="mt-1 text-xs text-ink-400">{localLine}</p>}
      {notice.action && (
        <Button asChild size="default" className="mt-3">
          <Link to={notice.action.href}>{notice.action.label}</Link>
        </Button>
      )}
    </div>
  );
}
