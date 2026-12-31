import { logger } from "@elizaos/core";
import { isEvmChain, type SanctionsListId, SupportedChain } from "../types";
import { ExposureRegistryEntry } from "./staticRegistry";
import {
  readUkSanctionsList,
  UK_SANCTIONS_LIST_URL,
  type UkBitcoinAddresses,
} from "./ukSanctionsList";

// Source: 0xB10C/ofac-sanctioned-digital-currency-addresses (MIT license),
// a nightly-regenerated extraction of the US Treasury OFAC SDN list's
// "Digital Currency Address" identification entries, published to the
// repo's `lists` branch. Investigated directly before adding this file:
// confirmed real (fetched and inspected actual address content, not just
// the README), and confirmed actively maintained (recent automated
// "Automatically updated lists" commits on `lists`, not a dead snapshot).
//
// The UK Sanctions List is the second list here, for Bitcoin only (see
// ukSanctionsList.ts). EU and UN are not loaded: the EU list has a few Bitcoin
// addresses in free text and is not connected yet, and the UN list held no
// Bitcoin addresses when it was checked in December 2026.

const OFAC_LIST_BASE_URL =
  "https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists";

// Only the asset codes relevant to SkunkScan's 5 supported chains, out of
// the repo's 18 total. Base has no dedicated OFAC asset code - it's an
// Ethereum L2 sharing Ethereum's 0x address format, so the ETH list is
// reused for Base lookups too. This is coverage-by-shared-address-format,
// not an OFAC-confirmed Base-specific designation - disclosed as such in
// compliance.ts, not presented as equivalent to the other 4 chains'
// direct, asset-specific coverage.
const CHAIN_ASSET_CODES: Partial<Record<SupportedChain, string>> = {
  bitcoin: "XBT",
  ethereum: "ETH",
  bnb: "BSC",
  solana: "SOL",
  base: "ETH",
};

// Comfortably inside the upstream nightly (0 UTC) cadence without hammering
// GitHub's raw content host - a few hours of staleness on a government list
// that itself only updates once a day is a reasonable, disclosed tradeoff
// (see lastUpdatedAt surfaced via getSanctionsListStatus below), not a
// silent gap.
const REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000;

// One download attempt of one list is abandoned after this long, and a failed
// attempt is retried after RETRY_INTERVAL_MS. The UK file is much larger.
const US_DOWNLOAD_TIMEOUT_MS = 20 * 1000;
const UK_DOWNLOAD_TIMEOUT_MS = 60 * 1000;
const RETRY_INTERVAL_MS = 60 * 1000;
// A list not refreshed for longer than this no longer counts as checked. Its
// addresses still match; only "no match" stops being claimed.
export const MAX_LIST_AGE_MS = 3 * 24 * 60 * 60 * 1000;
// How long readiness waits for the first load before giving up on waiting.
export const SANCTIONS_STARTUP_LIMIT_MS = 20 * 1000;

let usByChain: Partial<Record<SupportedChain, ReadonlySet<string>>> = {};
let ukAddresses: UkBitcoinAddresses = new Map();

async function fetchAssetList(
  assetCode: string,
  signal: AbortSignal,
): Promise<string[]> {
  const response = await fetch(
    `${OFAC_LIST_BASE_URL}/sanctioned_addresses_${assetCode}.txt`,
    { signal },
  );

  if (!response.ok) {
    throw new Error(
      `OFAC sanctions list fetch failed for asset ${assetCode}: HTTP ${response.status}`,
    );
  }

  const text = await response.text();

  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function loadUsList(signal: AbortSignal): Promise<void> {
  // Fetch each distinct asset code once (ETH is reused for both ethereum
  // and base) rather than once per chain - halves the real request count.
  const distinctAssetCodes = Array.from(
    new Set(Object.values(CHAIN_ASSET_CODES)),
  );

  const addressesByAsset = new Map<string, string[]>();

  for (const assetCode of distinctAssetCodes) {
    addressesByAsset.set(assetCode, await fetchAssetList(assetCode, signal));
  }

  // An empty Bitcoin file is a broken download, not "nobody is sanctioned".
  if (!addressesByAsset.get("XBT")?.length) {
    throw new Error("OFAC sanctions list fetch returned no Bitcoin addresses");
  }

  // Only reached if every fetch above succeeded - a partial failure (e.g.
  // the SOL file 404s while XBT/ETH/BSC succeed) throws out of the loop
  // before this point, leaving the previous (stale but real) registry
  // serving lookups untouched rather than silently downgrading chains
  // that were previously covered. Matches this codebase's established
  // "throw on a bad fetch, never silently substitute an empty/partial
  // result" rule.
  const nextRegistry: Partial<Record<SupportedChain, ReadonlySet<string>>> = {};

  for (const [chain, assetCode] of Object.entries(CHAIN_ASSET_CODES) as [
    SupportedChain,
    string,
  ][]) {
    const addresses = addressesByAsset.get(assetCode) ?? [];

    // EVM addresses are normalized lowercase at load time, same convention
    // as staticRegistry.ts - Bitcoin/Solana addresses are case-sensitive
    // and stored exactly as published.
    nextRegistry[chain] = new Set(
      isEvmChain(chain)
        ? addresses.map((address) => address.toLowerCase())
        : addresses,
    );
  }

  usByChain = nextRegistry;
}

async function loadUkList(signal: AbortSignal): Promise<void> {
  const response = await fetch(UK_SANCTIONS_LIST_URL, { signal });
  if (!response.ok || !response.body) {
    throw new Error(`UK Sanctions List fetch failed: HTTP ${response.status}`);
  }
  // Replaced only when the whole file has passed its checks.
  ukAddresses = await readUkSanctionsList(response.body);
}

type SanctionsList = {
  id: SanctionsListId;
  name: string;
  timeoutMs: number;
  load: (signal: AbortSignal) => Promise<void>;
  lastSuccessfulRefreshAt: number | null;
  timer: ReturnType<typeof setTimeout> | null;
};

// In loading order.
const LISTS: SanctionsList[] = [
  {
    id: "us",
    name: "OFAC Sanctions List (SDN)",
    timeoutMs: US_DOWNLOAD_TIMEOUT_MS,
    load: loadUsList,
    lastSuccessfulRefreshAt: null,
    timer: null,
  },
  {
    id: "uk",
    name: "UK Sanctions List",
    timeoutMs: UK_DOWNLOAD_TIMEOUT_MS,
    load: loadUkList,
    lastSuccessfulRefreshAt: null,
    timer: null,
  },
];

let startedAt: number | null = null;
// Lists are loaded one at a time, to keep memory use down.
let queue: Promise<void> = Promise.resolve();
// Goes up when tests reset, so an attempt still running stops counting.
let generation = 0;

// One attempt, then schedules the next: 12 hours after a success, a minute
// after a failure. A failed attempt leaves the last good copy in place.
async function refreshAndSchedule(list: SanctionsList, from: number): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error(`${list.name} download timed out`)),
    list.timeoutMs,
  );
  timeout.unref?.();
  let delayMs = REFRESH_INTERVAL_MS;
  try {
    await list.load(controller.signal);
    if (from !== generation) return;
    list.lastSuccessfulRefreshAt = Date.now();
  } catch (error) {
    if (from !== generation) return;
    delayMs = RETRY_INTERVAL_MS;
    logger.error(
      { list: list.id, error: error instanceof Error ? error.message : String(error) },
      list.lastSuccessfulRefreshAt === null
        ? "[sanctionsRegistry] sanctions list not loaded yet - retrying in 1 minute"
        : "[sanctionsRegistry] sanctions list refresh failed - keeping the last good list, retrying in 1 minute",
    );
  } finally {
    clearTimeout(timeout);
  }
  list.timer = setTimeout(() => enqueue(list), delayMs);
  // Don't keep the process alive solely for this timer.
  list.timer.unref?.();
}

