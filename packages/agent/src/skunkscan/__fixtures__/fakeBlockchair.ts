/**
 * A stand-in for Blockchair (and the OFAC list download) used by tests: answers
 * the address dashboard (honouring limit and offset, newest first), the batch
 * transaction dashboard and /stats from a described wallet. No network.
 */
export const BINANCE_RESERVE = "34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo";
export const UNLABELLED_SENDER = "1UnLabeLedSender111111111111111111";
export const SANCTIONED_SENDER = "1SanctionedSender11111111111111111";

const COUNTERPARTIES = [
  "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
  "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
  "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2",
  "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S",
  "1dice8EMZmqKvrGE4Qc9bUFf9PX3xaYDp",
  "1NDyJtNTjmwk5xPNhjgAMu4HDHigtobu1s",
];

/** Real-format addresses that no fake wallet deals with unless a test says so. */
export const UK_FILLER_ADDRESSES = [
  "1F1tAaz5x1HUXrCNLbtMDqcw6o5GNn4xqX",
  "1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3",
];

/** The parts of the UK Sanctions List XML that are read. */
export function fakeUkList(
  addresses: string[],
  { entries = 3000 }: { entries?: number } = {},
): string {
  const entry = (name: string, other: string) =>
    `<Designation><UniqueID>TST</UniqueID><Names><Name><Name6>${name}</Name6><NameType>Primary Name</NameType></Name></Names><OtherInformation>${other}</OtherInformation></Designation>`;
  const listed = [...UK_FILLER_ADDRESSES, ...addresses].map((address, index) =>
    entry(`FIXTURE PARTY ${index + 1}`, `Digital Currency Address: XBT ${address}`),
  );
  const filler = Array.from({ length: entries }, () => entry("FILLER", "No wallet."));
  return `<?xml version="1.0"?><Designations>${[...listed, ...filler].join("")}</Designations>`;
}

export type FakeWallet = {
  address: string;
  total: number;
  /** Senders of the FIRST transaction (largest first). */
  firstSenders: string[];
  /** Age of the newest transaction etc. are derived from these. */
  oldest?: string;
  newest?: string;
};

export const XPUB_DERIVED = [
  "1XpubDerived111111111111111111111A",
  "1XpubDerived111111111111111111111B",
];

/** The address a fake wallet's transfers land on (a derived one for an xpub). */
function ownAddress(wallet: FakeWallet): string {
  return wallet.address.startsWith("xpub") ? XPUB_DERIVED[0] : wallet.address;
}

export type FakeCall = {
  path: string;
  limit: string | null;
  offset: string | null;
};

const toMs = (s: string) => Date.parse(`${s.replace(" ", "T")}Z`);
const fmt = (ms: number) =>
  new Date(ms).toISOString().slice(0, 19).replace("T", " ");

export function fakeTx(wallet: FakeWallet, index: number) {
  const oldest = wallet.oldest ?? "2021-05-10 08:00:00";
  const newest = wallet.newest ?? "2026-11-29 22:41:00";
  const step = (toMs(newest) - toMs(oldest)) / Math.max(1, wallet.total - 1);
  const isFirst = index === wallet.total - 1;
  return {
    hash: `${wallet.address.length.toString(16)}${index.toString(16)}`.padStart(
      64,
      "f",
    ),
    time: fmt(Math.round(toMs(newest) - index * step)),
    outgoing: !isFirst && index % 3 === 0,
    counterparty:
      COUNTERPARTIES[(index * 7 + wallet.total) % COUNTERPARTIES.length],
    value: isFirst ? 1_000_000 : 10_000 + ((index * 7919) % 900_000),
    isFirst,
  };
}

