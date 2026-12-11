import { Link } from "react-router-dom";
import { GUIDES } from "../lib/guides";

export function RelatedGuides({ current }: { current: string }) {
  return (
    <div className="mt-8">
      <h2 className="text-lg font-semibold text-ink-50">Related guides</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-200 sm:text-base">
        {GUIDES.filter((guide) => guide.path !== current).map((guide) => (
          <li key={guide.path}>
            <Link to={guide.path} className="text-signal-green underline hover:text-signal-green-dark">
              {guide.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
