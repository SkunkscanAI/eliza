import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { API_BASE_URL } from "../lib/api";

// Shows the identical success state whether or not the email is registered -
// mirrors the backend's own no-enumeration design on POST /forgot-password.
// The only two exceptions say nothing about any account: a 429 (the limit is
// counted per network, before the email is looked up) and a request that never
// reached the server.
const TOO_MANY_REQUESTS = "Too many requests, please try again in about 15 minutes.";
const UNREACHABLE = "Something went wrong reaching SkunkScan. Please try again.";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/skunkscan/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      if (response.status === 429) {
        setError(TOO_MANY_REQUESTS);
        return;
      }

      // Every other answer gets the same generic confirmation.
      setSubmitted(true);
    } catch {
      setError(UNREACHABLE);
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <section className="mx-auto max-w-md px-4 py-12 text-center sm:px-6 sm:py-16">
        <h1 className="text-2xl font-bold text-ink-50 sm:text-3xl">Check your email</h1>
        <p className="mt-4 text-base text-ink-200">
          If an account exists for {email.trim()}, a password reset link has been sent.
        </p>
        <Link to="/login" className="mt-8 inline-block text-sm text-signal-green hover:text-signal-green-dark">
          Back to log in
        </Link>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-2xl font-bold text-ink-50 sm:text-3xl">Reset your password</h1>
      <p className="mt-2 text-base text-ink-200">
        Enter your email and we'll send you a link to reset your password.
      </p>

      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-4">
        <div>
          <label htmlFor="forgot-password-email" className="mb-1.5 block text-sm text-ink-200">
            Email
          </label>
          <Input
            id="forgot-password-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>

        {error && (
          <p className="text-sm text-signal-red" role="alert">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" disabled={loading} className="mt-2">
          {loading ? "Sending…" : "Send reset link"}
        </Button>
      </form>
    </section>
  );
}
