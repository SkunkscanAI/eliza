import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkBurst,
  checkDaily,
  describeWait,
  resetVisitorLimits,
} from "./visitorLimits";

const anon = { ip: "203.0.113.5", userId: null };
const user = { ip: "203.0.113.9", userId: "user-1" };

beforeEach(() => resetVisitorLimits());
afterEach(() => {
  delete process.env.SKUNKSCAN_CHECKS_PER_DAY_ANON;
  delete process.env.SKUNKSCAN_CHECKS_PER_DAY_USER;
  delete process.env.SKUNKSCAN_CHECKS_PER_DAY_USER_PER_IP;
  delete process.env.SKUNKSCAN_CHECKS_PER_MINUTE;
});

describe("daily limit - anonymous", () => {
  it("allows 2 per day by default, then denies with the register nudge", () => {
    const now = Date.UTC(2026, 11, 1, 7, 30);
    expect(checkDaily(anon, now).allowed).toBe(true);
    expect(checkDaily(anon, now + 1000).allowed).toBe(true);

    const third = checkDaily(anon, now + 2000);
    expect(third.allowed).toBe(false);
    if (third.allowed) return;
    expect(third.kind).toBe("anonymous-daily");
    expect(third.message).toBe(
      "The free checks from your network are used up for today (2 per day). Create a free account to get 5 checks a day. They reset in about 24 hours (at 07:30 UTC).",
    );
    expect(third.action).toEqual({
      label: "Create a free account",
      href: "/register",
    });
    expect(third.resetsAt).toBe(new Date(now + 24 * 3600 * 1000).toISOString());
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("states the reset in hours rounded, and the real numbers from the settings", () => {
    process.env.SKUNKSCAN_CHECKS_PER_DAY_ANON = "1";
    process.env.SKUNKSCAN_CHECKS_PER_DAY_USER = "9";
    const start = Date.UTC(2026, 11, 1, 7, 30);
    expect(checkDaily(anon, start).allowed).toBe(true);
    // 17 hours later: 7 hours remain, resetting at 07:30.
    const later = checkDaily(anon, start + 17 * 3600 * 1000);
    expect(later.allowed).toBe(false);
    if (later.allowed) return;
    expect(later.message).toBe(
      "The free checks from your network are used up for today (1 per day). Create a free account to get 9 checks a day. They reset in about 7 hours (at 07:30 UTC).",
    );
  });

  it("starts a fresh window after 24 hours", () => {
    const now = Date.UTC(2026, 11, 1, 7, 30);
    checkDaily(anon, now);
    checkDaily(anon, now);
    expect(checkDaily(anon, now + 1000).allowed).toBe(false);
    expect(checkDaily(anon, now + 24 * 3600 * 1000 + 1).allowed).toBe(true);
  });

  it("counts addresses separately", () => {
    const now = Date.now();
    checkDaily(anon, now);
    checkDaily(anon, now);
    expect(checkDaily({ ip: "198.51.100.1", userId: null }, now).allowed).toBe(
      true,
    );
  });
});

describe("daily limit - signed in", () => {
  it("allows 5 per account per day with no register nudge", () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++)
      expect(checkDaily(user, now).allowed).toBe(true);
    const sixth = checkDaily(user, now);
    expect(sixth.allowed).toBe(false);
    if (sixth.allowed) return;
    expect(sixth.kind).toBe("account-daily");
    expect(sixth.message).toContain(
      "You've used your 5 checks for today (5 per day).",
    );
    expect(sixth.action).toBeUndefined();
  });

  it("a signed-in visitor is not held to the anonymous allowance", () => {
    const now = Date.now();
    for (let i = 0; i < 3; i++)
      expect(checkDaily(user, now).allowed).toBe(true);
  });

  it("caps many accounts behind one network at the per-network ceiling", () => {
    process.env.SKUNKSCAN_CHECKS_PER_DAY_USER = "5";
    process.env.SKUNKSCAN_CHECKS_PER_DAY_USER_PER_IP = "7";
    const now = Date.now();
    const shared = "192.0.2.77";
    let allowed = 0;
    for (let account = 0; account < 4; account++) {
      for (let i = 0; i < 3; i++) {
        if (checkDaily({ ip: shared, userId: `acct-${account}` }, now).allowed)
          allowed += 1;
      }
    }
    expect(allowed).toBe(7);

    const denied = checkDaily({ ip: shared, userId: "acct-9" }, now);
    expect(denied.allowed).toBe(false);
    if (denied.allowed) return;
    expect(denied.kind).toBe("network-daily");
    expect(denied.message).toContain(
      "Too many checks have come from your network today",
    );
  });

  it("a denied attempt does not use up the allowance", () => {
    process.env.SKUNKSCAN_CHECKS_PER_DAY_USER_PER_IP = "1";
    const now = Date.now();
    expect(checkDaily({ ip: "192.0.2.1", userId: "a" }, now).allowed).toBe(
      true,
    );
    expect(checkDaily({ ip: "192.0.2.1", userId: "b" }, now).allowed).toBe(
      false,
    );
    // b was refused by the network ceiling, so b's own account quota is intact.
    expect(checkDaily({ ip: "192.0.2.2", userId: "b" }, now).allowed).toBe(
      true,
    );
  });
});

describe("burst limit", () => {
  it("allows 5 per minute then denies with seconds to wait", () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++)
      expect(checkBurst(anon, now).allowed).toBe(true);
    const sixth = checkBurst(anon, now + 20_000);
    expect(sixth.allowed).toBe(false);
    if (sixth.allowed) return;
    expect(sixth.kind).toBe("burst");
    expect(sixth.message).toBe(
      "That's a lot of checks in a minute (5 per minute). Please try again in 40 seconds.",
    );
    expect(checkBurst(anon, now + 60_001).allowed).toBe(true);
  });

  it("is keyed on the account when signed in", () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++) checkBurst(user, now);
    expect(checkBurst(user, now).allowed).toBe(false);
    // Same address, anonymous: separate counter.
    expect(checkBurst({ ip: user.ip, userId: null }, now).allowed).toBe(true);
  });
});

describe("describeWait", () => {
  it("uses seconds, minutes, then hours", () => {
    expect(describeWait(40)).toBe("40 seconds");
    expect(describeWait(600)).toBe("about 10 minutes");
    expect(describeWait(6 * 3600 + 1200)).toBe("about 6 hours");
    expect(describeWait(7 * 3600 - 600)).toBe("about 7 hours");
    expect(describeWait(7 * 3600)).toBe("about 7 hours");
  });
});
