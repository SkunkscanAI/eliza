import { describe, expect, it } from "vitest";
import { shouldSaveToHistory } from "./historyPolicy";

// BIP32 test-vector extended public keys (public, from the spec).
const XPUB =
  "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8";

describe("shouldSaveToHistory", () => {
  it("never saves Bitcoin extended public keys (xpub/ypub/zpub), even with surrounding whitespace", () => {
    expect(shouldSaveToHistory("bitcoin", XPUB)).toBe(false);
    expect(shouldSaveToHistory("bitcoin", `  ${XPUB}  `)).toBe(false);
    expect(shouldSaveToHistory("bitcoin", `ypub${XPUB.slice(4)}`)).toBe(false);
    expect(shouldSaveToHistory("bitcoin", `zpub${XPUB.slice(4)}`)).toBe(false);
  });

  it("still saves ordinary Bitcoin addresses of every format", () => {
    expect(shouldSaveToHistory("bitcoin", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe(true);
    expect(shouldSaveToHistory("bitcoin", "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")).toBe(true);
    expect(shouldSaveToHistory("bitcoin", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq")).toBe(true);
  });

  it("only applies the extended-key rule to Bitcoin", () => {
    expect(shouldSaveToHistory("ethereum", XPUB)).toBe(true);
  });
});
