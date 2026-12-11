import { Link } from "react-router-dom";
import { GUIDES } from "../lib/guides";

export function Guides() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Guides: stay safe with Bitcoin</h1>
      <p className="mt-4 text-base text-ink-200 sm:text-lg">
        Plain-English guides for people who have never used crypto.
      </p>

      <ul className="mt-8">
        {GUIDES.map((guide) => (
          <li key={guide.path} className="border-b border-ink-800 py-6 last:border-b-0">
            <h2 className="text-lg font-semibold">
              <Link to={guide.path} className="text-signal-green underline hover:text-signal-green-dark">
                {guide.title}
              </Link>
            </h2>
            <p className="mt-2 text-sm text-ink-200 sm:text-base">{guide.summary}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
