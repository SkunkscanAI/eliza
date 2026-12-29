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
import { describeConnectedSources } from "./sourceDisclosure";

const NO_SCAM_LIST = "We do not have a list of Bitcoin scam addresses.";
// Also sent by itself as the card's listedSenderNote, so the free box can show
// it clearly.
export const LISTED_SENDER_NOTE =
  "An address on the US sanctions list sent funds to this address. This does not count against it.";
export const BITCOIN_HEADLINES = {
  noMatch: `No US sanctions match found. ${NO_SCAM_LIST}`,
  unavailable: `US sanctions screening was not available for this check. ${NO_SCAM_LIST}`,
  // A listed address only sent funds here: it does not count against the
  // address, but "no match" would be false.
  listedSenderOnly: `${LISTED_SENDER_NOTE} ${NO_SCAM_LIST}`,
  match:
    "US sanctions match: this address, or one it dealt with, is on the US sanctions list.",
};
export const BITCOIN_SUGGESTED_ACTION =
  "This is not a sign that the address is safe.";

const NO_MATCH_SENTENCE = "No US sanctions match was found.";
const NOT_SCREENED_SENTENCE =
  "US sanctions screening was not available for this check.";
const INTERNAL = "SkunkScan Internal Registry";
const OFAC = "OFAC Sanctions List (SDN)";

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
  listLoadedAtStart = true,
): T {
  if (chain !== "bitcoin") return output;

  const sources = output.complianceScreening.sourcesChecked
    .filter((s) => s.category !== "internal_registry")
    .map((s) =>
      s.category === "sanctions" && !listLoadedAtStart
        ? { ...s, status: "unavailable" as const }
        : s,
    );
  const screened = sources.some(
    (s) => s.category === "sanctions" && s.status === "connected",
  );
  const noMatch = screened ? NO_MATCH_SENTENCE : NOT_SCREENED_SENTENCE;
  // The texts being replaced were written with or without OFAC, depending on
  // whether it had loaded at that moment.
  const claimed = [`${INTERNAL} and ${OFAC}`, INTERNAL];
  const headline = bitcoinHeadline(output, screened);

  // Whole sentences first: some contain the source names replaced at the end.
  const replacements: Array<readonly [string, string]> = [];
  for (const names of claimed) {
    replacements.push(
      [
        `No known scam, rug-pull, sanctioned, adverse-media, or suspicious exposure was identified against ${names} - not a guarantee, and not a comprehensive screen.`,
        `${noMatch} ${NO_SCAM_LIST}`,
      ],
      [
        `No known exposure was identified against ${names} - not a guarantee, and not a comprehensive screen.`,
        `${noMatch} ${NO_SCAM_LIST}`,
      ],
      [`No known exposure was identified against ${names}.`, noMatch],
    );
    if (!screened) {
      replacements.push(
        [
          `Wallet exposure level is none, checked against ${names}.`,
          NOT_SCREENED_SENTENCE,
        ],
        [
          `This reflects only ${names}, not a guarantee.`,
          NOT_SCREENED_SENTENCE,
        ],
        [` and the sources checked against ${names}`, ""],
      );
    }
  }
  replacements.push(
    [
      "No known scam, rug-pull or suspicious exposure was identified in the currently connected intelligence sources.",
      `${noMatch} ${NO_SCAM_LIST}`,
    ],
    [
      "No known exposure match was identified in the connected exposure registry.",
      noMatch,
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
    [
      "No Known Exposure",
      screened ? "No US Sanctions Match" : "US Sanctions Screening Unavailable",
    ],
    ["Static exposure registry was checked.", "Exposure screening was run."],
    ["unlike the internal registry above, ", ""],
    // The evidence record for exposure names its source.
    ["SkunkScan Exposure Registry", OFAC],
    ["skunkscan-exposure-registry", "ofac-sanctions-list"],
  );
  if (!screened) {
    replacements.push(
      [
        "Sanctions status: no_match_in_connected_sources.",
        "Sanctions status: not screened.",
      ],
      ["At least one screening source is connected.", NOT_SCREENED_SENTENCE],
      [
        "At least one compliance screening source was connected.",
        NOT_SCREENED_SENTENCE,
      ],
      ["Recommendation: allow.", "Recommendation: check again later."],
      ["The recommended action is Allow.", "Please check again later."],
      [
        `No compliance-related matches were identified against connected sources (${claimed[0]}).`,
        NOT_SCREENED_SENTENCE,
      ],
      [
        `No compliance-related matches were identified against connected sources (${INTERNAL}, ${OFAC}).`,
        NOT_SCREENED_SENTENCE,
      ],
      [
        `No compliance-related matches were identified against connected sources (${INTERNAL}).`,
        NOT_SCREENED_SENTENCE,
      ],
    );
  }
  const rest = describeConnectedSources(sources);
  replacements.push(
    [`${INTERNAL}, ${OFAC}`, rest],
    [claimed[0], rest],
    [INTERNAL, rest],
  );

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
        sanctionsStatus: screened
          ? output.complianceScreening.sanctionsStatus
          : notScreened(output.complianceScreening.sanctionsStatus),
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
