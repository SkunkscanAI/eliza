import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";

const PRINCIPLES = [
  {
    title: "Real evidence, not vibes",
    body: "Every fact shown can be traced to a transaction, a balance or a sanctions list.",
  },
  {
    title: "Missing data is named",
    body: "If data is missing, we say what is missing.",
  },
  {
    title: "Smaller and verified beats bigger and assumed",
    body: "We label an address as an exchange only when we can check that against what the exchange itself has published. We do not copy someone else's list without checking it. This means we recognise fewer addresses than we could. That trade is worth it.",
  },
  {
    title: "You are told what isn't covered",
    body: "Some things are not covered, and we say which. Bitcoin has no tokens the way some other networks do, so some parts of a report do not apply. We keep our own copy of the US Treasury's OFAC sanctions list and of the Bitcoin addresses on the UK Sanctions List, but we do not check EU or UN sanctions lists, or news reports. It is better that you know where our checks stop than assume that silence means \"nothing to worry about.\"",
  },
];

export function About() {
  return (
    <div>
      <section className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-16">
        <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">About SkunkScan</h1>
        <p className="mt-4 text-base text-ink-200 sm:text-lg">
          SkunkScan exists for one moment: right before you send Bitcoin to an address you're not
          sure about - or before you accept it from one. It is built and run by one person, to answer that moment honestly - with real on-chain evidence, no guessing, and no pretending to know more than it does.
        </p>
      </section>

      <section className="border-t border-ink-800 bg-ink-900/40">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <h2 className="text-2xl font-semibold text-ink-50 sm:text-3xl">
            How SkunkScan thinks about trust
          </h2>
          <div className="mt-8 space-y-6">
            {PRINCIPLES.map((principle) => (
              <div key={principle.title} className="rounded-xl border border-ink-800 p-5 sm:p-6">
                <h3 className="text-lg font-semibold text-ink-50">{principle.title}</h3>
                <p className="mt-2 text-sm text-ink-200 sm:text-base">{principle.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
        <h2 className="text-xl font-semibold text-ink-50 sm:text-2xl">
          Want the full detail on what is checked?
        </h2>
        <p className="mt-3 text-sm text-ink-200 sm:text-base">
          How It Works walks through the actual pipeline and the exact, real limitations of the Bitcoin coverage.
        </p>
        <Button asChild size="lg" className="mt-6">
          <Link to="/how-it-works">Read how it works</Link>
        </Button>
      </section>
    </div>
  );
}
