import http from "node:http";
import { Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyCors,
  resolveCorsOrigin,
  resolveSkunkScanCorsOrigin,
} from "./server-helpers-auth.ts";

/**
 * /api/skunkscan/* gets a strict origin allowlist (it is called with cookies
 * from a separate frontend origin); every other path must keep the shared
 * resolveCorsOrigin() behaviour untouched.
 */

function makeReq(headers: http.IncomingHttpHeaders): http.IncomingMessage {
  const req = new http.IncomingMessage(new Socket());
  req.headers = { ...headers };
  return req;
}

function run(pathname: string, origin?: string, method = "GET") {
  const req = makeReq(origin ? { origin } : {});
  req.method = method;
  const res = new http.ServerResponse(req);
  const accepted = applyCors(req, res, pathname);
  return {
    accepted,
    allowOrigin: res.getHeader("Access-Control-Allow-Origin"),
    allowCredentials: res.getHeader("Access-Control-Allow-Credentials"),
    allowMethods: res.getHeader("Access-Control-Allow-Methods"),
  };
}

const ME = "/api/skunkscan/auth/me";
const INVESTIGATIONS = "/api/skunkscan/investigations";

afterEach(() => {
  delete process.env.SKUNKSCAN_ALLOW_LOCAL_ORIGINS;
});

describe("SkunkScan CORS allowlist", () => {
  it.each([
    "https://skunkscan.net",
    "https://www.skunkscan.net",
  ])("allows credentialed requests from %s", (origin) => {
    for (const path of [ME, INVESTIGATIONS]) {
      const result = run(path, origin);
      expect(result.accepted).toBe(true);
      expect(result.allowOrigin).toBe(origin);
      expect(result.allowCredentials).toBe("true");
    }
  });

  it("rejects any other origin with no CORS headers, on every skunkscan route", () => {
    for (const path of [ME, INVESTIGATIONS, "/api/skunkscan/trust-check"]) {
      const result = run(path, "https://evil.example");
      expect(result.accepted).toBe(false);
      expect(result.allowOrigin).toBeUndefined();
      expect(result.allowCredentials).toBeUndefined();
    }
  });

  it("no longer allows the old Railway frontend address (it now only redirects)", () => {
    const oldOrigin = "https://eliza-production.up.railway.app";
    for (const path of [ME, INVESTIGATIONS, "/api/skunkscan/trust-check"]) {
      for (const method of ["GET", "OPTIONS"]) {
        const result = run(path, oldOrigin, method);
        expect(result.accepted).toBe(false);
        expect(result.allowOrigin).toBeUndefined();
        expect(result.allowCredentials).toBeUndefined();
        expect(result.allowMethods).toBeUndefined();
      }
    }
    expect(resolveSkunkScanCorsOrigin(oldOrigin)).toBeNull();
  });

  it("rejects a preflight from a disallowed origin with no CORS headers", () => {
    const result = run(ME, "https://evil.example", "OPTIONS");
    expect(result.accepted).toBe(false);
    expect(result.allowOrigin).toBeUndefined();
    expect(result.allowCredentials).toBeUndefined();
    expect(result.allowMethods).toBeUndefined();
  });

  it("rejects look-alike origins", () => {
    for (const origin of [
      "http://skunkscan.net",
      "https://skunkscan.net.evil.example",
      "https://evilskunkscan.net",
      "https://skunkscan.net:8443",
      "null",
    ]) {
      expect(run(ME, origin).accepted).toBe(false);
    }
  });

  it("still serves requests with no Origin header (server-to-server, curl)", () => {
    for (const path of [ME, INVESTIGATIONS, "/api/skunkscan/wallet"]) {
      const result = run(path);
      expect(result.accepted).toBe(true);
      expect(result.allowOrigin).toBeUndefined();
      expect(result.allowCredentials).toBeUndefined();
    }
  });

  it("rejects localhost origins unless SKUNKSCAN_ALLOW_LOCAL_ORIGINS is set", () => {
    expect(run(ME, "http://localhost:4466").accepted).toBe(false);

    process.env.SKUNKSCAN_ALLOW_LOCAL_ORIGINS = "1";
    const result = run(ME, "http://localhost:4466");
    expect(result.accepted).toBe(true);
    expect(result.allowOrigin).toBe("http://localhost:4466");
    expect(result.allowCredentials).toBe("true");

    // The dev flag opens localhost only - not arbitrary origins.
    expect(run(ME, "https://evil.example").accepted).toBe(false);
  });

  it("resolveSkunkScanCorsOrigin returns null for a missing origin", () => {
    expect(resolveSkunkScanCorsOrigin(undefined)).toBeNull();
  });
});

describe("non-SkunkScan paths are unchanged", () => {
  it("uses resolveCorsOrigin() exactly as before", () => {
    for (const origin of [
      "https://skunkscan.net",
      "https://evil.example",
      "http://localhost:3000",
    ]) {
      for (const path of ["/api/status", "/api/health", "/api/skunkscanner"]) {
        const result = run(path, origin);
        const expected = resolveCorsOrigin(origin);
        expect(result.accepted).toBe(expected !== null);
        expect(result.allowOrigin ?? null).toBe(expected);
      }
    }
  });
});
