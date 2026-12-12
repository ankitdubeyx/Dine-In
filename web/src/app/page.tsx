import Link from 'next/link';

export default function HomePage() {
  const defaultSlug =
    process.env.NEXT_PUBLIC_DEFAULT_RESTAURANT_SLUG || 'spice-garden';

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant shadow-sm text-center space-y-6">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-primary-fixed text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-[32px]">
            restaurant_menu
          </span>
        </div>

        <div>
          <h1 className="font-display text-2xl font-bold text-on-surface">
            Dine-In QR Ordering
          </h1>
          <p className="text-sm text-on-surface-variant mt-1.5">
            Scan your table QR code or choose a portal below to continue.
          </p>
        </div>

        <div className="space-y-3">
          <Link
            href={`/r/${defaultSlug}`}
            className="w-full min-h-[48px] rounded-lg bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">
              table_restaurant
            </span>
            Customer Table Check-In
          </Link>

          <Link
            href="/staff/login"
            className="w-full min-h-[48px] rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface border border-outline-variant font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">
              badge
            </span>
            Staff &amp; Kitchen Portal
          </Link>
        </div>
      </div>
    </main>
  );
}
