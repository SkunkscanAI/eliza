import { Link } from "react-router-dom";

export function NotFound() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-ink-50 sm:text-4xl">Page not found</h1>
      <p className="mt-4 text-base text-ink-200">There is no page at this address.</p>
      <p className="mt-6">
        <Link to="/" className="text-signal-green underline hover:text-signal-green-dark">
          Go to the home page
        </Link>
      </p>
    </section>
  );
}
