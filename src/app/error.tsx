"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <span className="text-6xl" aria-hidden>🧳</span>
      <h1 className="mt-4 font-display text-4xl font-black sm:text-5xl">Something went sideways.</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        Your expenses are safe on the server. Try the page again. If it keeps failing, go back to the dashboard.
      </p>
      <div className="mt-6 flex gap-3">
        <button onClick={reset} className="inline-flex h-12 items-center rounded-2xl bg-brand-lime px-6 font-semibold text-ink">Try again</button>
        <a href="/dashboard" className="inline-flex h-12 items-center rounded-2xl border border-line px-6 font-semibold">Dashboard</a>
      </div>
    </main>
  );
}
