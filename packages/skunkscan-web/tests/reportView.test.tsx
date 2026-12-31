// Which sections the report page shows, per chain. Run: bun test ./tests
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ReportView } from "../src/pages/Report";

const LISTED = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";

function report(status: string, verdict: string, headline: string) {
  const matched = status === "match" || status === "listed_sender";
  return {
    executiveVerdict: {
      verdict,
      headline,
      recommendation: "escalate",
      suggestedAction: "Escalate according to your organization's policy.",
      why: ["a reason"],
      riskDisplay: "10/100",
      trustDisplay: "20/100",
      exposureDisplay: "NONE 0/100",
    },
    sanctionsScreening: {
      status,
      summary: `summary for ${status}`,
      matches: matched
        ? [
            {
              matched: "counterparty",
              address: LISTED,
              sentence: "finding sentence",
            },
          ]
        : [],
      scamListNote: "We do not have a list of Bitcoin scam addresses.",
    },
    complianceScreening: {
      scamStatus: "not_screened",
      sourcesChecked: [
        {
          name: "OFAC Sanctions List (SDN)",
          category: "sanctions",
          status: status === "unavailable" ? "unavailable" : "connected",
        },
      ],
    },
  };
}

const render = (chain: string, data: Record<string, unknown>) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ReportView chain={chain} address="an-address" report={data} />
    </MemoryRouter>,
  );

const HIDDEN_FOR_BITCOIN = [
  'id="portfolio"',
  'id="defi"',
  'id="risk-signals"',
  'id="sub-scores"',
  "SkunkScore",
  "Whale",
  "Custody",
  "Token count",
  "NFTs",
  "Recommendation",
  "Why this",
  "Exposure",
  "Trust ",
  "Risk ",
  "not checked",
  "organization",
  "undefined",
];

const CASES = [
  ["no_match", "low_risk", "text-signal-green"],
  ["match", "high_risk", "text-signal-red"],
  ["listed_sender", "review", "text-signal-yellow"],
  ["unavailable", "low_risk", "text-signal-yellow"],
] as const;

describe("Bitcoin report", () => {
  for (const [status, verdict, colour] of CASES) {
    test(`${status}: hidden sections stay hidden`, () => {
      const html = render(
        "bitcoin",
        report(status, verdict, `headline ${status}`),
      );
      for (const text of HIDDEN_FOR_BITCOIN) expect(html).not.toContain(text);
      expect(html).toContain('id="sanctions"');
      expect(html).toContain(
        "We do not have a list of Bitcoin scam addresses. This is not a guarantee that the address is safe.",
      );
      expect(html).toMatch(
        new RegExp(`<p class="[^"]*${colour}[^"]*">headline ${status}`),
      );
      expect(html.includes(LISTED)).toBe(
        status === "match" || status === "listed_sender",
      );
      // Every link in the page menu points at a section that exists.
      for (const [, id] of html.matchAll(/href="#([a-z-]+)"/g)) {
        expect(html).toContain(`id="${id}"`);
      }
    });
  }
});

test("another chain still gets the full report", () => {
  const html = render("ethereum", report("no_match", "low_risk", "headline"));
  for (const text of [
    'id="portfolio"',
    'id="risk-signals"',
    'id="sub-scores"',
    "Recommendation",
  ]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain('id="sanctions"');
});

test("a Bitcoin pattern alert never says we detect scams", () => {
  const html = render("bitcoin", {
    ...report("no_match", "high_risk", "headline"),
    patternDetectionRan: true,
    patternAlerts: [
      {
        patternId: "raise_and_drain",
        detectedAt: "2026-12-01T00:00:00Z",
        evidenceSummary: "evidence text.",
      },
    ],
  });
  expect(html).toContain(
    "Its recent transactions matched a raise-and-drain pattern. This is a pattern in its behaviour, not a list match.",
  );
  expect(html).not.toContain("known scam");
});

test("the Relationships heading is in plain words", () => {
  const heading = (relationshipCount: number, knownInfrastructureCount: number) =>
    render("bitcoin", {
      ...report("no_match", "low_risk", "headline"),
      relationships: { relationshipCount, knownInfrastructureCount, relationships: [], notes: [] },
    });
  expect(heading(6, 2)).toContain(
    "6 addresses counted (2 recognised exchange addresses are shown but not counted)",
  );
  expect(heading(1, 1)).toContain(
    "1 address counted (1 recognised exchange address is shown but not counted)",
  );
  expect(heading(3, 0)).toContain("3 addresses counted</p>");
});

test("says so under the headline and in the overview when reads failed", () => {
  const note = "We could not read 10 of the 101 transactions.";
  const html = render("bitcoin", {
    ...report("no_match", "low_risk", "headline"),
    activity: { recentTransactionCount: 150 },
    unreadNote: note,
  });
  expect(html.split(note).length - 1).toBe(2);
  expect(html).toContain(`We listed 150 transactions. ${note}`);
  expect(html).not.toContain("read the newest 100 in detail");
});

test("a UK match names the UK list, not the US one", () => {
  const data = report("match", "high_risk", "headline");
  data.sanctionsScreening.matches = [
    { ...data.sanctionsScreening.matches[0], lists: ["uk"] } as never,
  ];
  data.complianceScreening.sourcesChecked.push({
    name: "UK Sanctions List",
    category: "sanctions",
    status: "connected",
  });
  const html = render("bitcoin", data);
  expect(html).toMatch(/look up the matched address on(<!-- -->)? (<!-- -->)?the UK Sanctions List/);
  expect(html).not.toContain("Treasury");
  expect(html).toContain("OFAC Sanctions List (SDN) and UK Sanctions List");
});