function enqueue(list: SanctionsList): void {
  const from = generation;
  queue = queue.then(() =>
    from === generation ? refreshAndSchedule(list, from) : undefined,
  );
}

// Idempotent. Called when the API server starts; never blocks and never throws.
export function ensureSanctionsRegistryStarted(): void {
  if (startedAt !== null) {
    return;
  }
  startedAt = Date.now();
  for (const list of LISTS) enqueue(list);
}

// Whether readiness should stop waiting: every list has loaded, or the startup
// time limit has passed without one of them.
export function getSanctionsStartupState():
  | "loaded"
  | "loading"
  | "not_loaded" {
  if (LISTS.every((list) => list.lastSuccessfulRefreshAt !== null)) return "loaded";
  if (
    startedAt === null ||
    Date.now() - startedAt < SANCTIONS_STARTUP_LIMIT_MS
  ) {
    return "loading";
  }
  return "not_loaded";
}

/** Test helper: forget the lists and stop their timers. */
export function resetSanctionsRegistryForTests(): void {
  generation++;
  queue = Promise.resolve();
  for (const list of LISTS) {
    if (list.timer) clearTimeout(list.timer);
    list.timer = null;
    list.lastSuccessfulRefreshAt = null;
  }
  startedAt = null;
  usByChain = {};
  ukAddresses = new Map();
}

/** The lists that cover a chain. The UK list is read for Bitcoin only. */
export function sanctionsListsFor(chain: SupportedChain): SanctionsListId[] {
  return chain === "bitcoin" ? ["us", "uk"] : ["us"];
}

export function lookupSanctionsRegistry(
  chain: SupportedChain,
  address: string | null | undefined,
): ExposureRegistryEntry | null {
  if (!address) {
    return null;
  }

  const normalizedAddress = isEvmChain(chain) ? address.toLowerCase() : address;
  const onUs = usByChain[chain]?.has(normalizedAddress) ?? false;
  const ukParties =
    chain === "bitcoin" ? ukAddresses.get(normalizedAddress) : undefined;

  const found = LISTS.filter((list) => (list.id === "us" ? onUs : ukParties));
  if (found.length === 0) {
    return null;
  }

  return {
    address: normalizedAddress,
    label: found.map((list) => list.name).join(" and "),
    sanctionsLists: found.map((list) => list.id),
    ...(ukParties ? { listedParties: [...ukParties] } : {}),
    category: "sanctioned",
    confidence: "high",
    source: "external_provider",
    // Overwritten by every real caller (self/funder/counterparty checks in
    // exposure.ts) - placeholder defaults only, same pattern
    // staticRegistry.ts's entries already use.
    relationship: "self",
    contributesToScore: true,
  };
}

// Read by sourceDisclosure.ts and others to decide whether a list counts as
// checked. "connected" means loaded and recent enough, never merely "loaded
// once".
export function getSanctionsListStatus(id: SanctionsListId): {
  name: string;
  connected: boolean;
  lastUpdatedAt: string | null;
} {
  const list = LISTS.find((entry) => entry.id === id) as SanctionsList;
  const at = list.lastSuccessfulRefreshAt;
  return {
    name: list.name,
    connected: at !== null && Date.now() - at <= MAX_LIST_AGE_MS,
    lastUpdatedAt: at ? new Date(at).toISOString() : null,
  };
}