export function createFakeBlockchair(
  wallets: FakeWallet[],
  options: {
    sanctioned?: string[];
    requestCost?: number;
    failOffsetCalls?: boolean;
    /** Extra Bitcoin addresses on the UK list. */
    ukSanctioned?: string[];
    /** The UK list download: its XML, or "fail". */
    ukList?: string;
    /** Which batch detail calls fail, counting from 0. */
    failBatches?: number[];
    realFetch?: typeof fetch;
  } = {},
) {
  const calls: FakeCall[] = [];
  let batches = 0;
  const cost = options.requestCost ?? 2;
  const context = { request_cost: cost, market_price_usd: 90_000 };

  const fetchImpl = async (input: unknown): Promise<Response> => {
    const url = new URL(String(input));
    if (url.hostname === "sanctionslist.fcdo.gov.uk") {
      return options.ukList === "fail"
        ? new Response("", { status: 500 })
        : new Response(options.ukList ?? fakeUkList(options.ukSanctioned ?? []));
    }
    if (url.hostname !== "api.blockchair.com") {
      // The OFAC address list download.
      return /XBT/.test(url.pathname)
        ? new Response(`${(options.sanctioned ?? ["1FixtureListedAddress00000000000"]).join("\n")}\n`)
        : new Response("");
    }

    const path = url.pathname.replace("/bitcoin", "");
    const limit = url.searchParams.get("limit");
    const offset = url.searchParams.get("offset");
    calls.push({ path, limit, offset });

    const dashboard = path.match(/^\/dashboards\/(address|xpub)\/(.+)$/);
    if (dashboard) {
      const wallet = wallets.find((w) => w.address === dashboard[2]);
      if (!wallet) return Response.json({ data: null, context: { code: 404 } });
      if (offset && options.failOffsetCalls)
        return new Response("{}", { status: 500 });
      const start = Number((offset ?? "0").split(",")[0]);
      const end = Math.min(
        wallet.total,
        start + Number((limit ?? "100").split(",")[0]),
      );
      const transactions: Array<Record<string, unknown>> = [];
      for (let i = start; i < end; i++) {
        const tx = fakeTx(wallet, i);
        transactions.push({
          hash: tx.hash,
          time: tx.time,
          block_id: 900_000 - i,
          balance_change: tx.outgoing ? -tx.value : tx.value,
          ...(dashboard[1] === "xpub" ? { address: ownAddress(wallet) } : {}),
        });
      }
      const first = fakeTx(wallet, wallet.total - 1);
      const stats = {
        balance: 12_345_678,
        transaction_count: wallet.total,
        first_seen_receiving: first.time,
        last_seen_receiving: fakeTx(wallet, 0).time,
        first_seen_spending: fakeTx(wallet, 0).time,
        last_seen_spending: fakeTx(wallet, 0).time,
      };
      const entry =
        dashboard[1] === "xpub"
          ? {
              xpub: stats,
              addresses: Object.fromEntries(XPUB_DERIVED.map((a) => [a, {}])),
              transactions,
            }
          : { address: stats, transactions };
      return Response.json({ data: { [wallet.address]: entry }, context });
    }

    const batch = path.match(/^\/dashboards\/transactions\/(.+)$/);
    if (batch) {
      if (options.failBatches?.includes(batches++))
        return new Response("{}", { status: 500 });
      const data: Record<string, unknown> = {};
      for (const hash of batch[1].split(",")) {
        for (const wallet of wallets) {
          for (let i = 0; i < wallet.total; i++) {
            const tx = fakeTx(wallet, i);
            if (tx.hash !== hash) continue;
            const own = ownAddress(wallet);
            const inputs = tx.isFirst
              ? wallet.firstSenders.map((sender, k) => ({
                  recipient: sender,
                  value: 2_000_000 - k,
                }))
              : [
                  {
                    recipient: tx.outgoing ? own : tx.counterparty,
                    value: tx.value + 300,
                  },
                ];
            const outputs = [
              {
                recipient: tx.outgoing ? tx.counterparty : own,
                value: tx.value,
              },
            ];
            data[hash] = {
              transaction: { hash, time: tx.time },
              inputs,
              outputs,
            };
          }
        }
      }
      return Response.json({ data, context });
    }

    if (path === "/stats") return Response.json({ data: {}, context });
    return Response.json({ data: null, context: { code: 404 } });
  };

  return { fetch: fetchImpl as unknown as typeof fetch, calls };
}
