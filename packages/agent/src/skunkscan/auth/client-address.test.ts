import type http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { isPrivateOrLoopbackAddress, resolveClientAddress } from "./client-address";

function req(
  remoteAddress: string | undefined,
  headers: Record<string, string | string[]> = {},
): http.IncomingMessage {
  return { socket: { remoteAddress }, headers } as unknown as http.IncomingMessage;
}

afterEach(() => {
  delete process.env.SKUNKSCAN_TRUST_PROXY_HEADERS;
});

describe("resolveClientAddress", () => {
  it("uses the socket address when no forwarding headers are present", () => {
    expect(resolveClientAddress(req("203.0.113.9"))).toBe("203.0.113.9");
  });

  it("uses X-Real-IP when the peer is a private proxy hop", () => {
    expect(resolveClientAddress(req("100.64.0.5", { "x-real-ip": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
  });

  it("prefers X-Real-IP over X-Forwarded-For", () => {
    expect(
      resolveClientAddress(
        req("10.1.2.3", { "x-real-ip": "198.51.100.7", "x-forwarded-for": "192.0.2.1" }),
      ),
    ).toBe("198.51.100.7");
  });

  it("falls back to the RIGHT-most X-Forwarded-For entry, never the spoofable left ones", () => {
    expect(
      resolveClientAddress(req("10.1.2.3", { "x-forwarded-for": "6.6.6.6, 7.7.7.7, 198.51.100.7" })),
    ).toBe("198.51.100.7");
    expect(
      resolveClientAddress(req("10.1.2.3", { "x-forwarded-for": ["6.6.6.6", "198.51.100.8"] })),
    ).toBe("198.51.100.8");
  });

  it("ignores forwarding headers from a public peer (a direct, possibly spoofing client)", () => {
    expect(
      resolveClientAddress(
        req("203.0.113.9", { "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" }),
      ),
    ).toBe("203.0.113.9");
  });

  it("ignores an invalid header value and falls through", () => {
    expect(
      resolveClientAddress(
        req("10.0.0.1", { "x-real-ip": "not-an-ip", "x-forwarded-for": "198.51.100.7" }),
      ),
    ).toBe("198.51.100.7");
    expect(resolveClientAddress(req("10.0.0.1", { "x-real-ip": "<script>" }))).toBe("10.0.0.1");
  });

  it("supports IPv6 clients and normalises IPv4-mapped addresses", () => {
    expect(resolveClientAddress(req("fd12::1", { "x-real-ip": "2001:db8::5" }))).toBe("2001:db8::5");
    expect(resolveClientAddress(req("::ffff:10.0.0.9", { "x-real-ip": "::ffff:203.0.113.5" }))).toBe(
      "203.0.113.5",
    );
    expect(resolveClientAddress(req("::ffff:203.0.113.5"))).toBe("203.0.113.5");
  });

  it("returns 'unknown' when there is no socket address at all", () => {
    expect(resolveClientAddress(req(undefined))).toBe("unknown");
  });

  it("SKUNKSCAN_TRUST_PROXY_HEADERS=1 trusts the headers even from a public peer", () => {
    process.env.SKUNKSCAN_TRUST_PROXY_HEADERS = "1";
    expect(resolveClientAddress(req("203.0.113.9", { "x-real-ip": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
  });

  it("SKUNKSCAN_TRUST_PROXY_HEADERS=0 never trusts the headers", () => {
    process.env.SKUNKSCAN_TRUST_PROXY_HEADERS = "0";
    expect(resolveClientAddress(req("10.0.0.1", { "x-real-ip": "198.51.100.7" }))).toBe("10.0.0.1");
  });
});

describe("isPrivateOrLoopbackAddress", () => {
  it.each([
    "10.0.0.1",
    "127.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.1.1",
    "100.64.0.1",
    "100.127.255.255",
    "::1",
    "fd12:3456::1",
    "fc00::1",
    "fe80::1",
    "::ffff:10.1.1.1",
  ])("treats %s as the proxy hop", (address) => {
    expect(isPrivateOrLoopbackAddress(address)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "172.15.0.1",
    "172.32.0.1",
    "100.63.255.255",
    "100.128.0.1",
    "203.0.113.9",
    "2001:db8::1",
    "::ffff:8.8.8.8",
    "not-an-ip",
    "",
  ])("treats %s as a public/unknown address", (address) => {
    expect(isPrivateOrLoopbackAddress(address)).toBe(false);
  });
});
