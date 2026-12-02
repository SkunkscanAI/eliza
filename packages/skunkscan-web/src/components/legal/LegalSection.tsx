import { ReactNode } from "react";

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-ink-800 py-6 last:border-b-0">
      <h2 className="text-lg font-semibold text-ink-50">{title}</h2>
      <div className="mt-3 space-y-3 text-sm text-ink-200 sm:text-base">{children}</div>
    </section>
  );
}
