/**
 * CI only: preloaded into a throwaway server (BUN_OPTIONS=--preload ...) so
 * that wallet checks run without a Blockchair key, credits or network. Never
 * used by the image's own start command. Blockchair and the sanctions list
 * download are answered by the test fixture; all other requests are untouched.
 */
const fixture =
  process.env.SKUNKSCAN_CI_FIXTURE ??
  "/app/packages/agent/src/skunkscan/__fixtures__/fakeBlockchair.ts";
const { createFakeBlockchair, UNLABELLED_SENDER } = await import(fixture);

// Must match ADDRESSES in skunkscan-only-check.py.
const addresses = [
  "1BoatSLRHtKNngkdXEeobR76b53LETtpyT",
  "1CounterpartyXXXXXXXXXXXXXXXUWLpVr",
  "1BitcoinEaterAddressDontSendf59kuE",
  "12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX",
  "1HLoD9E4SDFFPDiYfNYnkBLQ85Y51J3Zb1",
  "1FvzCLoTPGANNjWoUo6jUGuAG3wg1w4YjR",
  "15ubicBBWFnvoZLT7GiU2qxjRaKJPdkDMG",
  "1JfbZRwdDHKZmuiZgYArJZhcuuzuw2HuMu",
];

const fake = createFakeBlockchair(
  addresses.map((address) => ({
    address,
    total: 12,
    firstSenders: [UNLABELLED_SENDER],
  })),
);
const realFetch = globalThis.fetch;
const faked = new Set(["api.blockchair.com", "raw.githubusercontent.com"]);

globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = input instanceof Request ? input.url : String(input);
    return faked.has(new URL(url).hostname)
      ? fake.fetch(url)
      : realFetch(input, init);
  },
  realFetch,
);

console.log("[ci] Blockchair is faked in this server");
