import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <span className="text-6xl" aria-hidden>✈️</span>
      <h1 className="mt-4 font-display text-4xl font-black sm:text-5xl">404 — Looks like this page missed the flight.</h1>
      <p className="mt-2 max-w-md text-sm text-muted">The link may be old, or the page moved on to a better trip.</p>
      <Link
        href="/"
        className="mt-6 inline-flex h-12 items-center rounded-2xl bg-brand-lime px-6 font-semibold text-ink transition hover:brightness-105"
      >
        Take Me Home
      </Link>
    </main>
  );
}
