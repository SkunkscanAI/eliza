/**
 * TEXT ONLY, applied after every score, level and colour has been computed.
 *
 * A Bitcoin check reads public history and screens it against the US OFAC
 * and UK sanctions lists. SkunkScan has no list of Bitcoin scam, rug-pull or
 * suspicious addresses, so the shared wording about an internal registry and
 * "known scam" exposure is not true for Bitcoin and is replaced here. Other
 * chains are returned untouched.
 */
import type {
  SanctionsListId,
  SupportedChain,
  WalletComplianceScreeningSummary,
  WalletExecutiveVerdict,
  WalletExposureSummary,
} from "../types";
import { getSanctionsListStatus } from "../exposure/sanctionsRegistry";
import {
  allListsChecked,
  listCoverage,
  listedSenderNote,
  matchHeadline,
  notCheckedSentence,
} from "./sanctionsListWording";
import { describeConnectedSources, ukSanctionsSource } from "./sourceDisclosure";

export const NO_SCAM_LIST = "We do not have a list of Bitcoin scam addresses.";
export const BITCOIN_HEADLINES = {
  noMatch: `No US or UK sanctions match found. ${NO_SCAM_LIST}`,
};
/** Nothing matched, but the named lists could not be checked. */
export function incompleteHeadline(unchecked: SanctionsListId[]): string {
  return `${notCheckedSentence(unchecked)} ${NO_SCAM_LIST}`;
}
export const BITCOIN_SUGGESTED_ACTION =
  "This is not a sign that the address is safe.";

const NO_MATCH_SENTENCE = "No US or UK sanctions match was found.";
const INTERNAL = "SkunkScan Internal Registry";
const OFAC = "OFAC Sanctions List (SDN)";
const UK = "UK Sanctions List";
// Every set of names a text written earlier in the pipeline can carry.
const EARLIER_NAMES = [
  `${INTERNAL}, ${OFAC} and ${UK}`,
  `${INTERNAL} and ${OFAC}`,
  INTERNAL,
];

type Rewordable = {
  exposure: WalletExposureSummary;
  executiveVerdict: WalletExecutiveVerdict;
  complianceScreening: WalletComplianceScreeningSummary;
  intelligenceSources: ReadonlyArray<{ id: string }>;
  intelligenceBrief: { sourcesUsed: string[] };
};

function bitcoinHeadline(
  output: Rewordable,
  screened: boolean,
  unchecked: SanctionsListId[],
): string | null {
  const { exposure, executiveVerdict } = output;
  const listed = exposure.matches.filter((m) => m.category === "sanctioned");
  if (executiveVerdict.verdict === "low_risk") {
    if (listed.length > 0) {
      return `${listedSenderNote(listed)} ${NO_SCAM_LIST}`;
    }
    return screened ? BITCOIN_HEADLINES.noMatch : incompleteHeadline(unchecked);
  }
  if (
    executiveVerdict.verdict === "high_risk" &&
    exposure.hasKnownSanctionedExposure
  ) {
    return matchHeadline(listed.filter((m) => m.contributesToScore));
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
  // The lists that were loaded and recent when the check began.
  currentAtStart: readonly SanctionsListId[] = ["us", "uk"],
): T {
  if (chain !== "bitcoin") return output;

  const downAtStart = (["us", "uk"] as const)
    .filter((id) => !currentAtStart.includes(id))
    .map((id) => getSanctionsListStatus(id).name);
  const earlier = output.complianceScreening.sourcesChecked.filter(
    (s) => s.category !== "internal_registry",
  );
  // The UK list sits next to the US one, ahead of the sources not connected yet.
  const afterUs = earlier.findIndex((s) => s.category === "sanctions") + 1;
  const sources = [
    ...earlier.slice(0, afterUs),
    ukSanctionsSource(),
    ...earlier.slice(afterUs),
  ].map((s) =>
    downAtStart.includes(s.name) ? { ...s, status: "unavailable" as const } : s,
  );
  const screened = allListsChecked(chain, sources);
  const { unchecked } = listCoverage(sources);
  const notScreenedSentence = notCheckedSentence(unchecked);
  const noMatch = screened ? NO_MATCH_SENTENCE : notScreenedSentence;
  // The texts being replaced were written with or without each list, depending
  // on whether it had loaded at that moment.
  const claimed = EARLIER_NAMES;
  const headline = bitcoinHeadline(output, screened, unchecked);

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
          notScreenedSentence,
        ],
        [
          `This reflects only ${names}, not a guarantee.`,
          notScreenedSentence,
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
      "Exposure assessment is based on sanctions list matches.",
    ],
    ["known exposure match(es)", "sanctions match(es)"],
    ["Known exposure indicators reduce", "A sanctions match reduces"],
    ["Known Exposure Indicators", "Sanctions Match"],
    [
      "No Known Exposure",
      screened ? "No US or UK Sanctions Match" : "Sanctions Screening Incomplete",
    ],
    ["Static exposure registry was checked.", "Exposure screening was run."],
    ["unlike the internal registry above, ", ""],
    // The evidence record for exposure names its source.
    [
      "SkunkScan Exposure Registry",
      // Names only the lists that were really checked.
      describeConnectedSources(sources.filter((s) => s.category === "sanctions")),
    ],
    ["skunkscan-exposure-registry", "sanctions-lists"],
  );
  if (!screened) {
    replacements.push(
      [
        "Sanctions status: no_match_in_connected_sources.",
        "Sanctions status: not screened.",
      ],
      ["At least one screening source is connected.", notScreenedSentence],
      [
        "At least one compliance screening source was connected.",
        notScreenedSentence,
      ],
      ["Recommendation: allow.", "Recommendation: check again later."],
      ["The recommended action is Allow.", "Please check again later."],
      [
        `No compliance-related matches were identified against connected sources (${INTERNAL}, ${OFAC}).`,
        notScreenedSentence,
      ],
      [
        `No compliance-related matches were identified against connected sources (${INTERNAL}).`,
        notScreenedSentence,
      ],
    );
  }
  const rest = describeConnectedSources(sources);
  // Longest first, so a shorter set never splits a longer one.
  replacements.push(
    [claimed[0], rest],
    [`${INTERNAL}, ${OFAC}`, rest],
    [claimed[1], rest],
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
