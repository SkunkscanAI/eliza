/**
 * The address to rate-limit a request by.
 *
 * Behind Railway (or any reverse proxy) `req.socket.remoteAddress` is the
 * proxy's address, not the visitor's - so keying a limiter on it means every
 * visitor shares one key, or, when the proxy rotates source addresses, no
 * request ever shares a key with another (confirmed in production: 15
 * forgot-password requests from one client were never limited). The real client
 * address arrives in headers the proxy adds. Railway documents X-Real-IP for
 * this.
 *
 * Trust rule: forwarded headers are believed only when the TCP peer is itself
 * a private/loopback address - i.e. the proxy hop. A client that reaches the
 * app directly from a public address can't spoof its way into someone else's
 * bucket. SKUNKSCAN_TRUST_PROXY_HEADERS overrides the auto-detection:
 * "1"/"true" always trusts the headers, "0"/"false" never does.
 *
 * Header order: X-Real-IP, then the RIGHT-most X-Forwarded-For entry (the one
 * the trusted proxy appended; everything to its left is client-supplied and
 * spoofable). A value that isn't a valid IP is ignored.
 */
import { isIP } from "node:net";
import type http from "node:http";

const TRUST_ENV_KEY = "SKUNKSCAN_TRUST_PROXY_HEADERS";

function stripIpv4Mapping(address: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  return mapped ? mapped[1] : address;
}

export function isPrivateOrLoopbackAddress(rawAddress: string): boolean {
  const address = stripIpv4Mapping(rawAddress.trim().toLowerCase());

  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }

  if (isIP(address) === 6) {
    if (address === "::1") return true;
    const firstHextet = parseInt(address.split(":")[0] || "0", 16);
    return (
      (firstHextet & 0xfe00) === 0xfc00 || // fc00::/7 unique local (Railway's private network)
      (firstHextet & 0xffc0) === 0xfe80 // fe80::/10 link-local
    );
  }

  return false;
}

function shouldTrustForwardedHeaders(peerAddress: string): boolean {
  const setting = process.env[TRUST_ENV_KEY]?.trim().toLowerCase();
  if (setting === "1" || setting === "true") return true;
  if (setting === "0" || setting === "false") return false;
  return isPrivateOrLoopbackAddress(peerAddress);
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(",") : value;
}

function validIpOrNull(candidate: string | undefined): string | null {
  const trimmed = candidate?.trim();
  if (!trimmed || isIP(trimmed) === 0) return null;
  return stripIpv4Mapping(trimmed);
}

export function resolveClientAddress(req: http.IncomingMessage): string {
  const peer = stripIpv4Mapping(req.socket?.remoteAddress ?? "") || "unknown";

  if (!shouldTrustForwardedHeaders(peer)) return peer;

  const realIp = validIpOrNull(headerValue(req.headers["x-real-ip"]));
  if (realIp) return realIp;

  const forwardedEntries = headerValue(req.headers["x-forwarded-for"])?.split(",") ?? [];
  const lastForwarded = validIpOrNull(forwardedEntries[forwardedEntries.length - 1]);
  if (lastForwarded) return lastForwarded;

  return peer;
}
