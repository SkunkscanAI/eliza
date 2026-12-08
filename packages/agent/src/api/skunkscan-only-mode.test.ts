import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isSkunkScanOnlyMode,
  isSkunkScanOnlyPathAllowed,
  SKUNKSCAN_ONLY_PATHS,
} from "./skunkscan-only-mode";

const mode = (value?: string) =>
  isSkunkScanOnlyMode({ SKUNKSCAN_ONLY_API: value });

describe("SkunkScan-only mode switch", () => {
  it("is off when unset or explicitly off", () => {
    for (const value of [undefined, "", " ", "0", "false", "OFF", " 0 "]) {
      expect(mode(value)).toBe(false);
    }
  });

  it("is on for 1 and for anything unrecognised", () => {
    for (const value of ["1", "true", "on", "yes", "ture", "2"]) {
      expect(mode(value)).toBe(true);
    }
  });
});

describe("SkunkScan-only paths", () => {
  it("allows the listed paths, with or without a query", () => {
    expect(isSkunkScanOnlyPathAllowed("/api/health")).toBe(true);
    expect(isSkunkScanOnlyPathAllowed("/api/skunkscan/ready?x=1")).toBe(true);
    expect(isSkunkScanOnlyPathAllowed("/api/skunkscan/auth/login")).toBe(true);
  });

  it("refuses everything else, including other spellings of allowed paths", () => {
    for (const url of [
      undefined,
      "",
      "/",
      "/ws",
      "/pair?token=x",
      "/v1/models",
      "/api",
      "/api/runtime",
      "/api/config",
      "/api/skunkscan",
      "/api/skunkscan/",
      "/api/skunkscan/unknown",
      "/api/health/",
      "/API/HEALTH",
      "/api/config/../health",
      "/api/skunkscan/auth/../../config",
      "/api/skunkscan%2Fready",
      "//api/health",
      "http://api.skunkscan.net/api/health",
    ]) {
      expect(isSkunkScanOnlyPathAllowed(url), String(url)).toBe(false);
    }
  });

  it("lists every path the SkunkScan route files handle", () => {
    const handled = new Set<string>();
    for (const file of [
      "skunkscan-routes.ts",
      "skunkscan-auth-routes.ts",
      "skunkscan-investigations-routes.ts",
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      const literals = source.matchAll(
        /pathname\s*[!=]==\s*"(\/api\/skunkscan\/[a-z/-]+)"/g,
      );
      for (const [, path] of literals) handled.add(path);
    }
    expect([...handled].sort()).toEqual(
      [...SKUNKSCAN_ONLY_PATHS].filter((p) => p !== "/api/health").sort(),
    );
  });
});
