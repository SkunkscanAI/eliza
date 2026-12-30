const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "pattern-alerts", label: "Pattern Alert" },
  { id: "portfolio", label: "Portfolio" },
  { id: "defi", label: "DeFi Activity" },
  { id: "risk-signals", label: "Risk & Trust" },
  { id: "sub-scores", label: "SkunkScore" },
  { id: "relationships", label: "Relationships" },
  { id: "evidence", label: "Evidence Register" },
  { id: "transactions", label: "Transactions" },
  { id: "limitations", label: "Limitations" },
];

// Bitcoin reports have fewer sections (see pages/Report.tsx).
const BITCOIN_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "pattern-alerts", label: "Pattern Alert" },
  { id: "sanctions", label: "Sanctions screening" },
  { id: "relationships", label: "Relationships" },
  { id: "evidence", label: "Evidence Register" },
  { id: "transactions", label: "Transactions" },
  { id: "limitations", label: "Limitations" },
];

// Anchor nav for the report sections - a PDF gets this for free from
// pagination, a single scrolling webpage doesn't, especially on mobile.
export function ReportNav({
  isBitcoin,
  showPatternAlerts,
}: {
  isBitcoin: boolean;
  showPatternAlerts: boolean;
}) {
  const sections = (isBitcoin ? BITCOIN_SECTIONS : SECTIONS).filter((section) => showPatternAlerts || section.id !== "pattern-alerts");

  return (
    <nav className="scrollbar-none -mx-4 flex gap-4 overflow-x-auto px-4 pb-3 text-sm sm:mx-0 sm:flex-wrap sm:px-0">
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          className="shrink-0 text-ink-400 hover:text-signal-green"
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}
