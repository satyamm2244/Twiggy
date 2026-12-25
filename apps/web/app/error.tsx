'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="neo-border neo-shadow w-full rounded-[24px] bg-peach-soft p-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm font-medium text-muted-foreground">
          An unexpected error occurred while rendering this page.
        </p>
        {error.digest ? (
          <p className="neo-border mt-3 inline-block rounded-full bg-background px-3 py-1 font-mono text-xs text-ink">
            Reference: {error.digest}
          </p>
        ) : null}
        <div className="mt-6">
          <button
            type="button"
            onClick={reset}
            className="neo-border neo-shadow neo-press rounded-2xl bg-primary px-6 py-2.5 text-sm font-bold text-ink"
          >
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
