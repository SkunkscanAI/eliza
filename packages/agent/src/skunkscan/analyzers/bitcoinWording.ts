/**
 * TEXT ONLY, applied after every score, level and colour has been computed.
 *
 * A Bitcoin check reads public history and screens it against the US OFAC
 * sanctions list. SkunkScan has no list of Bitcoin scam, rug-pull or
 * suspicious addresses, so the shared wording about an internal registry and
 * "known scam" exposure is not true for Bitcoin and is replaced here. Other
 * chains are returned untouched.
 */
import type {
  SupportedChain,
  WalletComplianceScreeningSummary,
  WalletExecutiveVerdict,
  WalletExposureSummary,
} from "../types";
import {
  describeConnectedSources,
  getSystemSourcesChecked,
} from "./sourceDisclosure";

const NO_SCAM_LIST = "We do not have a list of Bitcoin scam addresses.";
export const BITCOIN_HEADLINES = {
  noMatch: `No US sanctions match found. ${NO_SCAM_LIST}`,
  unavailable: `US sanctions screening was not available for this check. ${NO_SCAM_LIST}`,
  // A listed address only sent funds here: it does not count against the
  // address, but "no match" would be false.
  listedSenderOnly: `An address on the US sanctions list sent funds to this address. This does not count against it. ${NO_SCAM_LIST}`,
  match:
    "US sanctions match: this address, or one it dealt with, is on the US sanctions list.",
};
export const BITCOIN_SUGGESTED_ACTION =
  "This is not a sign that the address is safe.";

const NO_MATCH_SENTENCE = "No US sanctions match was found.";

type Rewordable = {
  exposure: WalletExposureSummary;
  executiveVerdict: WalletExecutiveVerdict;
  complianceScreening: WalletComplianceScreeningSummary;
  intelligenceSources: ReadonlyArray<{ id: string }>;
  intelligenceBrief: { sourcesUsed: string[] };
};

function bitcoinHeadline(output: Rewordable, screened: boolean): string | null {
  const { exposure, executiveVerdict } = output;
  if (executiveVerdict.verdict === "low_risk") {
    if (exposure.matches.some((m) => m.category === "sanctioned")) {
      return BITCOIN_HEADLINES.listedSenderOnly;
    }
    return screened ? BITCOIN_HEADLINES.noMatch : BITCOIN_HEADLINES.unavailable;
  }
  if (
    executiveVerdict.verdict === "high_risk" &&
    exposure.hasKnownSanctionedExposure
  ) {
    return BITCOIN_HEADLINES.match;
  }
  return null;
}

function replaceStrings(
  value: unknown,
  replacements: ReadonlyArray<readonly [string, string]>,
): unknown {
  if (typeof value === "string") {
    return replacements.reduce(
      (text, [from, to]) => text.split(from).join(to),
      value,
    );
  }
  if (Array.isArray(value)) {
    return value.map((entry) => replaceStrings(entry, replacements));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        replaceStrings(entry, replacements),
      ]),
    );
  }
  return value;
}

export function rewordForBitcoinScope<T extends Rewordable>(
  chain: SupportedChain,
  output: T,
): T {
  if (chain !== "bitcoin") return output;

  const allSources = output.complianceScreening.sourcesChecked;
  const sources = allSources.filter((s) => s.category !== "internal_registry");
  const screened = sources.some(
    (s) => s.category === "sanctions" && s.status === "connected",
  );
  const connectedNames = (list: typeof sources) =>
    list.filter((s) => s.status === "connected").map((s) => s.name);

  const disclosed = describeConnectedSources(getSystemSourcesChecked());
  const headline = bitcoinHeadline(output, screened);

  // Whole sentences first: some contain the source names replaced at the end.
  const replacements: Array<readonly [string, string]> = [
    [
      `No known scam, rug-pull, sanctioned, adverse-media, or suspicious exposure was identified against ${disclosed} - not a guarantee, and not a comprehensive screen.`,
      `${NO_MATCH_SENTENCE} ${NO_SCAM_LIST}`,
    ],
    [
      `No known exposure was identified against ${disclosed} - not a guarantee, and not a comprehensive screen.`,
      `${NO_MATCH_SENTENCE} ${NO_SCAM_LIST}`,
    ],
    [
      `No known exposure was identified against ${disclosed}.`,
      NO_MATCH_SENTENCE,
    ],
    [
      "No known scam, rug-pull or suspicious exposure was identified in the currently connected intelligence sources.",
      `${NO_MATCH_SENTENCE} ${NO_SCAM_LIST}`,
    ],
    [
      "No known exposure match was identified in the connected exposure registry.",
      NO_MATCH_SENTENCE,
    ],
    [
      "Exposure to known scam, rug-pull, suspicious, sanctioned, or adverse-media addresses can materially affect how the wallet should be understood.",
      "Exposure to sanctioned addresses can materially affect how the address should be understood.",
    ],
    [
      "Exposure assessment is based on known registry matches.",
      "Exposure assessment is based on US sanctions list matches.",
    ],
    ["known exposure match(es)", "US sanctions match(es)"],
    ["Known exposure indicators reduce", "A US sanctions match reduces"],
    ["Known Exposure Indicators", "US Sanctions Match"],
    ["No Known Exposure", "No US Sanctions Match"],
    ["Static exposure registry was checked.", "Exposure screening was run."],
    ["unlike the internal registry above, ", ""],
    // The evidence record for exposure names its source.
    ["SkunkScan Exposure Registry", "OFAC Sanctions List (SDN)"],
    ["skunkscan-exposure-registry", "ofac-sanctions-list"],
    [
      connectedNames(allSources).join(", "),
      connectedNames(sources).join(", ") || "none",
    ],
    [disclosed, describeConnectedSources(sources)],
  ];

  if (headline) {
    replacements.unshift([output.executiveVerdict.headline, headline]);
  }
  if (output.executiveVerdict.verdict === "low_risk") {
    replacements.unshift([
      output.executiveVerdict.suggestedAction,
      BITCOIN_SUGGESTED_ACTION,
    ]);
  }

  const notScreened = <S extends string>(status: S) =>
    status === "no_match_in_connected_sources" ? "not_screened" : status;

  const reworded = replaceStrings(
    {
      ...output,
      complianceScreening: {
        ...output.complianceScreening,
        sourcesChecked: sources,
        scamStatus: notScreened(output.complianceScreening.scamStatus),
        rugPullStatus: notScreened(output.complianceScreening.rugPullStatus),
        suspiciousStatus: notScreened(
          output.complianceScreening.suspiciousStatus,
        ),
      },
      intelligenceSources: output.intelligenceSources.filter(
        (s) => s.id !== "skunkscan-exposure-registry",
      ),
      intelligenceBrief: {
        ...output.intelligenceBrief,
        sourcesUsed: output.intelligenceBrief.sourcesUsed.filter(
          (name) => name !== "SkunkScan Exposure Registry",
        ),
      },
    },
    replacements.filter(([from]) => from.length > 0),
  );
  return reworded as T;
}
