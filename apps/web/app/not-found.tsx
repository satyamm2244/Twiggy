import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="neo-border neo-shadow w-full rounded-[24px] bg-blue-soft p-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
          Page not found
        </h1>
        <p className="mt-2 text-sm font-medium text-muted-foreground">
          The requested route does not exist in Twiggy Genie.
        </p>
        <Link
          href="/"
          className="neo-border neo-shadow neo-press mt-6 inline-block rounded-2xl bg-primary px-6 py-2.5 text-sm font-bold text-ink"
        >
          Return home
        </Link>
      </div>
    </main>
  );
}
