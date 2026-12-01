import { describe, expect, it } from "vitest";
import {
  buildSessionClearCookie,
  buildSessionCookie,
  readSessionTokenFromCookieHeader,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "./session";

function attributes(cookie: string): string[] {
  return cookie.split("; ").slice(1);
}

describe("session cookie attributes", () => {
  it("is HttpOnly, Secure, SameSite=Lax, Path=/ and host-only (no Domain)", () => {
    const cookie = buildSessionCookie("abc123");

    expect(cookie.startsWith(`${SESSION_COOKIE_NAME}=abc123; `)).toBe(true);
    const attrs = attributes(cookie);
    expect(attrs).toContain("HttpOnly");
    expect(attrs).toContain("Secure");
    expect(attrs).toContain("SameSite=Lax");
    expect(attrs).toContain("Path=/");
    expect(attrs).toContain(`Max-Age=${Math.floor(SESSION_DURATION_MS / 1000)}`);
    expect(attrs.some((attr) => /^domain=/i.test(attr))).toBe(false);
    expect(attrs.some((attr) => /^SameSite=None$/i.test(attr))).toBe(false);
  });

  it("clear cookie carries the same flags with an immediate expiry", () => {
    const cookie = buildSessionClearCookie();

    expect(cookie.startsWith(`${SESSION_COOKIE_NAME}=; `)).toBe(true);
    const attrs = attributes(cookie);
    expect(attrs).toContain("HttpOnly");
    expect(attrs).toContain("Secure");
    expect(attrs).toContain("SameSite=Lax");
    expect(attrs).toContain("Path=/");
    expect(attrs).toContain("Max-Age=0");
    expect(attrs.some((attr) => /^domain=/i.test(attr))).toBe(false);
  });

  it("reads the token back from a Cookie request header", () => {
    expect(readSessionTokenFromCookieHeader(`other=1; ${SESSION_COOKIE_NAME}=tok=en; x=2`)).toBe(
      "tok=en",
    );
    expect(readSessionTokenFromCookieHeader("other=1")).toBeNull();
    expect(readSessionTokenFromCookieHeader(undefined)).toBeNull();
  });
});
